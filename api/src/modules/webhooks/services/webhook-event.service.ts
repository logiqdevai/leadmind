import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
    CampaignContactStatus,
    Channel,
    InteractionType,
    LeadStatus,
    MsgDirection,
    MsgStatus,
    OutreachMessage,
    Prisma,
    SequenceEnrollmentStatus,
    ThreadReplyState,
} from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { REPLY_ANALYSIS_QUEUE } from '@/core/queues/queues.constants';
import { ResendAdapter } from '@/integrations/notifications/resend/resend/resend.adapter';
import { ContactsService } from '@/modules/contacts/contacts.service';
import { ContactListsService } from '@/modules/contact-lists/contact-lists.service';
import { EmailCredentialsService } from '@/modules/integrations/services/email-credentials.service';
import { MailService } from '@/modules/internal/mail/mail.service';
import { CampaignMessageSendService } from '@/modules/marketing-campaigns/services/campaign-message-send.service';
import { RemindersService } from '@/modules/reminders/reminders.service';
import { SequenceEnrollmentService } from '@/modules/sequences/services/sequence-enrollment.service';
import { EmailConfig } from '@/shared/config/email';
import { sanitizeEmailHtml } from '@/shared/utils/sanitize-html.util';
import type { ReplyAnalysisJobData } from '../interfaces/reply-analysis-job.interface';

export interface ReceivedEmailContent {
    subject?: string | null;
    text?: string | null;
    html?: string | null;
    message_id?: string | null;
}

export type WebhookEvent =
    | { kind: 'delivered'; channel: 'email' | 'sms'; provider_message_id: string; metadata?: any }
    | { kind: 'opened'; provider_message_id: string; metadata?: any }
    | { kind: 'clicked'; provider_message_id: string; metadata?: any }
    | {
          kind: 'replied';
          provider_message_id: string;
          metadata?: any;
          reply?: ReceivedEmailContent;
      }
    | { kind: 'bounced'; provider_message_id: string; metadata?: any }
    | { kind: 'failed'; channel: 'email' | 'sms'; provider_message_id: string; metadata?: any }
    | { kind: 'complained'; provider_message_id: string; metadata?: any };

const RESEND_EMAIL_ID_PATTERN =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const STATUS_RANK: Record<MsgStatus, number> = {
    [MsgStatus.PENDING]: 0,
    [MsgStatus.QUEUED]: 1,
    [MsgStatus.SENT]: 2,
    [MsgStatus.FAILED]: 3,
    [MsgStatus.BOUNCED]: 3,
    [MsgStatus.UNSUBSCRIBED]: 3,
    [MsgStatus.SKIPPED]: 3,
    [MsgStatus.DELIVERED]: 4,
    [MsgStatus.OPENED]: 5,
    [MsgStatus.CLICKED]: 6,
    [MsgStatus.REPLIED]: 7,
};

@Injectable()
export class WebhookEventService {
    private readonly logger = new Logger(WebhookEventService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly resendAdapter: ResendAdapter,
        private readonly campaignSendService: CampaignMessageSendService,
        private readonly contactsService: ContactsService,
        private readonly contactListsService: ContactListsService,
        private readonly mailService: MailService,
        private readonly sequenceEnrollmentService: SequenceEnrollmentService,
        private readonly remindersService: RemindersService,
        @InjectQueue(REPLY_ANALYSIS_QUEUE) private readonly replyAnalysisQueue: Queue,
        private readonly emailCredentials: EmailCredentialsService,
    ) { }

