import { InjectQueue } from '@nestjs/bullmq';
import {
    BadRequestException,
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import {
    ApifyUsageOperation,
    BulkJobStatus,
    BulkJobType,
    CampaignContactStatus,
    Channel,
    Contact,
    DomainValidationStatus,
    EmailValidationStatus,
    ExternalIntegrationProvider,
    Interaction,
    GoalMetric,
    InteractionType,
    LeadStatus,
    MsgStatus,
    OutreachMessage,
    Prisma,
    SourceType,
    WebsiteScrapeOperation,
} from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { ElasticsearchService } from '@/integrations/elasticsearch/elasticsearch.service';
import { hasUsableContactEmail, normalizeContactEmail } from '@/shared/utils/contact-email.util';
import { isEmailHtmlEmpty, sanitizeEmailHtml } from '@/shared/utils/sanitize-html.util';
import { ScrapioScrapeRequestService } from '@/integrations/scrapio/services/scrapio-scrape-request.service';
import { SCRAPIO_EMAIL_REGEX_FIELD } from '@/integrations/scrapio/scrapio.constants';
import { AI_PROCESS_QUEUE } from '@/core/queues/queues.constants';
import { BulkJobsService } from '@/modules/bulk-jobs/bulk-jobs.service';
import { resolveContactEnrichmentSources } from '@/modules/leads/utils/enrichment-sources.utils';
import {
    describeEmailValidationReason,
    resolveEmailFieldsForWrite,
    validateEmailAddress,
} from '@/shared/utils/email-domain-validation.util';
import { resolveWebsiteFieldsForWrite } from '@/shared/utils/website-domain-validation.util';
import { generateMessageId } from '@/shared/utils/email-message-id.util';
import { ThreadsService } from '@/modules/threads/threads.service';
import { MessagingGoalsService } from '@/modules/messaging-goals/messaging-goals.service';
import { AddNoteDto } from './dto/add-note.dto';
import { AiDraftMessageDto } from './dto/ai-draft-message.dto';
import { BulkTriggerScoreDto } from './dto/bulk-trigger-score.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { EnrichContactDto } from './dto/enrich-contact.dto';
import { BulkDeleteBelowScoreDto } from './dto/bulk-delete-below-score.dto';
import { BulkDeleteContactsDto } from './dto/bulk-delete-contacts.dto';
import { BulkEnrichContactsDto } from './dto/bulk-enrich-contacts.dto';
import { BulkScrapeContactEmailsDto } from './dto/bulk-scrape-contact-emails.dto';
import { ListContactsDto } from './dto/list-contacts.dto';
import type { ContactSortField, SortOrder } from './constants/contact-sort-fields.constants';
import { buildContactProfileFieldWhere } from './utils/contact-profile-field-filter.utils';
import { belowScoreContactFilter } from './utils/contact-score-filter.utils';
import { mergeContactWhereClauses } from './utils/contact-where-merge.utils';
import {
    buildOpeningHoursWhere,
    fillContactOpeningHoursIfEmpty,
    normalizeOpeningHours,
    openingHoursFromJson,
    openingHoursFromRows,
    replaceContactOpeningHours,
} from './utils/opening-hours.utils';

export type ContactListFilterParams = Pick<
    ListContactsDto,
    | 'status'
    | 'tags'
    | 'search'
    | 'filter_uuid'
    | 'lead_uuid'
    | 'score_rules'
    | 'source_type'
    | 'company_type'
    | 'profile_field'
    | 'has_profile_field'
    | 'open_day'
    | 'open_from'
    | 'open_to'
    | 'has_calls'
    | 'call_outcome'
    | 'call_note_status'
    | 'call_reached_owner'
>;
import { CallOutcome, LogCallDto } from './dto/log-call.dto';
import { buildCallActivityWhere } from './utils/call-activity-filter.utils';
import { UpdateInteractionDto } from './dto/update-interaction.dto';
import { LogEmailDto } from './dto/log-email.dto';
import { LogMeetingDto, MeetingOutcome } from './dto/log-meeting.dto';
import { LogSmsDto } from './dto/log-sms.dto';
import { ReplyToContactDto } from './dto/reply-to-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { UpdateTagsDto } from './dto/update-tags.dto';
import { CreateContactInfoDto } from './dto/create-contact-info.dto';
import { UpdateContactInfoDto } from './dto/update-contact-info.dto';
import { CONTACT_PROFILE_UPDATE_KEYS } from './constants/contact-profile.constants';
import { contactProfileFromLead } from './utils/contact-profile.utils';
import { ContactAiService } from './services/contact-ai.service';
import { ListEnrichmentsDto } from '@/modules/enrichment/dto/list-enrichments.dto';
import { EnrichmentQueryService } from '@/modules/enrichment/services/enrichment-query.service';
import { OutreachService } from '@/modules/outreach/outreach.service';
import { enqueueContactScoreJob, enqueueContactScoreJobs } from './utils/contact-score-queue.utils';
import { enqueueContactEnrichmentJob, enqueueContactEnrichmentJobs } from './utils/contact-enrichment-queue.utils';
import { BulkAiDraftMessagesDto } from './dto/bulk-ai-draft-messages.dto';
import { EmailCredentialsService } from '@/modules/integrations/services/email-credentials.service';
import type { EmailProviderTarget } from '@/modules/integrations/interfaces/email-credentials.interface';
import { SenderProfilesService } from '@/modules/sender-profiles/sender-profiles.service';
import { mergeSenderProfileMetadata } from '@/modules/outreach/utils/sender-profile-metadata.util';
import {
    assignEmailProviders,
    buildEmailProviderMetadata,
    buildEqualAllocations,
    validateEmailProviderAllocations,
} from '@/modules/outreach/utils/email-provider-allocation.util';
import { WebsiteScraperService } from '@/integrations/website-scraper/website-scraper.service';
import type { CrawledPage } from '@/integrations/apify/website-content-crawler/website-content-crawler.interfaces';
import {
    buildWebsiteEmailCrawlUrls,
    extractEmailsFromCrawledPages,
    pickBestContactEmail,
} from './utils/contact-website-email.utils';
import {
    ensureContactFilterLink,
    findOwnedContactByEmail,
    linkContactToFilter,
    loadLinkedFiltersForScore,
    combineFiltersForScore,
    mergeContactsIntoCanonical,
    shapeContactFilterFields,
} from './utils/contact-filter-link.utils';

@Injectable()
export class ContactsService {
    private readonly logger = new Logger(ContactsService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly elasticsearchService: ElasticsearchService,
        private readonly contactAiService: ContactAiService,
        private readonly enrichmentQueryService: EnrichmentQueryService,
        private readonly outreachService: OutreachService,
        private readonly emailCredentialsService: EmailCredentialsService,
        private readonly senderProfilesService: SenderProfilesService,
        private readonly websiteCrawler: WebsiteScraperService,
        private readonly scrapioScrapeRequestService: ScrapioScrapeRequestService,
        private readonly bulkJobsService: BulkJobsService,
        private readonly threadsService: ThreadsService,
        private readonly messagingGoalsService: MessagingGoalsService,
        @InjectQueue(AI_PROCESS_QUEUE) private readonly aiProcessQueue: Queue,
    ) { }

    async create(organisation_uuid: string, dto: CreateContactDto) {
        const filterUuid = dto.filter_uuid?.trim();
        if (filterUuid) {
            const filter = await this.prisma.filter.findFirst({
                where: { uuid: filterUuid, organisation_uuid },
            });
            if (!filter) {
                throw new NotFoundException('Filter not found');
            }
        }

        // Validate up front so a bad value can't leave the contact half created.
        const openingHours = dto.opening_hours !== undefined ? normalizeOpeningHours(dto.opening_hours) : undefined;

        const emailFields = await resolveEmailFieldsForWrite(dto.email);
        const websiteFields = await resolveWebsiteFieldsForWrite(dto.website);

        if (emailFields) {
            const existing = await findOwnedContactByEmail(this.prisma, organisation_uuid, emailFields.email);
            if (existing) {
                if (filterUuid) {
                    await linkContactToFilter(this.prisma, existing, filterUuid);
                }
                await this.applyManualCreateExtras(organisation_uuid, existing.uuid, dto);
                await this.addContactListMemberships(organisation_uuid, existing.uuid, dto.list_uuids ?? []);
                if (openingHours !== undefined) {
                    await replaceContactOpeningHours(this.prisma, existing.uuid, openingHours);
                }
                await this.reindexContact(existing.uuid);
                return this.findOne(organisation_uuid, existing.uuid);
            }
        }

        const lead = await this.prisma.lead.create({
            data: {
                source_type: SourceType.MANUAL,
                name: dto.name,
                phone: dto.phone,
                company: dto.company,
                google_maps_url: dto.google_maps_url,
                title: dto.title,
                location: dto.location,
                linkedin_url: dto.linkedin_url,
                industry: dto.industry,
                description: dto.description,
                ...(emailFields ?? {}),
                ...(websiteFields ?? {}),
            },
        });

        const profile = contactProfileFromLead(lead);

        const contact = await this.prisma.contact.create({
            data: {
                organisation_uuid,
                lead_uuid: lead.uuid,
                ...(filterUuid ? { filter_uuid: filterUuid } : {}),
                status: LeadStatus.NEW,
                notes: dto.notes,
                ...profile,
                ...(dto.country ? { country: dto.country } : {}),
                ...(dto.company_type ? { company_type: dto.company_type } : {}),
                email_validation_status: lead.email_validation_status,
                email_validation_reason: lead.email_validation_reason,
                email_validated_at: lead.email_validated_at,
                website_validation_status: lead.website_validation_status,
                website_validation_reason: lead.website_validation_reason,
                website_validated_at: lead.website_validated_at,
                ...(dto.tags && dto.tags.length > 0
                    ? {
                        tags: {
                            create: dto.tags.map((tag) => ({ tag })),
                        },
                    }
                    : {}),
            },
        });

        if (filterUuid) {
            await ensureContactFilterLink(this.prisma, contact.uuid, filterUuid);
        }

        await this.addContactListMemberships(organisation_uuid, contact.uuid, dto.list_uuids ?? []);

        if (openingHours !== undefined) {
            await replaceContactOpeningHours(this.prisma, contact.uuid, openingHours);
        }

        if (dto.notes) {
            await this.prisma.interaction.create({
                data: {
                    contact_uuid: contact.uuid,
                    organisation_uuid,
                    type: InteractionType.NOTE,
                    content: dto.notes,
                },
            });
        }

        await this.elasticsearchService.indexLead(lead);
        await this.reindexContact(contact.uuid);

        return this.findOne(organisation_uuid, contact.uuid);
    }

    buildWhereInput(organisation_uuid: string, query: ContactListFilterParams): Prisma.ContactWhereInput {
        const andClauses: Prisma.ContactWhereInput[] = [];

        if (query.score_rules && query.score_rules.length > 0) {
            andClauses.push(
                ...query.score_rules.map((rule) => ({
                    contact_scores: {
                        some: {
                            scoring_instruction_uuid: rule.scoring_instruction_uuid,
                            score: { gte: rule.min },
                        },
                    },
                })),
            );
        }

        if (query.profile_field && query.has_profile_field !== undefined) {
            andClauses.push(
                buildContactProfileFieldWhere(query.profile_field, query.has_profile_field),
            );
        }

        const openingHoursWhere = buildOpeningHoursWhere(query);
        if (openingHoursWhere) andClauses.push(openingHoursWhere);

        andClauses.push(...buildCallActivityWhere(query));

        if (query.tags && query.tags.length > 0) {
            andClauses.push(
                ...query.tags.map((tag) => ({
                    tags: { some: { tag } },
                })),
            );
        }

        const base: Prisma.ContactWhereInput = {
            organisation_uuid,
            ...(query.status && { status: query.status }),
            ...(query.filter_uuid && {
                contact_filters: { some: { filter_uuid: query.filter_uuid } },
            }),
            ...(query.lead_uuid && { lead_uuid: query.lead_uuid }),
            ...(query.company_type && { company_type: { equals: query.company_type, mode: 'insensitive' } }),
            ...(query.source_type && { lead: { source_type: query.source_type } }),
            ...(query.search && {
                OR: [
                    { name: { contains: query.search, mode: 'insensitive' } },
                    { email: { contains: query.search, mode: 'insensitive' } },
                    { company: { contains: query.search, mode: 'insensitive' } },
                    { phone: { contains: query.search, mode: 'insensitive' } },
                    { website: { contains: query.search, mode: 'insensitive' } },
                    // Extra emails / phones saved as additional contact infos.
                    { contact_infos: { some: { value: { contains: query.search, mode: 'insensitive' } } } },
                ],
            }),
        };

        return mergeContactWhereClauses(base, andClauses);
    }

    buildContactOrderBy(
        sortBy?: ContactSortField,
        sortOrder?: SortOrder,
    ): Prisma.ContactOrderByWithRelationInput {
        if (!sortBy) return { created_at: 'desc' };
        return { [sortBy]: sortOrder ?? 'asc' };
    }

    applyAudienceFilters(
        where: Prisma.ContactWhereInput,
        query: Pick<
            ListContactsDto,
            | 'last_interaction_after'
            | 'last_interaction_before'
            | 'never_contacted'
            | 'include_unsubscribed'
            | 'exclude_list_uuid'
        >,
    ) {
        const audienceAnd: Prisma.ContactWhereInput[] = [];

        if (query.last_interaction_after) {
            audienceAnd.push({
                last_interaction_at: { gte: new Date(query.last_interaction_after) },
            });
        }
        if (query.last_interaction_before) {
            audienceAnd.push({
                last_interaction_at: { lte: new Date(query.last_interaction_before) },
            });
        }
        if (query.never_contacted) {
            audienceAnd.push({
                campaign_contacts: {
                    none: {
                        channel: { in: [Channel.EMAIL, Channel.SMS, Channel.LINKEDIN] },
                        status: {
                            in: [
                                CampaignContactStatus.SENT,
                                CampaignContactStatus.DELIVERED,
                                CampaignContactStatus.OPENED,
                                CampaignContactStatus.CLICKED,
                                CampaignContactStatus.REPLIED,
                                CampaignContactStatus.BOUNCED,
                                CampaignContactStatus.UNSUBSCRIBED,
                            ],
                        },
                    },
                },
            });
        }

        const applyUnsubscribedRule =
            query.exclude_list_uuid ||
            query.never_contacted ||
            query.include_unsubscribed !== undefined ||
            query.last_interaction_after !== undefined ||
            query.last_interaction_before !== undefined;

        if (applyUnsubscribedRule && !query.include_unsubscribed) {
            // Bounced addresses are just as undeliverable as unsubscribed ones, so the
            // same "include_unsubscribed" toggle keeps both out of a campaign/list
            // audience by default rather than splitting it into two near-identical flags.
            audienceAnd.push({ unsubscribed_at: null, bounced_at: null });
        }

        if (audienceAnd.length === 0) return;

        const merged = mergeContactWhereClauses(where, audienceAnd);
        Object.assign(where, merged);
    }

    /** The list itself plus all nested sublists, so parent lists roll up their children. */
    async collectListTreeUuids(
        organisation_uuid: string,
        rootUuid: string,
    ): Promise<string[]> {
        const seen = new Set<string>([rootUuid]);
        let frontier = [rootUuid];
        while (frontier.length > 0) {
            const children = await this.prisma.contactList.findMany({
                where: { organisation_uuid, parent_list_uuid: { in: frontier } },
                select: { uuid: true },
            });
            frontier = children.map((c) => c.uuid).filter((uuid) => !seen.has(uuid));
            frontier.forEach((uuid) => seen.add(uuid));
        }
        return [...seen];
    }

    async applyContactListIncludeFilter(
        where: Prisma.ContactWhereInput,
        organisation_uuid: string,
        contact_list_uuid: string,
        include_sublists = false,
    ): Promise<void> {
        const list = await this.prisma.contactList.findFirst({
            where: { uuid: contact_list_uuid, organisation_uuid },
            select: { uuid: true },
        });
        if (!list) {
            throw new NotFoundException('Contact list not found');
        }

        const listUuids = include_sublists
            ? await this.collectListTreeUuids(organisation_uuid, contact_list_uuid)
            : [contact_list_uuid];
        const members = await this.prisma.contactListMember.findMany({
            where: { list_uuid: { in: listUuids } },
            select: { contact_uuid: true },
            distinct: ['contact_uuid'],
        });

        const memberUuids = members.map((member) => member.contact_uuid);
        const listConstraint: Prisma.ContactWhereInput =
            memberUuids.length === 0
                ? { uuid: { in: [] } }
                : { uuid: { in: memberUuids } };

        const merged = mergeContactWhereClauses(where, [listConstraint]);
        Object.assign(where, merged);
    }

    async findAll(organisation_uuid: string, query: ListContactsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const skip = (page - 1) * limit;

        const where = await this.buildFindAllWhere(organisation_uuid, query);

        const [data, total] = await Promise.all([
            this.prisma.contact.findMany({
                where,
                include: {
                    tags: true,
                    lead: true,
                    filter: { select: { uuid: true, name: true } },
                    contact_filters: {
                        include: { filter: { select: { uuid: true, name: true } } },
                    },
                    contact_scores: {
                        include: { scoring_instruction: { select: { uuid: true, name: true } } },
                    },
                },
                orderBy: this.buildContactOrderBy(query.sort_by, query.sort_order),
                skip,
                take: limit,
            }),
            this.prisma.contact.count({ where }),
        ]);

        return {
            data: data.map((c) => {
                const { contact_filters, filter, ...rest } = c;
                const shaped = shapeContactFilterFields({
                    ...c,
                    filter,
                    contact_filters,
                });
                return {
                    ...rest,
                    filter: shaped.filter,
                    also_found_by: shaped.also_found_by,
                    filters: shaped.filters,
                    tags: c.tags.map((t) => t.tag),
                };
            }),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    /** Full where clause for the contacts list (filters, audience, list/campaign scope, exclusions). */
    async buildFindAllWhere(
        organisation_uuid: string,
        query: ListContactsDto,
    ): Promise<Prisma.ContactWhereInput> {
        const where = this.buildWhereInput(organisation_uuid, query);
        this.applyAudienceFilters(where, query);

        if (query.contact_list_uuid) {
            await this.applyContactListIncludeFilter(
                where,
                organisation_uuid,
                query.contact_list_uuid,
                query.include_sublists,
            );
        }

        if (query.campaign_uuid) {
            const merged = mergeContactWhereClauses(where, [
                { campaign_contacts: { some: { campaign_uuid: query.campaign_uuid } } },
            ]);
            Object.assign(where, merged);
        }

        if (query.exclude_list_uuid) {
            const list = await this.prisma.contactList.findFirst({
                where: { uuid: query.exclude_list_uuid, organisation_uuid },
                select: { uuid: true },
            });
            if (!list) throw new NotFoundException('Contact list not found');

            const memberUuids = await this.prisma.contactListMember.findMany({
                where: { list_uuid: query.exclude_list_uuid },
                select: { contact_uuid: true },
            });

            if (memberUuids.length > 0) {
                const existingNotIn = where.uuid && typeof where.uuid === 'object' && 'notIn' in where.uuid
                    ? (where.uuid as Prisma.StringFilter).notIn ?? []
                    : [];
                where.uuid = {
                    notIn: [
                        ...memberUuids.map((m) => m.contact_uuid),
                        ...(Array.isArray(existingNotIn) ? existingNotIn : []),
                    ],
                };
            }
        }

        return where;
    }

    async findOne(organisation_uuid: string, uuid: string) {
        const contact = await this.prisma.contact.findFirst({
            where: { uuid, organisation_uuid },
            include: {
                tags: true,
                contact_infos: {
                    orderBy: [{ type: 'asc' }, { created_at: 'asc' }],
                },
                lead: true,
                opening_hours_rows: true,
                contact_scores: {
                    include: { scoring_instruction: { select: { uuid: true, name: true } } },
                },
                filter: {
                    include: {
                        filter_scoring_instructions: {
                            include: {
                                scoring_instruction: {
                                    select: { uuid: true, name: true, instructions: true },
                                },
                            },
                        },
                    },
                },
                contact_filters: {
                    include: {
                        filter: { select: { uuid: true, name: true } },
                    },
                },
                list_memberships: {
                    include: {
                        list: { select: { uuid: true, title: true } },
                    },
                    orderBy: { created_at: 'asc' },
                },
                interactions: {
                    orderBy: { created_at: 'desc' },
                    take: 20,
                    include: {
                        outreach_message: {
                            select: {
                                uuid: true,
                                subject: true,
                                channel: true,
                                status: true,
                                sent_at: true,
                            },
                        },
                    },
                },
                outreach_messages: {
                    orderBy: { created_at: 'desc' },
                },
            },
        });
        if (!contact) {
            throw new NotFoundException(`Contact ${uuid} not found`);
        }
        const { filter: rawFilter, contact_filters, list_memberships, opening_hours_rows, ...rest } = contact;
        const filter = rawFilter
            ? (() => {
                  const { filter_scoring_instructions, ...frest } = rawFilter;
                  return {
                      ...frest,
                      scoring_instructions: filter_scoring_instructions.map(
                          (l) => l.scoring_instruction,
                      ),
                  };
              })()
            : null;
        const shaped = shapeContactFilterFields({
            ...contact,
            filter: rawFilter,
            contact_filters,
        });
        return {
            ...rest,
            opening_hours: openingHoursFromRows(opening_hours_rows),
            filter,
            also_found_by: shaped.also_found_by,
            filters: shaped.filters,
            lists: list_memberships.map((m) => ({
                uuid: m.list.uuid,
                title: m.list.title,
            })),
            tags: contact.tags.map((t) => t.tag),
        };
    }

    async update(organisation_uuid: string, uuid: string, dto: UpdateContactDto) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        // Validate up front so a bad value can't leave the rest of the update half applied.
        const openingHours = dto.opening_hours !== undefined ? normalizeOpeningHours(dto.opening_hours) : undefined;

        let emailPatch: Prisma.ContactUpdateInput | undefined;
        if (dto.email !== undefined) {
            const trimmed = dto.email?.trim() || null;
            if (!trimmed) {
                emailPatch = {
                    email: null,
                    email_validation_status: EmailValidationStatus.UNKNOWN,
                    email_validation_reason: null,
                    email_validated_at: null,
                };
            } else {
                const validation = await validateEmailAddress(trimmed);
                if (validation.status === EmailValidationStatus.INVALID) {
                    throw new BadRequestException(describeEmailValidationReason(validation.reason));
                }
                emailPatch = {
                    email: normalizeContactEmail(trimmed) as string,
                    email_validation_status: validation.status,
                    email_validation_reason: validation.reason,
                    email_validated_at: new Date(),
                };
            }
        }

        let websitePatch: Prisma.ContactUpdateInput | undefined;
        if (dto.website !== undefined) {
            const trimmed = dto.website?.trim() || null;
            if (!trimmed) {
                websitePatch = {
                    website: null,
                    website_validation_status: DomainValidationStatus.UNKNOWN,
                    website_validation_reason: null,
                    website_validated_at: null,
                };
            } else {
                const fields = await resolveWebsiteFieldsForWrite(trimmed);
                if (fields) {
                    websitePatch = fields;
                }
            }
        }

        if (emailPatch?.email) {
            const existingByEmail = await findOwnedContactByEmail(
                this.prisma,
                organisation_uuid,
                emailPatch.email as string,
            );
            if (existingByEmail && existingByEmail.uuid !== uuid) {
                await mergeContactsIntoCanonical(
                    this.prisma,
                    this.elasticsearchService,
                    organisation_uuid,
                    uuid,
                    existingByEmail.uuid,
                );
                const data: Prisma.ContactUpdateInput = { ...emailPatch, ...websitePatch };
                if (dto.notes !== undefined) {
                    data.notes = dto.notes;
                }
                await this.prisma.contact.update({
                    where: { uuid: existingByEmail.uuid },
                    data,
                });
                if (dto.list_uuids !== undefined) {
                    await this.replaceContactListMemberships(
                        organisation_uuid,
                        existingByEmail.uuid,
                        dto.list_uuids,
                    );
                }
                if (openingHours !== undefined) {
                    await replaceContactOpeningHours(this.prisma, existingByEmail.uuid, openingHours);
                }
                await this.reindexContact(existingByEmail.uuid);
                return this.findOne(organisation_uuid, existingByEmail.uuid);
            }
        }

        if (openingHours !== undefined) {
            await replaceContactOpeningHours(this.prisma, uuid, openingHours);
        }
        return this.applyUpdateToContact(organisation_uuid, uuid, dto, emailPatch, websitePatch);
    }

    async resubscribe(organisation_uuid: string, uuid: string) {
        const contact = await this.requireOwnedContact(organisation_uuid, uuid);
        if (!contact.unsubscribed_at) {
            return this.findOne(organisation_uuid, uuid);
        }

        await this.prisma.$transaction([
            this.prisma.contact.update({
                where: { uuid: contact.uuid },
                data: { unsubscribed_at: null },
            }),
            this.prisma.interaction.create({
                data: {
                    contact_uuid: contact.uuid,
                    organisation_uuid,
                    type: InteractionType.NOTE,
                    content: 'Email preference restored to subscribed',
                },
            }),
        ]);

        return this.findOne(organisation_uuid, uuid);
    }

    /**
     * Manual override for when an automatic bounce suppression (see
     * WebhookEventService's 'bounced' handling) turns out wrong - e.g. the address was
     * only transiently undeliverable, or the user fixed a typo'd email. Separate from
     * resubscribe/unsubscribe, which track opt-in/opt-out rather than deliverability.
     */
    async clearBounce(organisation_uuid: string, uuid: string) {
        const contact = await this.requireOwnedContact(organisation_uuid, uuid);
        if (!contact.bounced_at) {
            return this.findOne(organisation_uuid, uuid);
        }

        await this.prisma.$transaction([
            this.prisma.contact.update({
                where: { uuid: contact.uuid },
                data: { bounced_at: null, bounce_reason: null },
            }),
            this.prisma.interaction.create({
                data: {
                    contact_uuid: contact.uuid,
                    organisation_uuid,
                    type: InteractionType.NOTE,
                    content: 'Bounce suppression cleared - email marked deliverable again',
                },
            }),
        ]);

        return this.findOne(organisation_uuid, uuid);
    }

    private async applyUpdateToContact(
        organisation_uuid: string,
        uuid: string,
        dto: UpdateContactDto,
        emailPatch?: Prisma.ContactUpdateInput,
        websitePatch?: Prisma.ContactUpdateInput,
    ) {
        const data: Prisma.ContactUpdateInput = {};
        if (dto.notes !== undefined) {
            data.notes = dto.notes;
        }
        if (emailPatch) {
            Object.assign(data, emailPatch);
        }
        if (websitePatch) {
            Object.assign(data, websitePatch);
        }
        for (const key of CONTACT_PROFILE_UPDATE_KEYS) {
            if (key === 'email' || key === 'website') continue;
            if (dto[key] !== undefined) {
                // An empty company type clears it.
                data[key] = (key === 'company_type' && dto[key] === '' ? null : dto[key]) as never;
            }
        }
        if (Object.keys(data).length > 0) {
            await this.prisma.contact.update({
                where: { uuid },
                data,
            });
        }
        if (dto.list_uuids !== undefined) {
            await this.replaceContactListMemberships(organisation_uuid, uuid, dto.list_uuids);
        }
        await this.reindexContact(uuid);
        return this.findOne(organisation_uuid, uuid);
    }

    private async addContactListMemberships(
        organisation_uuid: string,
        contact_uuid: string,
        list_uuids: string[],
    ): Promise<void> {
        const unique = [...new Set(list_uuids)];
        if (unique.length === 0) return;

        const lists = await this.prisma.contactList.findMany({
            where: { organisation_uuid, uuid: { in: unique } },
            select: { uuid: true },
        });
        if (lists.length !== unique.length) {
            const found = new Set(lists.map((l) => l.uuid));
            const missing = unique.filter((id) => !found.has(id));
            throw new NotFoundException(`List(s) not found: ${missing.join(', ')}`);
        }

        await this.prisma.contactListMember.createMany({
            data: unique.map((list_uuid) => ({
                list_uuid,
                contact_uuid,
            })),
            skipDuplicates: true,
        });
    }

    private async replaceContactListMemberships(
        organisation_uuid: string,
        contact_uuid: string,
        list_uuids: string[],
    ): Promise<void> {
        const unique = [...new Set(list_uuids)];
        if (unique.length > 0) {
            const lists = await this.prisma.contactList.findMany({
                where: { organisation_uuid, uuid: { in: unique } },
                select: { uuid: true },
            });
            if (lists.length !== unique.length) {
                const found = new Set(lists.map((l) => l.uuid));
                const missing = unique.filter((id) => !found.has(id));
                throw new NotFoundException(`List(s) not found: ${missing.join(', ')}`);
            }
        }

        await this.prisma.contactListMember.deleteMany({
            where: {
                contact_uuid,
                ...(unique.length > 0 ? { list_uuid: { notIn: unique } } : {}),
            },
        });

        if (unique.length === 0) return;

        await this.prisma.contactListMember.createMany({
            data: unique.map((list_uuid) => ({
                list_uuid,
                contact_uuid,
            })),
            skipDuplicates: true,
        });
    }

    async remove(organisation_uuid: string, uuid: string): Promise<{ uuid: string }> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        await this.prisma.contact.delete({ where: { uuid } });
        await this.elasticsearchService.deleteContact(uuid);
        return { uuid };
    }

    async removeMany(
        organisation_uuid: string,
        dto: BulkDeleteContactsDto,
    ): Promise<{ deleted: number }> {
        const unique = [...new Set(dto.uuids)];
        const rows = await this.prisma.contact.findMany({
            where: { organisation_uuid, uuid: { in: unique } },
            select: { uuid: true },
        });
        if (rows.length !== unique.length) {
            const found = new Set(rows.map((r) => r.uuid));
            const missing = unique.filter((u) => !found.has(u));
            throw new NotFoundException(`Contact(s) not found: ${missing.join(', ')}`);
        }

        await this.prisma.contact.deleteMany({
            where: { organisation_uuid, uuid: { in: unique } },
        });

        await Promise.all(
            unique.map((uuid) => this.elasticsearchService.deleteContact(uuid)),
        );

        return { deleted: unique.length };
    }

    async removeManyBelowScore(
        organisation_uuid: string,
        dto: BulkDeleteBelowScoreDto,
    ): Promise<{ deleted: number }> {
        const minScore = dto.min_score ?? 6;

        const rows = await this.prisma.contact.findMany({
            where: {
                organisation_uuid,
                ...belowScoreContactFilter(minScore),
            },
            select: { uuid: true },
        });

        if (rows.length === 0) {
            return { deleted: 0 };
        }

        const uuids = rows.map((r) => r.uuid);

        await this.prisma.contact.deleteMany({
            where: { organisation_uuid, uuid: { in: uuids } },
        });

        await Promise.all(uuids.map((uuid) => this.elasticsearchService.deleteContact(uuid)));

        return { deleted: uuids.length };
    }

    async updateStatus(
        organisation_uuid: string,
        uuid: string,
        dto: UpdateStatusDto,
    ): Promise<Contact> {
        const existing = await this.requireOwnedContact(organisation_uuid, uuid);

        if (existing.status === dto.status) {
            return existing;
        }

        const noteTrimmed = dto.note?.trim();

        const [updated] = await this.prisma.$transaction([
            this.prisma.contact.update({
                where: { uuid },
                data: { status: dto.status },
            }),
            this.prisma.interaction.create({
                data: {
                    contact_uuid: uuid,
                    organisation_uuid,
                    type: InteractionType.STATUS_CHANGE,
                    content: noteTrimmed ?? null,
                    status_change: {
                        from: existing.status,
                        to: dto.status,
                    },
                },
            }),
        ]);

        await this.reindexContact(uuid);

        return updated;
    }

    buildPromoteToContactedIfNewOps(
        contact_uuid: string,
        organisation_uuid: string,
        trigger: string,
        currentStatus: LeadStatus,
    ): Prisma.PrismaPromise<unknown>[] {
        if (currentStatus !== LeadStatus.NEW) {
            return [];
        }

        return [
            this.prisma.contact.update({
                where: { uuid: contact_uuid },
                data: { status: LeadStatus.CONTACTED },
            }),
            this.prisma.interaction.create({
                data: {
                    contact_uuid,
                    organisation_uuid,
                    type: InteractionType.STATUS_CHANGE,
                    status_change: {
                        from: LeadStatus.NEW,
                        to: LeadStatus.CONTACTED,
                        auto: true,
                        trigger,
                    },
                },
            }),
        ];
    }

    /**
     * Promotes a contact to ENGAGED when they reply to outreach, but only if they
     * haven't already moved further down the pipeline (QUALIFIED and beyond) - a
     * reply should never downgrade an already-advanced contact.
     */
    buildPromoteToEngagedOnReplyOps(
        contact_uuid: string,
        organisation_uuid: string,
        currentStatus: LeadStatus,
    ): Prisma.PrismaPromise<unknown>[] {
        if (currentStatus !== LeadStatus.NEW && currentStatus !== LeadStatus.CONTACTED) {
            return [];
        }

        return [
            this.prisma.contact.update({
                where: { uuid: contact_uuid },
                data: { status: LeadStatus.ENGAGED },
            }),
            this.prisma.interaction.create({
                data: {
                    contact_uuid,
                    organisation_uuid,
                    type: InteractionType.STATUS_CHANGE,
                    status_change: {
                        from: currentStatus,
                        to: LeadStatus.ENGAGED,
                        auto: true,
                        trigger: 'email_replied',
                    },
                },
            }),
        ];
    }

    async syncContactSearchIndex(contact_uuid: string): Promise<void> {
        await this.reindexContact(contact_uuid);
    }

    async updateTags(
        organisation_uuid: string,
        uuid: string,
        dto: UpdateTagsDto,
    ): Promise<{ tags: string[] }> {
        await this.requireOwnedContact(organisation_uuid, uuid);

        const unique = Array.from(new Set(dto.tags));

        await this.prisma.$transaction([
            this.prisma.contactTag.deleteMany({ where: { contact_uuid: uuid } }),
            ...(unique.length > 0
                ? [
                    this.prisma.contactTag.createMany({
                        data: unique.map((tag) => ({ contact_uuid: uuid, tag })),
                    }),
                ]
                : []),
        ]);

        await this.reindexContact(uuid);

        return { tags: unique };
    }

    async listContactInfos(organisation_uuid: string, uuid: string) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.prisma.contactInfo.findMany({
            where: { contact_uuid: uuid },
            orderBy: [{ type: 'asc' }, { created_at: 'asc' }],
        });
    }

    async createContactInfo(
        organisation_uuid: string,
        uuid: string,
        dto: CreateContactInfoDto,
    ) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.prisma.contactInfo.create({
            data: {
                contact_uuid: uuid,
                type: dto.type,
                value: dto.value.trim(),
            },
        });
    }

    async updateContactInfo(
        organisation_uuid: string,
        uuid: string,
        infoUuid: string,
        dto: UpdateContactInfoDto,
    ) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const existing = await this.prisma.contactInfo.findFirst({
            where: { uuid: infoUuid, contact_uuid: uuid },
        });
        if (!existing) {
            throw new NotFoundException(`Contact info ${infoUuid} not found`);
        }
        return this.prisma.contactInfo.update({
            where: { uuid: infoUuid },
            data: {
                ...(dto.type !== undefined && { type: dto.type }),
                ...(dto.value !== undefined && { value: dto.value.trim() }),
            },
        });
    }

    async removeContactInfo(
        organisation_uuid: string,
        uuid: string,
        infoUuid: string,
    ): Promise<{ uuid: string }> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const existing = await this.prisma.contactInfo.findFirst({
            where: { uuid: infoUuid, contact_uuid: uuid },
        });
        if (!existing) {
            throw new NotFoundException(`Contact info ${infoUuid} not found`);
        }
        await this.prisma.contactInfo.delete({ where: { uuid: infoUuid } });
        return { uuid: infoUuid };
    }

    async addNote(
        organisation_uuid: string,
        uuid: string,
        dto: AddNoteDto,
    ): Promise<Interaction> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.prisma.interaction.create({
            data: {
                contact_uuid: uuid,
                organisation_uuid,
                type: InteractionType.NOTE,
                content: dto.content,
            },
        });
    }

    async logCall(
        organisation_uuid: string,
        uuid: string,
        dto: LogCallDto,
        user_uuid?: string,
    ): Promise<Interaction> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const metadata: Prisma.InputJsonValue = {
            outcome: dto.outcome,
            direction: dto.direction,
            ...(dto.reached_owner !== undefined && { reached_owner: dto.reached_owner }),
            ...(dto.duration_minutes !== undefined && { duration_minutes: dto.duration_minutes }),
            ...(dto.occurred_at && { occurred_at: dto.occurred_at }),
        };
        const interaction = await this.prisma.interaction.create({
            data: {
                contact_uuid: uuid,
                organisation_uuid,
                type: InteractionType.CALL,
                content: dto.content?.trim() || null,
                metadata,
                call_note_status: dto.note_status ?? null,
                created_by_user_uuid: user_uuid ?? null,
            },
        });
        if (user_uuid) {
            void this.messagingGoalsService.onActivity({
                metric: GoalMetric.CALL,
                organisation_uuid,
                user_uuid,
            });
        }
        return interaction;
    }

    async logMeeting(
        organisation_uuid: string,
        uuid: string,
        dto: LogMeetingDto,
    ): Promise<Interaction> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const metadata: Prisma.InputJsonValue = {
            outcome: dto.outcome,
            occurred_at: dto.occurred_at,
            ...(dto.duration_minutes !== undefined && { duration_minutes: dto.duration_minutes }),
            ...(dto.location?.trim() && { location: dto.location.trim() }),
        };
        return this.prisma.interaction.create({
            data: {
                contact_uuid: uuid,
                organisation_uuid,
                type: InteractionType.MEETING,
                content: dto.content?.trim() || null,
                metadata,
            },
        });
    }

    async logEmail(
        organisation_uuid: string,
        uuid: string,
        dto: LogEmailDto,
    ): Promise<Interaction> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const metadata: Prisma.InputJsonValue = {
            direction: dto.direction,
            ...(dto.subject?.trim() && { subject: dto.subject.trim() }),
            ...(dto.occurred_at && { occurred_at: dto.occurred_at }),
        };
        return this.prisma.interaction.create({
            data: {
                contact_uuid: uuid,
                organisation_uuid,
                type: InteractionType.EMAIL,
                content: dto.content?.trim() || null,
                metadata,
            },
        });
    }

    async logSms(
        organisation_uuid: string,
        uuid: string,
        dto: LogSmsDto,
    ): Promise<Interaction> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const metadata: Prisma.InputJsonValue = {
            direction: dto.direction,
            ...(dto.occurred_at && { occurred_at: dto.occurred_at }),
        };
        return this.prisma.interaction.create({
            data: {
                contact_uuid: uuid,
                organisation_uuid,
                type: InteractionType.SMS,
                content: dto.content?.trim() || null,
                metadata,
            },
        });
    }

    /** Only entries a member logged by hand can be edited or deleted; system-recorded events and sent messages can't. */
    private async requireManualInteraction(organisation_uuid: string, contact_uuid: string, interaction_uuid: string) {
        const interaction = await this.prisma.interaction.findFirst({
            where: { uuid: interaction_uuid, contact_uuid, organisation_uuid },
        });
        if (!interaction) throw new NotFoundException(`Interaction ${interaction_uuid} not found`);
        const manualTypes: InteractionType[] = [
            InteractionType.CALL,
            InteractionType.MEETING,
            InteractionType.EMAIL,
            InteractionType.SMS,
            InteractionType.NOTE,
        ];
        if (!manualTypes.includes(interaction.type) || interaction.outreach_message_uuid) {
            throw new BadRequestException('Only manually logged activity can be changed');
        }
        return interaction;
    }

    async updateInteraction(
        organisation_uuid: string,
        contact_uuid: string,
        interaction_uuid: string,
        dto: UpdateInteractionDto,
    ): Promise<Interaction> {
        const interaction = await this.requireManualInteraction(organisation_uuid, contact_uuid, interaction_uuid);
        const type = interaction.type;

        const allowed: Record<string, (keyof UpdateInteractionDto)[]> = {
            [InteractionType.CALL]: ['outcome', 'direction', 'reached_owner', 'duration_minutes', 'occurred_at', 'content', 'note_status'],
            [InteractionType.MEETING]: ['outcome', 'duration_minutes', 'occurred_at', 'location', 'content'],
            [InteractionType.EMAIL]: ['direction', 'subject', 'occurred_at', 'content'],
            [InteractionType.SMS]: ['direction', 'occurred_at', 'content'],
            [InteractionType.NOTE]: ['content'],
        };
        const rejected = (Object.keys(dto) as (keyof UpdateInteractionDto)[]).filter(
            (key) => dto[key] !== undefined && !allowed[type].includes(key),
        );
        if (rejected.length) {
            throw new BadRequestException(`${rejected.join(', ')} cannot be set on a ${type.toLowerCase()}`);
        }
        if (dto.outcome !== undefined) {
            const valid = type === InteractionType.CALL ? CallOutcome : MeetingOutcome;
            if (!(Object.values(valid) as string[]).includes(dto.outcome)) {
                throw new BadRequestException(`Invalid ${type.toLowerCase()} outcome`);
            }
        }

        const current = (interaction.metadata as Record<string, unknown> | null) ?? {};
        const metadata: Record<string, unknown> = { ...current };
        if (dto.outcome !== undefined) metadata.outcome = dto.outcome;
        if (dto.direction !== undefined) metadata.direction = dto.direction;
        if (dto.reached_owner !== undefined) metadata.reached_owner = dto.reached_owner;
        if (dto.duration_minutes !== undefined) metadata.duration_minutes = dto.duration_minutes;
        if (dto.occurred_at !== undefined) metadata.occurred_at = dto.occurred_at;
        for (const key of ['location', 'subject'] as const) {
            if (dto[key] === undefined) continue;
            const value = dto[key]!.trim();
            if (value) metadata[key] = value;
            else delete metadata[key];
        }

        const data: Prisma.InteractionUpdateInput = {};
        if (type !== InteractionType.NOTE) data.metadata = metadata as Prisma.InputJsonValue;
        if (dto.content !== undefined) data.content = dto.content.trim() || null;
        if (dto.note_status !== undefined) data.call_note_status = dto.note_status;
        return this.prisma.interaction.update({ where: { uuid: interaction_uuid }, data });
    }

    async removeInteraction(organisation_uuid: string, contact_uuid: string, interaction_uuid: string) {
        const interaction = await this.requireManualInteraction(organisation_uuid, contact_uuid, interaction_uuid);
        await this.prisma.interaction.delete({ where: { uuid: interaction_uuid } });
        // Goal progress is counted from logged calls, so recounting (and pushing the new numbers) is all it takes.
        if (interaction.type === InteractionType.CALL && interaction.created_by_user_uuid) {
            void this.messagingGoalsService.onActivity({
                metric: GoalMetric.CALL,
                organisation_uuid,
                user_uuid: interaction.created_by_user_uuid,
                occurred_at: interaction.created_at,
            });
        }
        return { uuid: interaction_uuid };
    }

    /**
     * Sends a freeform reply to a contact who has already replied to `outreach_message_uuid`
     * (threaded onto that conversation via In-Reply-To). Marked `is_manual_reply` so
     * OutreachSendWorker starts the "are they still quiet" follow-up clock on send -
     * deliberately narrower than "any manual email," which would also catch one-off
     * cold sends that were never part of a back-and-forth.
     */
    async replyToContact(
        organisation_uuid: string,
        uuid: string,
        dto: ReplyToContactDto,
        sent_by_user_uuid: string,
    ): Promise<OutreachMessage> {
        const contact = await this.requireOwnedContact(organisation_uuid, uuid);
        if (!hasUsableContactEmail(contact.email)) {
            throw new BadRequestException('Contact has no email');
        }

        const sourceMessage = await this.prisma.outreachMessage.findFirst({
            where: { uuid: dto.outreach_message_uuid, organisation_uuid, contact_uuid: uuid },
        });
        if (!sourceMessage) {
            throw new NotFoundException(`Outreach message ${dto.outreach_message_uuid} not found`);
        }
        if (!sourceMessage.replied_at) {
            throw new BadRequestException('Can only reply to a message that has received a reply');
        }

        const sanitized = sanitizeEmailHtml(dto.content);
        if (isEmailHtmlEmpty(sanitized)) {
            throw new BadRequestException('Reply body cannot be empty');
        }

        const baseSubject = (sourceMessage.reply_subject ?? sourceMessage.subject)?.trim();
        const subject =
            dto.subject?.trim() ||
            (baseSubject ? `Re: ${baseSubject.replace(/^re:\s*/i, '')}` : 'Re: your message');

        // Send the reply from the same account the contact actually heard from - otherwise
        // it falls back to the org's default provider, which can silently differ from
        // whichever integration originally sent this thread (e.g. a specific SMTP mailbox).
        const sourceProvider = sourceMessage.email_provider;
        const providerMetadata =
            (sourceProvider === ExternalIntegrationProvider.RESEND ||
                sourceProvider === ExternalIntegrationProvider.SMTP) &&
            sourceMessage.email_account
                ? (buildEmailProviderMetadata({
                      provider: sourceProvider,
                      account: sourceMessage.email_account,
                      domain_uuid: sourceMessage.email_domain_uuid ?? undefined,
                  }) as Prisma.InputJsonValue)
                : undefined;

        const thread_uuid = await this.threadsService.resolveThreadForNewMessage({
            organisation_uuid,
            contact_uuid: uuid,
            channel: Channel.EMAIL,
            subject,
            reply_to_thread_uuid: sourceMessage.thread_uuid,
        });

        // In-Reply-To below points at the contact's inbound reply (sourceMessage.inbound_message_id),
        // so References is sourceMessage's own chain plus its Message-ID plus that inbound id -
        // the full ancestor list, not just the immediate parent.
        const references = [
            sourceMessage.references,
            sourceMessage.message_id,
            sourceMessage.inbound_message_id,
        ]
            .filter((value): value is string => !!value?.trim())
            .join(' ') || null;

        const message = await this.prisma.outreachMessage.create({
            data: {
                organisation_uuid,
                contact_uuid: uuid,
                sent_by_user_uuid,
                channel: Channel.EMAIL,
                subject,
                content: sanitized,
                status: MsgStatus.PENDING,
                sequence_enrollment_uuid: sourceMessage.sequence_enrollment_uuid,
                in_reply_to_message_id: sourceMessage.inbound_message_id,
                message_id: generateMessageId(),
                references,
                thread_uuid,
                is_manual_reply: true,
                ...(providerMetadata ? { metadata: providerMetadata } : {}),
            },
        });
        await this.threadsService.recordMessageOnThread(thread_uuid);

        await this.outreachService.enqueueMessage(message.uuid);
        return message;
    }

    async listThreads(organisation_uuid: string, uuid: string) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.threadsService.listThreadsForContact(organisation_uuid, uuid);
    }

    async getInteractions(organisation_uuid: string, uuid: string) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.prisma.interaction.findMany({
            where: { contact_uuid: uuid },
            orderBy: { created_at: 'desc' },
            include: {
                outreach_message: {
                    select: {
                        uuid: true,
                        subject: true,
                        channel: true,
                        status: true,
                        sent_at: true,
                        reply_subject: true,
                        reply_text: true,
                        reply_html: true,
                    },
                },
            },
        });
    }

    async convertFromLead(organisation_uuid: string, lead_uuid: string) {
        const lead = await this.prisma.lead.findUnique({ where: { uuid: lead_uuid } });
        if (!lead) {
            throw new NotFoundException(`Lead ${lead_uuid} not found`);
        }

        const existingByLead = await this.prisma.contact.findFirst({
            where: { organisation_uuid, lead_uuid },
        });
        if (existingByLead) {
            return this.findOne(organisation_uuid, existingByLead.uuid);
        }

        const email = lead.email?.trim();
        if (email) {
            const existingByEmail = await findOwnedContactByEmail(this.prisma, organisation_uuid, email);
            if (existingByEmail) {
                return this.findOne(organisation_uuid, existingByEmail.uuid);
            }
        }

        try {
            const contact = await this.prisma.contact.create({
                data: {
                    organisation_uuid,
                    lead_uuid,
                    status: LeadStatus.NEW,
                    ...contactProfileFromLead(lead),
                },
            });
            await fillContactOpeningHoursIfEmpty(this.prisma, contact.uuid, openingHoursFromJson(lead.opening_hours));
            await this.reindexContact(contact.uuid);
            return this.findOne(organisation_uuid, contact.uuid);
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2002'
            ) {
                const raced = await this.prisma.contact.findFirst({
                    where: { organisation_uuid, lead_uuid },
                });
                if (raced) {
                    return this.findOne(organisation_uuid, raced.uuid);
                }
                throw new ConflictException(`Contact for lead ${lead_uuid} already exists`);
            }
            throw error;
        }
    }

    async triggerScore(
        organisation_uuid: string,
        uuid: string,
        dto?: { scoring_instruction_uuids?: string[] },
    ): Promise<{ jobId: string }> {
        const row = await this.prisma.contact.findFirst({
            where: { uuid, organisation_uuid },
        });
        if (!row) {
            throw new NotFoundException(`Contact ${uuid} not found`);
        }
        const linkedFilters = await loadLinkedFiltersForScore(this.prisma, uuid);
        const combined = combineFiltersForScore(linkedFilters);
        const allowed =
            combined?.filter_scoring_instructions.map((x) => x.scoring_instruction_uuid) ?? [];
        const bulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            title: `Score contact (${uuid})`,
            type: BulkJobType.CONTACT_SCORE,
            status: BulkJobStatus.QUEUED,
            progress_total: 1,
            queue_name: AI_PROCESS_QUEUE,
            reference_type: 'contact',
            reference_uuid: uuid,
        });
        const job = await enqueueContactScoreJob(
            this.aiProcessQueue,
            this.prisma,
            uuid,
            allowed,
            dto?.scoring_instruction_uuids,
            bulkJob.uuid,
        );
        await this.bulkJobsService.markRunning(bulkJob.uuid, { queue_job_id: job.jobId });
        return job;
    }

    async triggerBulkScore(
        organisation_uuid: string,
        dto: BulkTriggerScoreDto,
        user_uuid?: string | null,
    ): Promise<{ jobIds: string[]; queued: number; skipped_contacts: number; is_batch: false }> {
        const contactUuids = [...new Set(dto.contact_uuids)];
        const ruleUuids = [...new Set(dto.scoring_instruction_uuids)];

        const instructions = await this.prisma.scoringInstruction.findMany({
            where: { organisation_uuid, uuid: { in: ruleUuids } },
            select: { uuid: true },
        });
        if (instructions.length !== ruleUuids.length) {
            const found = new Set(instructions.map((i) => i.uuid));
            const missing = ruleUuids.filter((u) => !found.has(u));
            throw new NotFoundException(`Scoring instruction(s) not found: ${missing.join(', ')}`);
        }

        const contacts = await this.prisma.contact.findMany({
            where: { organisation_uuid, uuid: { in: contactUuids } },
        });
        if (contacts.length !== contactUuids.length) {
            const found = new Set(contacts.map((c) => c.uuid));
            const missing = contactUuids.filter((u) => !found.has(u));
            throw new NotFoundException(`Contact(s) not found: ${missing.join(', ')}`);
        }

        const skipped_contacts = 0;
        const scoreBulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            created_by_user_uuid: user_uuid,
            title: `Score contacts (${contacts.length})`,
            type: BulkJobType.CONTACT_SCORE,
            status: BulkJobStatus.QUEUED,
            progress_total: contacts.length,
            queue_name: AI_PROCESS_QUEUE,
            reference_type: 'contacts',
            metadata: {
                contact_uuids: contactUuids,
                scoring_instruction_uuids: ruleUuids,
            },
        });

        const { jobIds } = await enqueueContactScoreJobs(
            this.aiProcessQueue,
            this.prisma,
            contacts.map((c) => ({
                contactUuid: c.uuid,
                allowed: ruleUuids,
                scoringInstructionUuidsRequested: ruleUuids,
            })),
            scoreBulkJob.uuid,
        );

        if (jobIds.length === 0) {
            await this.bulkJobsService.cancel(scoreBulkJob.uuid, 'No eligible contacts to score');
            throw new BadRequestException(
                'No contacts to score with the chosen scoring rules.',
            );
        }

        await this.prisma.bulkJob.update({
            where: { uuid: scoreBulkJob.uuid },
            data: { progress_total: contacts.length },
        });
        await this.bulkJobsService.markRunning(scoreBulkJob.uuid, {
            queue_job_id: jobIds[0] ?? null,
            queue_job_ids: jobIds,
        });

        return { jobIds, queued: jobIds.length, skipped_contacts, is_batch: false as const };
    }

    async triggerBulkAiDraftMessages(
        organisation_uuid: string,
        dto: BulkAiDraftMessagesDto,
        sent_by_user_uuid: string,
    ): Promise<{ created: number; skipped: number; failed: number; queued?: number }> {
        const contactUuids = [...new Set(dto.contact_uuids)];
        const contacts = await this.prisma.contact.findMany({
            where: { organisation_uuid, uuid: { in: contactUuids } },
            include: { lead: true },
        });
        if (contacts.length !== contactUuids.length) {
            const found = new Set(contacts.map((c) => c.uuid));
            const missing = contactUuids.filter((u) => !found.has(u));
            throw new NotFoundException(`Contact(s) not found: ${missing.join(', ')}`);
        }

        const { generated, skipped, failed, message_uuids } =
            await this.contactAiService.draftBulkMessages(
                organisation_uuid,
                contacts,
                dto.channel,
                dto.prompt,
                dto.language,
                undefined,
                sent_by_user_uuid,
            );

        let queued = 0;
        if (dto.send && message_uuids.length > 0) {
            const messages = await this.prisma.outreachMessage.findMany({
                where: { uuid: { in: message_uuids }, organisation_uuid },
                select: { uuid: true, contact_uuid: true, channel: true },
            });

            let providerAssignments = new Map<string, EmailProviderTarget>();

            let senderProfileUuid: string | null = null;
            if (dto.send) {
                if (dto.sender_profile_uuid) {
                    await this.senderProfilesService.findOne(organisation_uuid, dto.sender_profile_uuid);
                    senderProfileUuid = dto.sender_profile_uuid;
                } else {
                    const defaultProfile = await this.senderProfilesService.findDefault(organisation_uuid);
                    senderProfileUuid = defaultProfile?.uuid ?? null;
                }
            }

            if (dto.channel === Channel.EMAIL) {
                const emailMessages = messages.filter((m) => m.channel === Channel.EMAIL);
                let allocations = dto.email_provider_allocations?.length
                    ? validateEmailProviderAllocations(
                          dto.email_provider_allocations,
                          emailMessages.length,
                      )
                    : null;

                if (!allocations?.length) {
                    const accounts =
                        await this.emailCredentialsService.resolveSendableAccounts(organisation_uuid);
                    allocations = buildEqualAllocations(accounts, emailMessages.length);
                }

                if (allocations?.length) {
                    for (const row of allocations) {
                        await this.emailCredentialsService.assertSendableAccount(
                            organisation_uuid,
                            row.provider,
                            row.account,
                        );
                    }
                    providerAssignments = assignEmailProviders(
                        emailMessages.map((m) => m.contact_uuid),
                        allocations,
                    );
                }
            }

            for (const message of messages) {
                try {
                    const assignment = providerAssignments.get(message.contact_uuid);
                    const metadataUpdates: Prisma.InputJsonValue | undefined = (() => {
                        let metadata: Record<string, unknown> = {};
                        if (assignment && message.channel === Channel.EMAIL) {
                            metadata = buildEmailProviderMetadata(assignment);
                        }
                        if (senderProfileUuid) {
                            metadata = mergeSenderProfileMetadata(metadata, senderProfileUuid);
                        }
                        return Object.keys(metadata).length > 0
                            ? (metadata as Prisma.InputJsonValue)
                            : undefined;
                    })();

                    if (metadataUpdates) {
                        await this.prisma.outreachMessage.update({
                            where: { uuid: message.uuid },
                            data: { metadata: metadataUpdates },
                        });
                    }
                    await this.outreachService.sendMessage(
                        organisation_uuid,
                        message.uuid,
                        {},
                        sent_by_user_uuid,
                    );
                    queued++;
                } catch (error) {
                    this.logger.error(
                        `Bulk AI draft send ${message.uuid} failed: ${error instanceof Error ? error.message : error}`,
                    );
                }
            }
        }

        return {
            created: generated,
            skipped,
            failed,
            ...(dto.send ? { queued } : {}),
        };
    }

    async triggerDraftMessages(
        organisation_uuid: string,
        uuid: string,
    ): Promise<{ jobId: string }> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const bulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            title: `Draft messages (${uuid})`,
            type: BulkJobType.AI_DRAFT_MESSAGES,
            status: BulkJobStatus.QUEUED,
            progress_total: 1,
            queue_name: AI_PROCESS_QUEUE,
            reference_type: 'contact',
            reference_uuid: uuid,
        });
        const job = await this.aiProcessQueue.add(
            `contact-draft:${uuid}`,
            { contact_uuid: uuid, action: 'draft' as const, bulk_job_uuid: bulkJob.uuid },
            { removeOnComplete: 100, removeOnFail: 100 },
        );
        await this.bulkJobsService.markRunning(bulkJob.uuid, { queue_job_id: String(job.id) });
        return { jobId: String(job.id) };
    }

    async draftAdHocMessage(
        organisation_uuid: string,
        dto: AiDraftMessageDto,
    ): Promise<{ subject: string | null; content: string }> {
        return this.contactAiService.draftAdHocMessage(organisation_uuid, dto);
    }

    async enrichContact(
        organisation_uuid: string,
        uuid: string,
        dto: EnrichContactDto,
        created_by_user_uuid?: string,
    ): Promise<{ jobId: string; bulk_job_uuid: string }> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        const row = await this.prisma.contact.findFirst({
            where: { uuid, organisation_uuid },
            include: { filter: true },
        });
        if (!row) {
            throw new NotFoundException(`Contact ${uuid} not found`);
        }
        const enrichment_sources = resolveContactEnrichmentSources(dto.sources, row.filter);
        const bulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            created_by_user_uuid,
            title: `Enrich contact (${row.name || uuid})`,
            type: BulkJobType.CONTACT_ENRICH,
            status: BulkJobStatus.QUEUED,
            progress_total: 1,
            progress_current: 0,
            queue_name: AI_PROCESS_QUEUE,
            reference_type: 'contact',
            reference_uuid: uuid,
            metadata: { contact_uuids: [uuid], sources: enrichment_sources },
        });
        const job = await enqueueContactEnrichmentJob(
            this.aiProcessQueue,
            uuid,
            enrichment_sources,
            bulkJob.uuid,
        );
        await this.bulkJobsService.markRunning(bulkJob.uuid, { queue_job_id: job.jobId });
        return { jobId: job.jobId, bulk_job_uuid: bulkJob.uuid };
    }

    async triggerBulkEnrich(
        organisation_uuid: string,
        dto: BulkEnrichContactsDto,
        created_by_user_uuid?: string,
    ): Promise<{ jobIds: string[]; queued: number; bulk_job_uuid: string }> {
        const unique = [...new Set(dto.uuids)];
        console.log('[bulk-enrich-debug] triggerBulkEnrich start', {
            organisation_uuid,
            created_by_user_uuid,
            uniqueCount: unique.length,
            sources: dto.sources,
        });
        const rows = await this.prisma.contact.findMany({
            where: { organisation_uuid, uuid: { in: unique } },
            include: { filter: true },
        });
        console.log('[bulk-enrich-debug] contacts loaded', {
            requested: unique.length,
            found: rows.length,
            sample: rows.slice(0, 3).map((r) => ({
                uuid: r.uuid,
                filter_uuid: r.filter_uuid,
                filter_sources: r.filter?.enrichment_sources,
            })),
        });
        if (rows.length !== unique.length) {
            const found = new Set(rows.map((r) => r.uuid));
            const missing = unique.filter((u) => !found.has(u));
            console.log('[bulk-enrich-debug] contacts missing', missing);
            throw new NotFoundException(`Contact(s) not found: ${missing.join(', ')}`);
        }

        const bulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            created_by_user_uuid,
            title: `Enrich contacts (${rows.length})`,
            type: BulkJobType.CONTACT_ENRICH,
            status: BulkJobStatus.QUEUED,
            progress_total: rows.length,
            progress_current: 0,
            queue_name: AI_PROCESS_QUEUE,
            reference_type: 'contacts',
            metadata: { contact_uuids: rows.map((r) => r.uuid), sources: dto.sources ?? [] },
        });
        console.log('[bulk-enrich-debug] bulk job created', {
            bulk_job_uuid: bulkJob.uuid,
            status: bulkJob.status,
            progress_total: bulkJob.progress_total,
            queue_name: bulkJob.queue_name,
        });

        const enqueueItems = rows.map((row) => ({
            contactUuid: row.uuid,
            enrichment_sources: resolveContactEnrichmentSources(dto.sources, row.filter),
        }));
        console.log('[bulk-enrich-debug] enqueue items', enqueueItems.map((i) => ({
            contactUuid: i.contactUuid,
            enrichment_sources: i.enrichment_sources,
        })));

        const { jobIds } = await enqueueContactEnrichmentJobs(
            this.aiProcessQueue,
            enqueueItems,
            bulkJob.uuid,
        );
        console.log('[bulk-enrich-debug] queue jobs added', {
            jobIds,
            queue: AI_PROCESS_QUEUE,
            bulk_job_uuid: bulkJob.uuid,
        });
        await this.bulkJobsService.markRunning(bulkJob.uuid, {
            queue_job_id: jobIds[0] ?? null,
            queue_job_ids: jobIds,
        });
        console.log('[bulk-enrich-debug] bulk job marked RUNNING', {
            bulk_job_uuid: bulkJob.uuid,
            jobIds,
        });
        return { jobIds, queued: rows.length, bulk_job_uuid: bulkJob.uuid };
    }

    async triggerBulkScrapeEmailsFromWebsites(
        organisation_uuid: string,
        dto: BulkScrapeContactEmailsDto,
        created_by_user_uuid?: string,
    ): Promise<{ queued: number; skipped: number; bulk_job_uuid: string | null }> {
        const hasUuids = Boolean(dto.contact_uuids?.length);
        const hasList = Boolean(dto.list_uuid);
        const hasFilters = dto.filters !== undefined && dto.filters !== null;

        if (!hasUuids && !hasList && !hasFilters) {
            throw new BadRequestException('Provide contact_uuids, list_uuid, or filters');
        }

        let candidateUuids: string[];

        if (hasUuids) {
            candidateUuids = [...new Set(dto.contact_uuids!)];
            const owned = await this.prisma.contact.findMany({
                where: { organisation_uuid, uuid: { in: candidateUuids } },
                select: { uuid: true },
            });
            if (owned.length !== candidateUuids.length) {
                const found = new Set(owned.map((r) => r.uuid));
                const missing = candidateUuids.filter((u) => !found.has(u));
                throw new NotFoundException(`Contact(s) not found: ${missing.join(', ')}`);
            }

            if (hasList) {
                const list = await this.prisma.contactList.findFirst({
                    where: { uuid: dto.list_uuid!, organisation_uuid },
                    select: { uuid: true },
                });
                if (!list) {
                    throw new NotFoundException('Contact list not found');
                }
                const members = await this.prisma.contactListMember.findMany({
                    where: {
                        list_uuid: dto.list_uuid!,
                        contact_uuid: { in: candidateUuids },
                    },
                    select: { contact_uuid: true },
                });
                const memberSet = new Set(members.map((m) => m.contact_uuid));
                const notInList = candidateUuids.filter((u) => !memberSet.has(u));
                if (notInList.length > 0) {
                    throw new BadRequestException(
                        `Contact(s) not in list: ${notInList.join(', ')}`,
                    );
                }
            }
        } else if (hasList) {
            const list = await this.prisma.contactList.findFirst({
                where: { uuid: dto.list_uuid!, organisation_uuid },
                select: { uuid: true },
            });
            if (!list) {
                throw new NotFoundException('Contact list not found');
            }
            const members = await this.prisma.contactListMember.findMany({
                where: { list_uuid: dto.list_uuid! },
                select: { contact_uuid: true },
            });
            candidateUuids = members.map((m) => m.contact_uuid);
        } else {
            const where = this.buildWhereInput(organisation_uuid, dto.filters!);
            this.applyAudienceFilters(where, dto.filters!);
            const rows = await this.prisma.contact.findMany({
                where,
                select: { uuid: true },
            });
            candidateUuids = rows.map((r) => r.uuid);
        }

        if (candidateUuids.length === 0) {
            return { queued: 0, skipped: 0, bulk_job_uuid: null };
        }

        const resolved = await this.prisma.contact.findMany({
            where: { organisation_uuid, uuid: { in: candidateUuids } },
            select: { uuid: true, website: true, email: true },
        });

        const eligible = resolved.filter(
            (row) =>
                row.website?.trim() &&
                (!row.email || row.email.trim() === ''),
        );

        const skipped = resolved.length - eligible.length;
        if (eligible.length === 0) {
            return { queued: 0, skipped, bulk_job_uuid: null };
        }

        const title = `Find emails from websites (${eligible.length})`;

        const bulkJob = await this.bulkJobsService.create({
            organisation_uuid,
            created_by_user_uuid,
            title,
            type: BulkJobType.CONTACT_EMAIL_SCRAPE,
            status: BulkJobStatus.RUNNING,
            progress_total: eligible.length,
            progress_current: 0,
            reference_type: hasList ? 'contact_list' : 'contacts',
            reference_uuid: hasList ? dto.list_uuid! : undefined,
            metadata: {
                contact_count: eligible.length,
                skipped,
            },
            started_at: new Date(),
        });

        void this.runBulkWebsiteEmailScrape(organisation_uuid, bulkJob.uuid, eligible).catch(
            (error) => {
                this.logger.error(
                    `Bulk email scrape job ${bulkJob.uuid} failed: ${error instanceof Error ? error.message : error}`,
                );
            },
        );

        return {
            queued: eligible.length,
            skipped,
            bulk_job_uuid: bulkJob.uuid,
        };
    }

    private async runBulkWebsiteEmailScrape(
        organisation_uuid: string,
        bulk_job_uuid: string,
        eligible: Array<{ uuid: string; website: string | null }>,
    ): Promise<void> {
        await Promise.all(
            eligible.map(async (row) => {
                let outcome: 'completed' | 'deferred' = 'completed';
                let failed = false;
                try {
                    outcome = await this.scrapeAndSaveContactEmail(
                        organisation_uuid,
                        row.uuid,
                        row.website!.trim(),
                        bulk_job_uuid,
                    );
                } catch (error) {
                    failed = true;
                    this.logger.error(
                        `Contact ${row.uuid} website email scrape failed: ${error instanceof Error ? error.message : error}`,
                    );
                }
                // 'deferred' means a Scrapio run was kicked off — the webhook/timeout dispatcher
                // will call completeBulkEmailScrapeItem itself once that run resolves.
                if (outcome !== 'deferred') {
                    await this.completeBulkEmailScrapeItem(bulk_job_uuid, { failed });
                }
            }),
        );
    }

    /** Called once per contact, whichever path resolves it (sync Apify, or the async Scrapio dispatcher/timeout). */
    async completeBulkEmailScrapeItem(bulk_job_uuid: string, opts: { failed: boolean }): Promise<void> {
        const existing = await this.prisma.bulkJob.findUnique({
            where: { uuid: bulk_job_uuid },
            select: { status: true },
        });
        if (
            !existing ||
            (existing.status !== BulkJobStatus.PENDING &&
                existing.status !== BulkJobStatus.QUEUED &&
                existing.status !== BulkJobStatus.RUNNING)
        ) {
            return;
        }
        if (opts.failed) {
            await this.bulkJobsService.incrementFailure(bulk_job_uuid);
        }
        const job = await this.bulkJobsService.incrementProgress(bulk_job_uuid);
        if (job.progress_current < job.progress_total) {
            return;
        }
        if (job.progress_failed >= job.progress_total) {
            await this.bulkJobsService.fail(
                bulk_job_uuid,
                `All ${job.progress_total} contact email scrapes failed`,
            );
            return;
        }
        await this.bulkJobsService.complete(
            bulk_job_uuid,
            job.progress_failed > 0 ? `${job.progress_failed}/${job.progress_total} contacts failed` : null,
        );
    }

    private async scrapeAndSaveContactEmail(
        organisation_uuid: string,
        contactUuid: string,
        website: string,
        bulk_job_uuid: string,
    ): Promise<'completed' | 'deferred'> {
        const contact = await this.prisma.contact.findFirst({
            where: { uuid: contactUuid, organisation_uuid },
            select: { uuid: true, lead_uuid: true },
        });
        if (!contact) {
            return 'completed';
        }

        const startUrls = await buildWebsiteEmailCrawlUrls(website);

        if (this.websiteCrawler.getActiveProvider() === 'scrapio') {
            // Ask Scrapio to extract the email itself via its built-in regex preset
            // (combined across all candidate pages) instead of fetching raw content and
            // running our own regex over it.
            await this.scrapioScrapeRequestService.initiate({
                organisation_uuid,
                operation: WebsiteScrapeOperation.CONTACT_EMAIL_SCRAPE,
                reference_uuid: contactUuid,
                urls: startUrls,
                context: { bulk_job_uuid },
                extraction: {
                    extraction_scope: 'COMBINED',
                    output_formats: ['STRUCTURED_JSON'],
                    output_schema: { emails: SCRAPIO_EMAIL_REGEX_FIELD },
                },
            });
            return 'deferred';
        }

        const pages = await this.websiteCrawler.crawlPages(
            organisation_uuid,
            {
                start_urls: startUrls,
                max_crawl_depth: 0,
                max_crawl_pages: startUrls.length,
                max_results: startUrls.length,
                save_html: true,
                save_markdown: true,
                html_transformer: 'none',
                aggressive_prune: false,
            },
            {
                operation: ApifyUsageOperation.CONTACT_EMAIL_SCRAPE,
                reference_type: 'contact',
                reference_uuid: contactUuid,
            },
        );
        await this.finishContactEmailScrape(organisation_uuid, contactUuid, pages);
        return 'completed';
    }

    /**
     * Post-crawl logic for the synchronous Apify path (above): extracts emails from raw crawled
     * content ourselves, then delegates to `saveFoundContactEmail`.
     */
    async finishContactEmailScrape(
        organisation_uuid: string,
        contactUuid: string,
        pages: CrawledPage[],
    ): Promise<void> {
        const emails = extractEmailsFromCrawledPages(pages);
        const email = pickBestContactEmail(emails);
        if (!email) {
            this.logger.debug(
                `No email found for contact ${contactUuid} across ${pages.length} pages`,
            );
            return;
        }
        await this.saveFoundContactEmail(organisation_uuid, contactUuid, email);
    }

    /**
     * Async Scrapio dispatcher (`WebsiteScrapeDispatchService`, modules/webhooks) entry point:
     * Scrapio already extracted the email itself via its built-in regex preset, so there's no
     * page content to run our own extraction over — just save whatever it found (if anything).
     */
    async finishContactEmailScrapeWithEmail(
        organisation_uuid: string,
        contactUuid: string,
        email: string | null,
    ): Promise<void> {
        if (!email) {
            this.logger.debug(`No email found for contact ${contactUuid}`);
            return;
        }
        await this.saveFoundContactEmail(organisation_uuid, contactUuid, email);
    }

    private async saveFoundContactEmail(
        organisation_uuid: string,
        contactUuid: string,
        email: string,
    ): Promise<void> {
        const contact = await this.prisma.contact.findFirst({
            where: { uuid: contactUuid, organisation_uuid },
            select: { uuid: true, lead_uuid: true },
        });
        if (!contact) {
            return;
        }

        const emailFields = await resolveEmailFieldsForWrite(email);
        if (!emailFields) {
            return;
        }

        const existingByEmail = await findOwnedContactByEmail(this.prisma, organisation_uuid, emailFields.email);
        if (existingByEmail && existingByEmail.uuid !== contactUuid) {
            await mergeContactsIntoCanonical(
                this.prisma,
                this.elasticsearchService,
                organisation_uuid,
                contactUuid,
                existingByEmail.uuid,
            );
            await this.prisma.lead.update({
                where: { uuid: existingByEmail.lead_uuid },
                data: emailFields,
            });
            await this.prisma.contact.update({
                where: { uuid: existingByEmail.uuid },
                data: emailFields,
            });
            const lead = await this.prisma.lead.findUnique({
                where: { uuid: existingByEmail.lead_uuid },
            });
            if (lead) {
                await this.elasticsearchService.indexLead(lead);
            }
            await this.reindexContact(existingByEmail.uuid);
            return;
        }

        await this.prisma.$transaction([
            this.prisma.contact.update({
                where: { uuid: contactUuid },
                data: emailFields,
            }),
            this.prisma.lead.update({
                where: { uuid: contact.lead_uuid },
                data: emailFields,
            }),
        ]);

        const lead = await this.prisma.lead.findUnique({ where: { uuid: contact.lead_uuid } });
        if (lead) {
            await this.elasticsearchService.indexLead(lead);
        }
        await this.reindexContact(contactUuid);
    }

    async findEnrichmentsForContact(
        organisation_uuid: string,
        uuid: string,
        query: ListEnrichmentsDto,
    ) {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.enrichmentQueryService.findForTarget('contact', uuid, query);
    }

    async getUserTags(organisation_uuid: string): Promise<string[]> {
        const rows = await this.prisma.contactTag.findMany({
            where: { contact: { organisation_uuid } },
            distinct: ['tag'],
            select: { tag: true },
            orderBy: { tag: 'asc' },
        });
        return rows.map((r) => r.tag);
    }

    async listMessages(organisation_uuid: string, uuid: string): Promise<OutreachMessage[]> {
        await this.requireOwnedContact(organisation_uuid, uuid);
        return this.prisma.outreachMessage.findMany({
            where: { contact_uuid: uuid },
            orderBy: { created_at: 'desc' },
        });
    }

    private async applyManualCreateExtras(
        organisation_uuid: string,
        contact_uuid: string,
        dto: CreateContactDto,
    ): Promise<void> {
        if (dto.tags && dto.tags.length > 0) {
            const existingTags = await this.prisma.contactTag.findMany({
                where: { contact_uuid },
                select: { tag: true },
            });
            const have = new Set(existingTags.map((t) => t.tag));
            const missing = dto.tags.filter((tag) => !have.has(tag));
            if (missing.length > 0) {
                await this.prisma.contactTag.createMany({
                    data: missing.map((tag) => ({ contact_uuid, tag })),
                    skipDuplicates: true,
                });
            }
        }

        if (dto.notes?.trim()) {
            await this.prisma.interaction.create({
                data: {
                    contact_uuid,
                    organisation_uuid,
                    type: InteractionType.NOTE,
                    content: dto.notes.trim(),
                },
            });
        }
    }

    private async requireOwnedContact(organisation_uuid: string, uuid: string): Promise<Contact> {
        const contact = await this.prisma.contact.findFirst({
            where: { uuid, organisation_uuid },
        });
        if (!contact) {
            throw new NotFoundException(`Contact ${uuid} not found`);
        }
        return contact;
    }

    private async reindexContact(uuid: string): Promise<void> {
        const fresh = await this.prisma.contact.findUnique({
            where: { uuid },
            include: {
                lead: true,
                tags: true,
                contact_scores: {
                    include: { scoring_instruction: { select: { uuid: true, name: true } } },
                },
            },
        });
        if (fresh) {
            await this.elasticsearchService.indexContact(fresh);
        }
    }
}
