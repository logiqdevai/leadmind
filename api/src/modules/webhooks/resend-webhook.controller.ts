import {
    Body,
    Controller,
    Headers,
    HttpCode,
    Logger,
    Post,
    Req,
    UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { EmailCredentialsService } from '@/modules/integrations/services/email-credentials.service';
import { BookingNotificationsService } from '@/modules/bookings/services/booking-notifications.service';
import { WebhookEvent, WebhookEventService } from './services/webhook-event.service';
import { verifyResendSignature } from './utils/verify-svix.util';

interface ResendWebhookBody {
    type: string;
    created_at?: string;
    data?: {
        email_id?: string;
        to?: string[] | string;
        subject?: string;
        from?: string;
        link?: string;
        bounce?: {
            message?: string;
            type?: string;
            subType?: string;
            diagnosticCode?: string[];
        };
        failed?: { reason?: string };
        suppressed?: { message?: string; type?: string };
        click?: { link?: string };
        headers?: Array<{ name: string; value: string }>;
    };
}

function parseHeader(
    headers: Array<{ name: string; value: string }> | undefined,
    name: string,
): string | undefined {
    return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
}

function parseFromAddress(from: string | undefined): string | null {
    if (!from?.trim()) {
        return null;
    }
    const match = from.match(/<([^>]+)>/);
    return (match?.[1] ?? from).trim().toLowerCase() || null;
}

function parseToAddresses(to: string[] | string | undefined): string[] {
    const raw = Array.isArray(to) ? to : to ? [to] : [];
    const addresses = raw
        .map((entry) => parseFromAddress(entry))
        .filter((entry): entry is string => Boolean(entry));
    return [...new Set(addresses)];
}

/** Resend events meaning an accepted email will not reach the recipient. */
const DELIVERY_PROBLEM_TYPES = new Set(['email.bounced', 'email.suppressed', 'email.failed', 'email.complained']);

@ApiTags('webhooks')
@Controller('webhooks/resend')
export class ResendWebhookController {
    private readonly logger = new Logger(ResendWebhookController.name);

    constructor(
        private readonly webhookEventService: WebhookEventService,
        private readonly prisma: PrismaService,
        private readonly emailCredentials: EmailCredentialsService,
        private readonly bookingNotifications: BookingNotificationsService,
    ) {}

    @Post()
    @HttpCode(200)
    @ApiOperation({ summary: 'Resend email delivery / engagement events' })
    async handle(
        @Req() req: Request & { rawBody?: Buffer },
        @Headers('svix-id') svixId: string,
        @Headers('svix-timestamp') svixTimestamp: string,
        @Headers('svix-signature') svixSignature: string,
        @Body() body: ResendWebhookBody,
    ): Promise<{ ok: true }> {
        this.logger.log(
            `Received Resend webhook: type=${body.type} email_id=${body.data?.email_id ?? 'none'}`,
        );

        const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body);
        const userUuid = await this.resolveOrganisationUuid(body);
        if (!userUuid) {
            this.logger.warn(
                `Resend webhook: could not resolve organisation for type=${body.type} email_id=${body.data?.email_id ?? 'none'}`,
            );
            return { ok: true };
        }

        const webhookSecrets = await this.emailCredentials.listResendWebhookSecrets(userUuid);
        if (webhookSecrets.length === 0) {
            this.logger.warn(`Resend webhook: no webhook secret for organisation ${userUuid}`);
            return { ok: true };
        }

        const verified = webhookSecrets.some((secret) =>
            verifyResendSignature(
                raw,
                { svixId, svixTimestamp, svixSignature },
                secret,
            ),
        );
        if (!verified) {
            this.logger.error(
                `Resend webhook signature verification failed for organisation ${userUuid}`,
            );
            throw new UnauthorizedException('Invalid svix signature');
        }

        if (body.type === 'email.received') {
            try {
                await this.handleReceived(body, userUuid);
            } catch (error) {
                this.logger.error(
                    `Failed processing Resend event ${body.type}: ${error instanceof Error ? error.message : error}`,
                );
            }
            return { ok: true };
        }

        if (DELIVERY_PROBLEM_TYPES.has(body.type) && body.data?.email_id) {
            const reason =
                body.data.bounce?.message ?? body.data.failed?.reason ?? body.data.suppressed?.message ?? body.data.suppressed?.type;
            if (await this.bookingNotifications.recordDeliveryProblem(body.data.email_id, body.type, reason)) {
                return { ok: true };
            }
        }

        const event = this.toEvent(body);
        if (!event) {
            this.logger.warn(`Unhandled Resend event type: ${body.type}`);
            return { ok: true };
        }

        try {
            await this.webhookEventService.ingest(event);
            this.logger.log(`Resend event ${body.type} processed successfully`);
        } catch (error) {
            this.logger.error(
                `Failed processing Resend event ${body.type}: ${error instanceof Error ? error.message : error}`,
            );
        }
        return { ok: true };
    }

    private async resolveOrganisationUuid(body: ResendWebhookBody): Promise<string | null> {
        if (body.type === 'email.received') {
            const toAddresses = parseToAddresses(body.data?.to);
            if (toAddresses.length === 0) {
                return null;
            }
            // The receiving address is the org's own verified Resend domain
            // (Organisation.reply_to_email, unique), so this is safe to trust for both
            // org resolution and webhook-secret selection — unlike matching on the
            // sender's `from` address, which is an arbitrary external address that could
            // coincidentally match a Contact in more than one organisation.
            const organisation = await this.prisma.organisation.findFirst({
                where: { reply_to_email: { in: toAddresses, mode: 'insensitive' } },
                select: { uuid: true },
            });
            if (organisation) {
                return organisation.uuid;
            }

            // Mail forwarded from another of the org's own sending addresses (e.g. a
            // sender profile on a different domain) still shows that address in `To`.
            // Those addresses are configured by the org, so trust them too - but only
            // when they point to exactly one organisation, otherwise stay ambiguous-safe.
            const profiles = await this.prisma.senderProfile.findMany({
                where: { email: { in: toAddresses, mode: 'insensitive' } },
                select: { organisation_uuid: true },
                distinct: ['organisation_uuid'],
                take: 2,
            });
            return profiles.length === 1 ? profiles[0].organisation_uuid : null;
        }

        const providerMessageId = body.data?.email_id;
        if (!providerMessageId) {
            return null;
        }

        const message = await this.prisma.outreachMessage.findFirst({
            where: { provider_message_id: providerMessageId },
            select: { organisation_uuid: true },
        });
        if (message) return message.organisation_uuid;

        // Booking emails are not outreach messages; they resolve through the booking they belong to.
        const notification = await this.prisma.bookingNotification.findFirst({
            where: { provider_message_id: providerMessageId },
            select: { booking: { select: { organisation_uuid: true } } },
        });
        return notification?.booking.organisation_uuid ?? null;
    }

    private async handleReceived(
        body: ResendWebhookBody,
        organisation_uuid: string,
    ): Promise<void> {
        const provider_received_id = body.data?.email_id;
        const from = parseFromAddress(body.data?.from);
        if (!provider_received_id || !from) {
            this.logger.warn('email.received missing email_id or from');
            return;
        }

        const resolved = await this.webhookEventService.resolveOutboundMessageIdFromReceived(
            provider_received_id,
            from,
            organisation_uuid,
        );
        if (!resolved) {
            this.logger.warn(
                `email.received — no matching outbound message for received=${provider_received_id} from=${from}`,
            );
            return;
        }

        await this.webhookEventService.ingest({
            kind: 'replied',
            provider_message_id: resolved.provider_message_id,
            metadata: {
                provider_received_id,
                from,
                subject: body.data?.subject,
                outreach_message_uuid: resolved.outreach_message_uuid,
            },
            reply: {
                subject: resolved.email?.subject ?? body.data?.subject ?? null,
                text: resolved.email?.text ?? null,
                html: resolved.email?.html ?? null,
                // Persisted as the source message's inbound_message_id so our reply's
                // In-Reply-To/References point at what the contact actually sent.
                message_id: resolved.email?.message_id ?? null,
            },
        });
    }

    private toEvent(body: ResendWebhookBody): WebhookEvent | null {
        const provider_message_id = body.data?.email_id;
        if (!provider_message_id) return null;

        const outreach_message_uuid = parseHeader(body.data?.headers, 'X-Message-Uuid');

        switch (body.type) {
            case 'email.delivered':
                return {
                    kind: 'delivered',
                    channel: 'email',
                    provider_message_id,
                    metadata: { outreach_message_uuid },
                };
            case 'email.opened':
                return { kind: 'opened', provider_message_id, metadata: { outreach_message_uuid } };
            case 'email.clicked':
                return {
                    kind: 'clicked',
                    provider_message_id,
                    metadata: { link: body.data?.click?.link, outreach_message_uuid },
                };
            case 'email.bounced':
                return {
                    kind: 'bounced',
                    provider_message_id,
                    metadata: {
                        reason: body.data?.bounce?.message,
                        bounce_type: body.data?.bounce?.type,
                        bounce_sub_type: body.data?.bounce?.subType,
                        outreach_message_uuid,
                    },
                };
            case 'email.complained':
                return { kind: 'complained', provider_message_id, metadata: { outreach_message_uuid } };
            case 'email.suppressed':
                return {
                    kind: 'failed',
                    channel: 'email',
                    provider_message_id,
                    metadata: {
                        reason: body.data?.suppressed?.message ?? 'Recipient is on the suppression list',
                        outreach_message_uuid,
                    },
                };
            case 'email.failed':
                return {
                    kind: 'failed',
                    channel: 'email',
                    provider_message_id,
                    metadata: {
                        reason: body.data?.failed?.reason,
                        outreach_message_uuid,
                    },
                };
            default:
                return null;
        }
    }
}