    async resolveOutboundMessageIdFromReceived(
        provider_received_id: string,
        from: string,
        organisation_uuid: string,
    ): Promise<{
        provider_message_id: string;
        outreach_message_uuid: string;
        email: ReceivedEmailContent | null;
    } | null> {
        const { ids: headerIds, email } = await this.fetchReceivedEmail(
            provider_received_id,
            organisation_uuid,
        );
        // Header tokens arrive most-specific first (In-Reply-To, then References oldest to newest),
        // so the first hit is the message the contact actually replied to. Match on either the
        // provider's id or the Message-ID we generated and set on the outbound email - Resend
        // may not echo our Message-ID back as its own email id, so relying on
        // provider_message_id alone silently pushed those replies into the fallback below.
        for (const token of headerIds) {
            const message = await this.prisma.outreachMessage.findFirst({
                where: {
                    organisation_uuid,
                    provider_message_id: { not: null },
                    OR: [{ provider_message_id: token }, { message_id: token }],
                },
                select: { uuid: true, provider_message_id: true },
            });
            if (message?.provider_message_id) {
                return {
                    provider_message_id: message.provider_message_id,
                    outreach_message_uuid: message.uuid,
                    email,
                };
            }
        }

        const normalizedFrom = from.trim().toLowerCase();
        const contact = await this.prisma.contact.findFirst({
            where: { email: { equals: normalizedFrom, mode: 'insensitive' }, organisation_uuid },
            select: { uuid: true },
        });
        if (!contact) {
            return null;
        }

        const message = await this.prisma.outreachMessage.findFirst({
            where: {
                contact_uuid: contact.uuid,
                organisation_uuid,
                channel: Channel.EMAIL,
                direction: MsgDirection.OUTBOUND,
                provider_message_id: { not: null },
                status: {
                    in: [
                        MsgStatus.SENT,
                        MsgStatus.DELIVERED,
                        MsgStatus.OPENED,
                        MsgStatus.CLICKED,
                        MsgStatus.REPLIED,
                    ],
                },
            },
            orderBy: { sent_at: 'desc' },
            select: { uuid: true, provider_message_id: true },
        });

        if (!message?.provider_message_id) {
            return null;
        }
        this.logger.warn(
            `[resolve] Reply ${provider_received_id} from ${from} matched no Message-ID header - fell back to the contact's latest sent email message=${message.uuid}`,
        );
        return {
            provider_message_id: message.provider_message_id,
            outreach_message_uuid: message.uuid,
            email,
        };
    }

    async ingest(event: WebhookEvent): Promise<void> {
        const outreach_message_uuid = event.metadata?.outreach_message_uuid as string | undefined;
        this.logger.log(
            `[ingest] kind=${event.kind} provider_message_id=${event.provider_message_id} outreach_message_uuid=${outreach_message_uuid ?? 'none'}`,
        );

        // A resolved reply already knows exactly which message it answers (possibly matched by our
        // own Message-ID rather than the provider's id), so trust that uuid over the provider-id lookup.
        let message =
            event.kind === 'replied' && outreach_message_uuid
                ? await this.prisma.outreachMessage.findUnique({
                      where: { uuid: outreach_message_uuid },
                  })
                : null;

        if (!message) {
            message = await this.prisma.outreachMessage.findFirst({
                where: { provider_message_id: event.provider_message_id },
            });
        }

        if (!message && outreach_message_uuid) {
            this.logger.warn(
                `[ingest] provider_message_id lookup missed — falling back to outreach_message_uuid=${outreach_message_uuid}`,
            );
            message = await this.prisma.outreachMessage.findUnique({
                where: { uuid: outreach_message_uuid },
            });
        }

        if (!message) {
            this.logger.warn(
                `[ingest] No OutreachMessage found for kind=${event.kind} provider_message_id=${event.provider_message_id}`,
            );
            return;
        }

        this.logger.log(
            `[ingest] Matched message uuid=${message.uuid} status=${message.status} campaign_uuid=${message.campaign_uuid ?? 'none'}`,
        );

        const now = new Date();
        const updates: Prisma.OutreachMessageUpdateInput = {};
        let interactionType: InteractionType | null = null;
        let interactionContent: string | null = null;
        let interactionMetadata: Record<string, unknown> | null = null;
        let mccStatus: CampaignContactStatus | null = null;
        let counterField:
            | 'delivered_count'
            | 'opened_count'
            | 'clicked_count'
            | 'bounced_count'
            | 'replied_count'
            | 'unsubscribed_count'
            | 'failed_count'
            | null = null;

        switch (event.kind) {
            case 'delivered':
                updates.delivered_at = now;
                if (this.canProgress(message.status, MsgStatus.DELIVERED)) {
                    updates.status = MsgStatus.DELIVERED;
                }
                interactionType =
                    event.channel === 'email'
                        ? InteractionType.EMAIL_DELIVERED
                        : InteractionType.SMS_DELIVERED;
                mccStatus = CampaignContactStatus.DELIVERED;
                counterField = 'delivered_count';
                break;
            case 'opened':
                updates.opened_at = now;
                if (this.canProgress(message.status, MsgStatus.OPENED)) {
                    updates.status = MsgStatus.OPENED;
                }
                interactionType = InteractionType.EMAIL_OPENED;
                mccStatus = CampaignContactStatus.OPENED;
                counterField = 'opened_count';
                break;
            case 'clicked':
                updates.clicked_at = now;
                if (this.canProgress(message.status, MsgStatus.CLICKED)) {
                    updates.status = MsgStatus.CLICKED;
                }
                interactionType = InteractionType.LINK_CLICKED;
                mccStatus = CampaignContactStatus.CLICKED;
                counterField = 'clicked_count';
                break;
            case 'replied':
                updates.replied_at = now;
                if (this.canProgress(message.status, MsgStatus.REPLIED)) {
                    updates.status = MsgStatus.REPLIED;
                }
                // Latest-reply snapshot on the message, kept for quick access by existing
                // consumers. The Interaction row created below (linked via
                // outreach_message_uuid) is the source of truth for full reply history —
                // it is never overwritten by a later reply.
                if (event.reply?.subject !== undefined) {
                    updates.reply_subject = event.reply.subject;
                }
                if (event.reply?.text !== undefined) {
                    updates.reply_text = event.reply.text;
                }
                if (event.reply?.html !== undefined) {
                    updates.reply_html = event.reply.html;
                }
                if (event.reply?.message_id) {
                    updates.inbound_message_id = event.reply.message_id;
                }
                interactionType = InteractionType.REPLY_RECEIVED;
                interactionContent = event.reply?.text ?? null;
                interactionMetadata = {
                    ...(event.metadata ?? {}),
                    subject: event.reply?.subject ?? null,
                    html: event.reply?.html ?? null,
                };
                mccStatus = CampaignContactStatus.REPLIED;
                counterField = 'replied_count';
                break;
            case 'bounced':
                updates.status = MsgStatus.BOUNCED;
                updates.bounced_at = now;
                interactionType = InteractionType.EMAIL_BOUNCED;
                mccStatus = CampaignContactStatus.BOUNCED;
                counterField = 'bounced_count';
                // Any bounce (hard or soft) immediately stops all future sends to this
                // contact - manual, campaign, and sequence alike - via the same
                // contact.bounced_at gate deliverOutreachMessage/campaign send/outreach
                // worker already check. No manual review step: the user can't keep up
                // with checking bounces by hand, so this is intentionally blunt. An org
                // admin can undo it from the contact page if a bounce turns out wrong
                // (e.g. after fixing a mistyped address) - see ContactsService.clearBounce.
                await this.prisma.contact.update({
                    where: { uuid: message.contact_uuid },
                    data: {
                        bounced_at: now,
                        bounce_reason:
                            typeof event.metadata?.reason === 'string'
                                ? event.metadata.reason
                                : typeof event.metadata?.bounce_type === 'string'
                                  ? event.metadata.bounce_type
                                  : null,
                    },
                });
                break;
            case 'failed':
                updates.status = MsgStatus.FAILED;
                updates.failed_at = now;
                interactionType =
                    event.channel === 'email'
                        ? InteractionType.EMAIL_FAILED
                        : InteractionType.SMS_FAILED;
                mccStatus = CampaignContactStatus.FAILED;
                counterField = 'failed_count';
                break;
            case 'complained':
                updates.status = MsgStatus.UNSUBSCRIBED;
                interactionType = InteractionType.UNSUBSCRIBED;
                mccStatus = CampaignContactStatus.UNSUBSCRIBED;
                counterField = 'unsubscribed_count';
                await this.prisma.contact.update({
                    where: { uuid: message.contact_uuid },
                    data: { unsubscribed_at: now },
                });
                break;
        }

        const ops: Prisma.PrismaPromise<unknown>[] = [
            this.prisma.outreachMessage.update({
                where: { uuid: message.uuid },
                data: updates,
            }),
        ];

        if (interactionType) {
            const metadata = interactionMetadata ?? event.metadata ?? undefined;
            ops.push(
                this.prisma.interaction.create({
                    data: {
                        contact_uuid: message.contact_uuid,
                        organisation_uuid: message.organisation_uuid,
                        campaign_uuid: message.campaign_uuid,
                        outreach_message_uuid: message.uuid,
                        type: interactionType,
                        content: interactionContent ?? undefined,
                        metadata: metadata
                            ? (metadata as Prisma.InputJsonValue)
                            : undefined,
                    },
                }),
            );
        }

        if (message.campaign_uuid && mccStatus && counterField) {
            const existingMcc = await this.prisma.marketingCampaignContact.findUnique({
                where: {
                    campaign_uuid_contact_uuid_channel: {
                        campaign_uuid: message.campaign_uuid,
                        contact_uuid: message.contact_uuid,
                        channel: message.channel,
                    },
                },
            });

            if (!existingMcc) {
                this.logger.warn(
                    `[ingest] No MCC found for campaign=${message.campaign_uuid} contact=${message.contact_uuid} channel=${message.channel} — skipping counter update`,
                );
            } else if (!this.canProgressMcc(existingMcc.status, mccStatus)) {
                this.logger.log(
                    `[ingest] MCC progression blocked: ${existingMcc.status} → ${mccStatus} (kind=${event.kind}) — skipping counter`,
                );
            } else {
                this.logger.log(
                    `[ingest] MCC progressing: ${existingMcc.status} → ${mccStatus}, incrementing ${counterField}`,
                );

                const errorMessage =
                    typeof event.metadata?.reason === 'string'
                        ? event.metadata.reason
                        : typeof event.metadata?.error_message === 'string'
                          ? event.metadata.error_message
                          : undefined;

                ops.push(
                    this.prisma.marketingCampaignContact.update({
                        where: { uuid: existingMcc.uuid },
                        data: {
                            status: mccStatus,
                            ...(event.kind === 'delivered' && { delivered_at: now }),
                            ...((event.kind === 'bounced' || event.kind === 'failed') &&
                                errorMessage && { error_message: errorMessage }),
                        },
                    }),
                    this.prisma.marketingCampaign.update({
                        where: { uuid: message.campaign_uuid },
                        data: { [counterField]: { increment: 1 } },
                    }),
                );
            }
        }

        // Conversation turn tracking: a reply hands the ball to us; a bounce / failure / spam
        // complaint means nobody is waiting on anybody, so close it out of "needs follow-up".
        if (message.thread_uuid && message.channel === Channel.EMAIL) {
            if (event.kind === 'replied') {
                ops.push(
                    this.prisma.messageThread.update({
                        where: { uuid: message.thread_uuid },
                        data: {
                            last_inbound_at: now,
                            reply_state: ThreadReplyState.AWAITING_US,
                            has_unread_reply: true,
                            // They answered - a hand-set follow-up flag has done its job.
                            manual_follow_up_at: null,
                        },
                    }),
                );
            } else if (
                event.kind === 'bounced' ||
                event.kind === 'failed' ||
                event.kind === 'complained'
            ) {
                ops.push(
                    this.prisma.messageThread.update({
                        where: { uuid: message.thread_uuid },
                        data: { reply_state: ThreadReplyState.NONE, manual_follow_up_at: null },
                    }),
                );
            }
        }

        let noteOpIndex: number | null = null;

        if (event.kind === 'replied') {
            ops.push(
                this.prisma.contact.update({
                    where: { uuid: message.contact_uuid },
                    data: { last_interaction_at: now },
                }),
            );

            const replyNoteContent = event.reply?.text?.trim();
            if (replyNoteContent) {
                // Immediate placeholder note, shown the instant the reply arrives. Once the
                // async ReplyAnalysisWorker finishes, it updates this same Interaction row in
                // place with an AI summary (see enqueueReplyAnalysis) rather than creating a
                // second note — if AI is unavailable/fails, this raw text stands as-is.
                noteOpIndex = ops.length;
                ops.push(
                    this.prisma.interaction.create({
                        data: {
                            contact_uuid: message.contact_uuid,
                            organisation_uuid: message.organisation_uuid,
                            campaign_uuid: message.campaign_uuid,
                            type: InteractionType.NOTE,
                            content: `Reply received: ${replyNoteContent}`,
                        },
                    }),
                );
            }
        }

        let shouldSyncContactSearchIndex = false;

        if (event.kind === 'replied' && message.channel === Channel.EMAIL) {
            const contact = await this.prisma.contact.findUnique({
                where: { uuid: message.contact_uuid },
                select: { status: true },
            });

            if (contact) {
                const engagedOps = this.contactsService.buildPromoteToEngagedOnReplyOps(
                    message.contact_uuid,
                    message.organisation_uuid,
                    contact.status,
                );
                if (engagedOps.length > 0) {
                    ops.push(...engagedOps);
                    shouldSyncContactSearchIndex = true;
                }
            }

            const attributedListUuid = await this.contactListsService.resolveAttributedListUuid({
                list_uuid: (message.metadata as { list_uuid?: string } | null)?.list_uuid,
                campaign_uuid: message.campaign_uuid,
                sequence_enrollment_uuid: message.sequence_enrollment_uuid,
            });
            if (attributedListUuid) {
                const listMember = await this.prisma.contactListMember.findFirst({
                    where: { list_uuid: attributedListUuid, contact_uuid: message.contact_uuid },
                    select: { status: true },
                });
                ops.push(
                    ...this.contactListsService.buildPromoteListStatusToEngagedOnReplyOps(
                        attributedListUuid,
                        message.contact_uuid,
                        listMember?.status ?? null,
                    ),
                );
            }
        } else if (event.kind === 'delivered' && event.channel === 'email') {
            const contact = await this.prisma.contact.findUnique({
                where: { uuid: message.contact_uuid },
                select: { status: true },
            });

            if (contact?.status === LeadStatus.NEW) {
                ops.push(
                    ...this.contactsService.buildPromoteToContactedIfNewOps(
                        message.contact_uuid,
                        message.organisation_uuid,
                        'email_delivered',
                        contact.status,
                    ),
                );
                shouldSyncContactSearchIndex = true;
            }

            const attributedListUuid = await this.contactListsService.resolveAttributedListUuid({
                list_uuid: (message.metadata as { list_uuid?: string } | null)?.list_uuid,
                campaign_uuid: message.campaign_uuid,
                sequence_enrollment_uuid: message.sequence_enrollment_uuid,
            });
            if (attributedListUuid) {
                const listMember = await this.prisma.contactListMember.findFirst({
                    where: { list_uuid: attributedListUuid, contact_uuid: message.contact_uuid },
                    select: { status: true },
                });
                ops.push(
                    ...this.contactListsService.buildPromoteListStatusToContactedIfNewOps(
                        attributedListUuid,
                        message.contact_uuid,
                        listMember?.status ?? null,
                    ),
                );
            }
        }

        const results = await this.prisma.$transaction(ops);
        this.logger.log(
            `[ingest] Transaction committed: kind=${event.kind} message=${message.uuid}`,
        );
        const replyNoteUuid =
            noteOpIndex !== null ? (results[noteOpIndex] as { uuid: string }).uuid : null;

        if (shouldSyncContactSearchIndex) {
            await this.contactsService.syncContactSearchIndex(message.contact_uuid);
        }

        if (message.campaign_uuid) {
            await this.campaignSendService.checkCompletion(message.campaign_uuid);
        }

        if (event.kind === 'replied') {
            await this.forwardReplyIfConfigured(message.organisation_uuid, event);
            await this.cancelEnrollmentOnReplyIfConfigured(message);
            await this.cancelFollowUpReminderIfPending(message);
            if (replyNoteUuid) {
                await this.enqueueReplyAnalysis(message, replyNoteUuid);
            }
        }

        if (event.kind === 'complained') {
            const { cancelled } = await this.sequenceEnrollmentService.cancelAllForContact(
                message.organisation_uuid,
                message.contact_uuid,
            );
            if (cancelled > 0) {
                this.logger.log(
                    `[ingest] Spam complaint from contact=${message.contact_uuid} cancelled ${cancelled} sequence enrollment(s)`,
                );
            }
        }

        if (event.kind === 'bounced') {
            // A bounce means the address is undeliverable, so unlike a reply (which only
            // closes out the sequence it answered) this cancels every active enrollment
            // for the contact, not just the one tied to the bounced message.
            const { cancelled } = await this.sequenceEnrollmentService.cancelAllForContact(
                message.organisation_uuid,
                message.contact_uuid,
            );
            if (cancelled > 0) {
                this.logger.log(
                    `[ingest] Bounce from contact=${message.contact_uuid} cancelled ${cancelled} sequence enrollment(s)`,
                );
            }
        }
    }

    /**
     * A reply only cancels the enrollment tied to the message actually replied to -
     * not every active enrollment for the contact - so a reply on one sequence never
     * stops an unrelated sequence the same contact is also enrolled in.
     */
    private async cancelEnrollmentOnReplyIfConfigured(
        message: OutreachMessage,
    ): Promise<void> {
        if (!message.sequence_enrollment_uuid) return;

        const enrollment = await this.prisma.sequenceEnrollment.findUnique({
            where: { uuid: message.sequence_enrollment_uuid },
            select: {
                status: true,
                sequence: { select: { stop_on_reply: true } },
            },
        });
        if (!enrollment || enrollment.status !== SequenceEnrollmentStatus.ACTIVE) {
            return;
        }
        if (!enrollment.sequence.stop_on_reply) {
            return;
        }

        await this.sequenceEnrollmentService.cancelEnrollment(
            message.organisation_uuid,
            message.sequence_enrollment_uuid,
        );
        this.logger.log(
            `[ingest] Reply cancelled sequence enrollment=${message.sequence_enrollment_uuid}`,
        );
    }

    /**
     * A reply cancels the pending "did they go quiet after we last emailed them" follow-up
     * check for the conversation it landed on - covers sequence-thread replies and any
     * manually-sent email alike. Other conversations with the same contact keep their own
     * follow-up; a message with no thread (legacy rows) falls back to the whole contact.
     */
    private async cancelFollowUpReminderIfPending(message: OutreachMessage): Promise<void> {
        const cancelled = await this.remindersService.cancelPendingFollowUp(
            message.organisation_uuid,
            message.contact_uuid,
            message.thread_uuid,
        );
        if (cancelled) {
            this.logger.log(
                `[ingest] Reply cancelled pending follow-up reminder for contact=${message.contact_uuid}`,
            );
        }
    }

    private async forwardReplyIfConfigured(
        organisation_uuid: string,
        event: Extract<WebhookEvent, { kind: 'replied' }>,
    ): Promise<void> {
        const organisation = await this.prisma.organisation.findUnique({
            where: { uuid: organisation_uuid },
            select: { name: true, reply_forward_email: true },
        });
        const forwardTo = organisation?.reply_forward_email?.trim();
        if (!forwardTo) {
            return;
        }

        const from =
            typeof event.metadata?.from === 'string' ? event.metadata.from : 'a contact';
        const subject = event.reply?.subject ?? 'New reply';
        const text = event.reply?.text ?? '';
        const html = event.reply?.html;

        try {
            await this.mailService.create({
                to: forwardTo,
                from: `${organisation?.name ?? 'Leadmind'} <${EmailConfig.email_addresses.confirmation}>`,
                subject: `Fwd: ${subject}`,
                text: `Reply from ${from}:\n\n${text}`,
                html: html ? `<p>Reply from ${from}:</p>${html}` : undefined,
                replyTo: from,
            });
        } catch (error) {
            this.logger.error(
                `Failed to forward reply to ${forwardTo}: ${error instanceof Error ? error.message : error}`,
            );
        }
    }

    private async enqueueReplyAnalysis(
        message: OutreachMessage,
        note_uuid: string,
    ): Promise<void> {
        try {
            await this.replyAnalysisQueue.add(
                'analyze',
                { message_uuid: message.uuid, note_uuid } satisfies ReplyAnalysisJobData,
                {
                    attempts: 1,
                    removeOnComplete: { age: 86400 },
                    removeOnFail: { age: 86400 },
                },
            );
        } catch (error) {
            this.logger.error(
                `Failed to enqueue reply analysis for message=${message.uuid}: ${error instanceof Error ? error.message : error}`,
            );
        }
    }

    private async fetchReceivedEmail(
        provider_received_id: string,
        organisation_uuid: string,
    ): Promise<{ ids: string[]; email: ReceivedEmailContent | null }> {
        try {
            // Received mail is only readable with the key of the Resend account that owns the
            // receiving domain. Orgs bring their own account, so try their keys first and
            // the platform key last - using only the platform key returned an empty body.
            const orgKeys = await this.emailCredentials
                .listResendApiKeys(organisation_uuid)
                .catch(() => [] as string[]);
            let result: Awaited<ReturnType<ResendAdapter['getReceivedEmail']>> | null = null;
            let lastError: unknown = null;
            for (const key of [...orgKeys, undefined]) {
                try {
                    result = await this.resendAdapter.getReceivedEmail(provider_received_id, key);
                    break;
                } catch (error) {
                    lastError = error;
                }
            }
            if (!result && lastError) {
                throw lastError;
            }
            const email = result?.data;
            if (!email) {
                return { ids: [], email: null };
            }

            const headers = email.headers ?? {};
            // Resend surfaces the inbound Message-ID as its own top-level field, not inside
            // `headers` (that map holds other RFC headers like In-Reply-To/References, which
            // is why a plain headers['message-id'] lookup here always came back empty).
            const rawMessageId = email.message_id ?? headers['message-id'] ?? headers['Message-Id'];
            const content: ReceivedEmailContent = {
                subject: email.subject,
                text: email.text,
                html: email.html ? sanitizeEmailHtml(email.html) : email.html,
                message_id:
                    typeof rawMessageId === 'string' && rawMessageId.trim() ? rawMessageId.trim() : null,
            };

            const headerValues: string[] = [];
            for (const key of ['in-reply-to', 'references', 'message-id']) {
                const value = headers[key] ?? headers[key.toLowerCase()];
                if (typeof value === 'string') {
                    headerValues.push(value);
                }
            }

            const customMessageUuid = headers['x-message-uuid'] ?? headers['X-Message-Uuid'];
            if (typeof customMessageUuid === 'string' && customMessageUuid.trim()) {
                const byUuid = await this.prisma.outreachMessage.findFirst({
                    where: { uuid: customMessageUuid.trim(), organisation_uuid },
                    select: { provider_message_id: true },
                });
                if (byUuid?.provider_message_id) {
                    return { ids: [byUuid.provider_message_id], email: content };
                }
            }

            // Message-ID tokens are provider-agnostic: Resend generates a bare UUID,
            // while SMTP relays (nodemailer) generate an RFC-5322 `<local@domain>` id.
            // Extract both shapes so threads sent via either provider can be matched.
            const ids = new Set<string>();
            for (const value of headerValues) {
                const uuidMatches = value.match(RESEND_EMAIL_ID_PATTERN) ?? [];
                for (const match of uuidMatches) {
                    ids.add(match.toLowerCase());
                }

                const bracketedTokens = value.match(/<[^<>\s]+>/g) ?? [];
                for (const token of bracketedTokens) {
                    const bare = token.slice(1, -1).trim();
                    if (!bare) continue;
                    ids.add(bare);
                    ids.add(`<${bare}>`);
                }
            }
            return { ids: [...ids], email: content };
        } catch (error) {
            this.logger.warn(
                `Could not fetch received email ${provider_received_id}: ${error instanceof Error ? error.message : error}`,
            );
            return { ids: [], email: null };
        }
    }

    private canProgress(current: MsgStatus, next: MsgStatus): boolean {
        return STATUS_RANK[next] > STATUS_RANK[current];
    }

    private canProgressMcc(current: CampaignContactStatus, next: CampaignContactStatus): boolean {
        const order: CampaignContactStatus[] = [
            CampaignContactStatus.PENDING,
            CampaignContactStatus.QUEUED,
            CampaignContactStatus.SENT,
            CampaignContactStatus.DELIVERED,
            CampaignContactStatus.OPENED,
            CampaignContactStatus.CLICKED,
            CampaignContactStatus.REPLIED,
        ];
        if (
            current === CampaignContactStatus.FAILED ||
            current === CampaignContactStatus.SKIPPED ||
            current === CampaignContactStatus.BOUNCED ||
            current === CampaignContactStatus.UNSUBSCRIBED
        ) {
            // Terminal "negative" states don't get overwritten by positive progress
            return next === current;
        }
        const ci = order.indexOf(current);
        const ni = order.indexOf(next);
        if (ci === -1 || ni === -1) return true;
        return ni > ci;
    }
}
