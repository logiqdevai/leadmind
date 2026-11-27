import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InteractionType, LeadStatus, OrgTagEntityType, Prisma, ReminderStatus } from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { ContactsService } from '@/modules/contacts/contacts.service';
import {
    CONTACT_EXPORT_INCLUDE,
    ContactsExportService,
    type ContactExportRow,
} from '@/modules/contacts/services/contacts-export.service';
import { shapeContactFilterFields } from '@/modules/contacts/utils/contact-filter-link.utils';
import { belowScoreContactFilter } from '@/modules/contacts/utils/contact-score-filter.utils';
import { CampaignContactResolverService } from '@/modules/marketing-campaigns/services/campaign-contact-resolver.service';
import { CampaignFiltersDto } from '@/modules/marketing-campaigns/dto/campaign-filters.dto';
import { OrgTagsService } from '@/modules/org-tags/org-tags.service';
import { CreateContactListDto } from './dto/create-contact-list.dto';
import { UpdateContactListDto } from './dto/update-contact-list.dto';
import { ListContactListsDto } from './dto/list-contact-lists.dto';
import { AddListContactsDto } from './dto/add-list-contacts.dto';
import { BulkAddListContactsDto } from './dto/bulk-add-list-contacts.dto';
import { ListContactListMembersDto } from './dto/list-contact-list-members.dto';
import type { ContactListMemberSortField } from './constants/contact-list-member-sort-fields.constants';
import type { SortOrder } from '@/modules/contacts/constants/contact-sort-fields.constants';

@Injectable()
export class ContactListsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly contactsService: ContactsService,
        private readonly contactsExportService: ContactsExportService,
        private readonly campaignContactResolver: CampaignContactResolverService,
        private readonly orgTags: OrgTagsService,
    ) {}

    private readonly listCountInclude = {
        _count: { select: { members: true, children: true } },
        assigned_user: { select: { uuid: true, full_name: true, email: true } },
    } as const;

    private async assertAssigneeInOrganisation(organisation_uuid: string, user_uuid: string) {
        const member = await this.prisma.organisationMember.findUnique({
            where: { organisation_uuid_user_uuid: { organisation_uuid, user_uuid } },
            select: { uuid: true },
        });
        if (!member) throw new BadRequestException('That team member is not part of this organisation');
    }

    private mapListWithCounts<
        T extends {
            _count: { members: number; children: number };
        },
    >(list: T) {
        return {
            ...list,
            contact_count: list._count.members,
            child_count: list._count.children,
        };
    }

    async create(organisation_uuid: string, dto: CreateContactListDto) {
        const parent_list_uuid = dto.parent_list_uuid ?? null;
        if (parent_list_uuid) {
            await this.assertValidParent(organisation_uuid, parent_list_uuid);
        }

        if (dto.tag_uuids?.length) await this.orgTags.assertTagsOwned(organisation_uuid, dto.tag_uuids);
        if (dto.assigned_user_uuid) await this.assertAssigneeInOrganisation(organisation_uuid, dto.assigned_user_uuid);

        const list = await this.prisma.contactList.create({
            data: {
                organisation_uuid,
                title: dto.title.trim(),
                description: dto.description?.trim() || null,
                parent_list_uuid,
                assigned_user_uuid: dto.assigned_user_uuid ?? null,
            },
            include: this.listCountInclude,
        });

        if (dto.tag_uuids?.length) {
            await this.orgTags.setTags(organisation_uuid, OrgTagEntityType.CONTACT_LIST, list.uuid, dto.tag_uuids);
        }

        return this.withTags(organisation_uuid, this.mapListWithCounts(list));
    }

    private async withTags<T extends { uuid: string }>(organisation_uuid: string, list: T) {
        const [withTags] = await this.orgTags.withTags(organisation_uuid, OrgTagEntityType.CONTACT_LIST, [list]);
        return withTags;
    }

    async findAll(organisation_uuid: string, query: ListContactListsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const skip = (page - 1) * limit;

        const where: Prisma.ContactListWhereInput = { organisation_uuid };

        if (query.parent_list_uuid) {
            where.parent_list_uuid = query.parent_list_uuid;
        } else if (query.root_only) {
            where.parent_list_uuid = null;
        }

        if (query.assigned_user_uuid) where.assigned_user_uuid = query.assigned_user_uuid;

        if (query.search?.trim()) {
            const search = query.search.trim();
            where.OR = [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
            ];
        }

        const tagWhere = await this.orgTags.buildWhere(organisation_uuid, OrgTagEntityType.CONTACT_LIST, query);
        if (tagWhere) where.uuid = tagWhere.uuid;

        const [data, total] = await Promise.all([
            this.prisma.contactList.findMany({
                where,
                skip,
                take: limit,
                orderBy: { updated_at: 'desc' },
                include: this.listCountInclude,
            }),
            this.prisma.contactList.count({ where }),
        ]);

        const lists = await this.orgTags.withTags(
            organisation_uuid,
            OrgTagEntityType.CONTACT_LIST,
            data.map((list) => this.mapListWithCounts(list)),
        );

        return {
            data: lists,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    async findOne(organisation_uuid: string, uuid: string) {
        const list = await this.prisma.contactList.findFirst({
            where: { uuid, organisation_uuid },
            include: this.listCountInclude,
        });

        if (!list) throw new NotFoundException('Contact list not found');

        return this.withTags(organisation_uuid, this.mapListWithCounts(list));
    }

    async update(organisation_uuid: string, uuid: string, dto: UpdateContactListDto) {
        await this.ensureListOwned(organisation_uuid, uuid);

        if (dto.parent_list_uuid) {
            await this.assertValidParent(organisation_uuid, dto.parent_list_uuid, uuid);
        }

        if (dto.assigned_user_uuid) await this.assertAssigneeInOrganisation(organisation_uuid, dto.assigned_user_uuid);

        const parentData =
            dto.parent_list_uuid === undefined
                ? {}
                : { parent_list_uuid: dto.parent_list_uuid };

        const list = await this.prisma.contactList.update({
            where: { uuid },
            data: {
                ...(dto.title !== undefined && { title: dto.title.trim() }),
                ...(dto.description !== undefined && {
                    description: dto.description?.trim() || null,
                }),
                ...parentData,
                ...(dto.assigned_user_uuid !== undefined && { assigned_user_uuid: dto.assigned_user_uuid }),
            },
            include: this.listCountInclude,
        });

        if (dto.tag_uuids !== undefined) {
            await this.orgTags.setTags(organisation_uuid, OrgTagEntityType.CONTACT_LIST, uuid, dto.tag_uuids);
        }

        return this.withTags(organisation_uuid, this.mapListWithCounts(list));
    }

    async remove(organisation_uuid: string, uuid: string) {
        await this.ensureListOwned(organisation_uuid, uuid);
        // Sublists cascade-delete with their parent, so clear tag assignments for the whole subtree.
        const subtree = [uuid];
        for (let i = 0; i < subtree.length; i++) {
            const children = await this.prisma.contactList.findMany({
                where: { parent_list_uuid: subtree[i] },
                select: { uuid: true },
            });
            subtree.push(...children.map((c) => c.uuid));
        }
        await this.prisma.contactList.delete({ where: { uuid } });
        await this.orgTags.deleteForEntities(OrgTagEntityType.CONTACT_LIST, subtree);
        return { uuid };
    }

    private buildMemberOrderBy(
        sortBy?: ContactListMemberSortField,
        sortOrder?: SortOrder,
    ): Prisma.ContactListMemberOrderByWithRelationInput {
        if (!sortBy) return { created_at: 'desc' };
        const order = sortOrder ?? 'asc';
        if (sortBy === 'added_at') return { created_at: order };
        if (sortBy === 'list_status') return { status: order };
        // "called"/"reminder" sort on aggregates Prisma can't order by; findMembers handles them in SQL.
        if (sortBy === 'called' || sortBy === 'reminder') return { created_at: 'desc' };
        return { contact: { [sortBy]: order } as Prisma.ContactOrderByWithRelationInput };
    }

    /** Member ids of the list matching `where`, ordered by an activity aggregate (logged calls or pending reminders). */
    private async findMemberIdsOrderedByActivity(
        organisation_uuid: string,
        where: Prisma.ContactListMemberWhereInput,
        sortBy: 'called' | 'reminder',
        order: SortOrder,
        skip: number,
        take: number,
        viewer_uuid?: string,
    ): Promise<number[]> {
        const matching = await this.prisma.contactListMember.findMany({ where, select: { id: true } });
        if (matching.length === 0) return [];
        const direction = Prisma.raw(order === 'desc' ? 'DESC' : 'ASC');
        // Calls order by their latest time; reminders by the next one due.
        const aggregate =
            sortBy === 'called'
                ? Prisma.sql`
                    SELECT contact_uuid, COUNT(*) AS cnt, MAX(created_at) AS at
                    FROM "Interaction"
                    WHERE organisation_uuid = ${organisation_uuid}
                      AND type = ${InteractionType.CALL}::"InteractionType"
                    GROUP BY contact_uuid`
                : Prisma.sql`
                    SELECT contact_uuid, COUNT(*) AS cnt, MIN(remind_at) AS at
                    FROM reminders
                    WHERE organisation_uuid = ${organisation_uuid}
                      AND status = ${ReminderStatus.PENDING}::"ReminderStatus"
                      AND (is_private = false OR created_by_user_uuid = ${viewer_uuid ?? null})
                    GROUP BY contact_uuid`;
        const rows = await this.prisma.$queryRaw<{ id: number }[]>`
            SELECT m.id
            FROM contact_list_members m
            LEFT JOIN (${aggregate}) c ON c.contact_uuid = m.contact_uuid
            WHERE m.id IN (${Prisma.join(matching.map((m) => m.id))})
            ORDER BY COALESCE(c.cnt, 0) ${direction}, c.at ${direction} NULLS LAST, m.id ASC
            LIMIT ${take} OFFSET ${skip}
        `;
        return rows.map((r) => r.id);
    }

    /** `call_count`/`last_called_at` count every call logged on the contact in the organisation, whoever logged it. */
    async findMembers(organisation_uuid: string, listUuid: string, query: ListContactListMembersDto, viewer_uuid?: string) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const skip = (page - 1) * limit;

        const contactWhere = this.contactsService.buildWhereInput(organisation_uuid, query);
        this.contactsService.applyAudienceFilters(contactWhere, query);

        const where: Prisma.ContactListMemberWhereInput = {
            list_uuid: listUuid,
            contact: contactWhere,
        };

        const activitySort = query.sort_by === 'called' || query.sort_by === 'reminder' ? query.sort_by : null;
        const calledIds = activitySort
            ? await this.findMemberIdsOrderedByActivity(
                  organisation_uuid,
                  where,
                  activitySort,
                  query.sort_order ?? 'asc',
                  skip,
                  limit,
                  viewer_uuid,
              )
            : null;

        const [unorderedMembers, total] = await Promise.all([
            this.prisma.contactListMember.findMany({
                where: calledIds ? { id: { in: calledIds } } : where,
                include: {
                    contact: {
                        include: {
                            tags: true,
                            lead: true,
                            filter: { select: { uuid: true, name: true } },
                            contact_filters: {
                                include: { filter: { select: { uuid: true, name: true } } },
                            },
                            contact_scores: {
                                include: {
                                    scoring_instruction: { select: { uuid: true, name: true } },
                                },
                            },
                        },
                    },
                },
                ...(calledIds
                    ? {}
                    : {
                          orderBy: this.buildMemberOrderBy(query.sort_by, query.sort_order),
                          skip,
                          take: limit,
                      }),
            }),
            this.prisma.contactListMember.count({ where }),
        ]);

        const members = calledIds
            ? calledIds.flatMap((id) => unorderedMembers.filter((m) => m.id === id))
            : unorderedMembers;

        const calls = await this.prisma.interaction.groupBy({
            by: ['contact_uuid'],
            where: {
                organisation_uuid,
                type: InteractionType.CALL,
                contact_uuid: { in: members.map((m) => m.contact_uuid) },
            },
            _count: { _all: true },
            _max: { created_at: true },
        });
        const callsByContact = new Map(calls.map((c) => [c.contact_uuid, c]));

        const reminders = await this.prisma.reminder.groupBy({
            by: ['contact_uuid'],
            where: {
                organisation_uuid,
                status: ReminderStatus.PENDING,
                contact_uuid: { in: members.map((m) => m.contact_uuid) },
                // Other members' private reminders don't count.
                OR: [{ is_private: false }, { created_by_user_uuid: viewer_uuid ?? null }],
            },
            _count: { _all: true },
            _min: { remind_at: true },
        });
        const remindersByContact = new Map(reminders.map((r) => [r.contact_uuid, r]));

        return {
            data: members.map((m) => {
                const { contact_filters, filter, tags, ...rest } = m.contact;
                const call = callsByContact.get(m.contact_uuid);
                const reminder = remindersByContact.get(m.contact_uuid);
                const shaped = shapeContactFilterFields({
                    ...m.contact,
                    filter,
                    contact_filters,
                });
                return {
                    ...rest,
                    filter: shaped.filter,
                    also_found_by: shaped.also_found_by,
                    filters: shaped.filters,
                    tags: tags.map((t) => t.tag),
                    member_uuid: m.uuid,
                    added_at: m.created_at,
                    list_status: m.status,
                    call_count: call?._count._all ?? 0,
                    last_called_at: call?._max.created_at ?? null,
                    reminder_count: reminder?._count._all ?? 0,
                    next_reminder_at: reminder?._min.remind_at ?? null,
                };
            }),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    /** Every list member matching the filters, as an .xlsx buffer, plus the list title for naming. */
    async exportMembers(
        organisation_uuid: string,
        listUuid: string,
        query: ListContactListMembersDto,
    ): Promise<{ buffer: Buffer; title: string }> {
        const list = await this.prisma.contactList.findFirst({
            where: { uuid: listUuid, organisation_uuid },
            select: { title: true },
        });
        if (!list) throw new NotFoundException('Contact list not found');

        const contactWhere = this.contactsService.buildWhereInput(organisation_uuid, query);
        this.contactsService.applyAudienceFilters(contactWhere, query);
        const where: Prisma.ContactListMemberWhereInput = {
            list_uuid: listUuid,
            contact: contactWhere,
        };

        const batchSize = 1000;
        const rows: ContactExportRow[] = [];
        for (let skip = 0; ; skip += batchSize) {
            const batch = await this.prisma.contactListMember.findMany({
                where,
                include: { contact: { include: CONTACT_EXPORT_INCLUDE } },
                orderBy: [this.buildMemberOrderBy(query.sort_by, query.sort_order), { id: 'asc' }],
                skip,
                take: batchSize,
            });
            rows.push(
                ...batch.map((m) => ({
                    contact: m.contact,
                    membership: { added_at: m.created_at, status: m.status },
                })),
            );
            if (batch.length < batchSize) break;
        }

        const buffer = await this.contactsExportService.buildWorkbook(rows, {
            includeListColumns: true,
        });
        return { buffer, title: list.title };
    }

    async updateMemberStatus(
        organisation_uuid: string,
        listUuid: string,
        contactUuid: string,
        status: LeadStatus,
    ) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const member = await this.prisma.contactListMember.findFirst({
            where: { list_uuid: listUuid, contact_uuid: contactUuid },
        });
        if (!member) throw new NotFoundException('Contact is not in this list');

        return this.prisma.contactListMember.update({
            where: { uuid: member.uuid },
            data: { status },
        });
    }

    async addContacts(organisation_uuid: string, listUuid: string, dto: AddListContactsDto) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const ownedContacts = await this.prisma.contact.findMany({
            where: {
                organisation_uuid,
                uuid: { in: dto.contact_uuids },
            },
            select: { uuid: true },
        });

        if (ownedContacts.length !== dto.contact_uuids.length) {
            throw new BadRequestException('One or more contacts were not found');
        }

        const result = await this.prisma.contactListMember.createMany({
            data: dto.contact_uuids.map((contact_uuid) => ({
                list_uuid: listUuid,
                contact_uuid,
            })),
            skipDuplicates: true,
        });

        await this.prisma.contactList.update({
            where: { uuid: listUuid },
            data: { updated_at: new Date() },
        });

        return { added: result.count };
    }

    async bulkAddContacts(organisation_uuid: string, listUuid: string, dto: BulkAddListContactsDto) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const existingMemberUuids = await this.getMemberContactUuids(listUuid);
        const filters: CampaignFiltersDto = {
            ...dto.filters,
            exclude_uuids: [
                ...new Set([
                    ...(dto.filters.exclude_uuids ?? []),
                    ...existingMemberUuids,
                ]),
            ],
        };

        const where = this.campaignContactResolver.buildWhereInput(organisation_uuid, filters, {
            mode: 'preview',
        });
        if (filters.contact_list_uuid) {
            await this.contactsService.applyContactListIncludeFilter(
                where,
                organisation_uuid,
                filters.contact_list_uuid,
            );
        }
        const matching = await this.prisma.contact.findMany({
            where,
            select: { uuid: true },
        });

        if (matching.length === 0) {
            return { added: 0 };
        }

        const result = await this.prisma.contactListMember.createMany({
            data: matching.map((c) => ({
                list_uuid: listUuid,
                contact_uuid: c.uuid,
            })),
            skipDuplicates: true,
        });

        await this.prisma.contactList.update({
            where: { uuid: listUuid },
            data: { updated_at: new Date() },
        });

        return { added: result.count };
    }

    async removeContact(organisation_uuid: string, listUuid: string, contactUuid: string) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const member = await this.prisma.contactListMember.findFirst({
            where: { list_uuid: listUuid, contact_uuid: contactUuid },
        });

        if (!member) throw new NotFoundException('Contact is not in this list');

        await this.prisma.contactListMember.delete({ where: { uuid: member.uuid } });

        await this.prisma.contactList.update({
            where: { uuid: listUuid },
            data: { updated_at: new Date() },
        });

        return { contact_uuid: contactUuid };
    }

    async removeContactsBelowScore(
        organisation_uuid: string,
        listUuid: string,
        minScore = 6,
    ) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const result = await this.prisma.contactListMember.deleteMany({
            where: {
                list_uuid: listUuid,
                contact: belowScoreContactFilter(minScore),
            },
        });

        if (result.count > 0) {
            await this.prisma.contactList.update({
                where: { uuid: listUuid },
                data: { updated_at: new Date() },
            });
        }

        return { removed: result.count };
    }

    async moveContactsBelowScore(
        organisation_uuid: string,
        listUuid: string,
        targetListUuid: string,
        minScore = 6,
    ) {
        if (listUuid === targetListUuid) {
            throw new BadRequestException('Source and destination lists must be different');
        }

        await Promise.all([
            this.ensureListOwned(organisation_uuid, listUuid),
            this.ensureListOwned(organisation_uuid, targetListUuid),
        ]);

        const members = await this.prisma.contactListMember.findMany({
            where: {
                list_uuid: listUuid,
                contact: belowScoreContactFilter(minScore),
            },
            select: { contact_uuid: true },
        });

        if (members.length === 0) {
            return { moved: 0 };
        }

        const contactUuids = members.map((m) => m.contact_uuid);

        await this.prisma.$transaction(async (tx) => {
            await tx.contactListMember.createMany({
                data: contactUuids.map((contact_uuid) => ({
                    list_uuid: targetListUuid,
                    contact_uuid,
                })),
                skipDuplicates: true,
            });

            await tx.contactListMember.deleteMany({
                where: {
                    list_uuid: listUuid,
                    contact_uuid: { in: contactUuids },
                },
            });

            const now = new Date();
            await Promise.all([
                tx.contactList.update({
                    where: { uuid: listUuid },
                    data: { updated_at: now },
                }),
                tx.contactList.update({
                    where: { uuid: targetListUuid },
                    data: { updated_at: now },
                }),
            ]);
        });

        return { moved: contactUuids.length };
    }

    async addContactsBelowScoreToList(
        organisation_uuid: string,
        listUuid: string,
        minScore = 6,
    ) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const matching = await this.prisma.contact.findMany({
            where: {
                organisation_uuid,
                ...belowScoreContactFilter(minScore),
            },
            select: { uuid: true },
        });

        if (matching.length === 0) {
            return { added: 0 };
        }

        const result = await this.prisma.contactListMember.createMany({
            data: matching.map((c) => ({
                list_uuid: listUuid,
                contact_uuid: c.uuid,
            })),
            skipDuplicates: true,
        });

        if (result.count > 0) {
            await this.prisma.contactList.update({
                where: { uuid: listUuid },
                data: { updated_at: new Date() },
            });
        }

        return { added: result.count };
    }

    async removeContacts(organisation_uuid: string, listUuid: string, contactUuids: string[]) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const unique = [...new Set(contactUuids)];
        const result = await this.prisma.contactListMember.deleteMany({
            where: {
                list_uuid: listUuid,
                contact_uuid: { in: unique },
            },
        });

        if (result.count === 0) {
            throw new NotFoundException('None of the contacts are in this list');
        }

        await this.prisma.contactList.update({
            where: { uuid: listUuid },
            data: { updated_at: new Date() },
        });

        return { removed: result.count };
    }

    async findDuplicateListContacts(organisation_uuid: string, listUuid: string) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const duplicateWhere: Prisma.ContactListMemberWhereInput = {
            list_uuid: listUuid,
            contact: {
                list_memberships: {
                    some: { list_uuid: { not: listUuid } },
                },
            },
        };

        const [members, total] = await Promise.all([
            this.prisma.contactListMember.findMany({
                where: duplicateWhere,
                select: {
                    contact: {
                        select: {
                            uuid: true,
                            name: true,
                            email: true,
                            list_memberships: {
                                where: { list_uuid: { not: listUuid } },
                                select: { list: { select: { uuid: true, title: true } } },
                            },
                        },
                    },
                },
                orderBy: { created_at: 'desc' },
                take: 100,
            }),
            this.prisma.contactListMember.count({ where: duplicateWhere }),
        ]);

        return {
            total,
            contacts: members.map((m) => ({
                uuid: m.contact.uuid,
                name: m.contact.name,
                email: m.contact.email,
                lists: m.contact.list_memberships.map((lm) => lm.list),
            })),
        };
    }

    async removeDuplicateListContacts(organisation_uuid: string, listUuid: string) {
        await this.ensureListOwned(organisation_uuid, listUuid);

        const result = await this.prisma.contactListMember.deleteMany({
            where: {
                list_uuid: listUuid,
                contact: {
                    list_memberships: {
                        some: { list_uuid: { not: listUuid } },
                    },
                },
            },
        });

        if (result.count > 0) {
            await this.prisma.contactList.update({
                where: { uuid: listUuid },
                data: { updated_at: new Date() },
            });
        }

        return { removed: result.count };
    }

    /**
     * Resolves which list a send should be attributed to for per-list status
     * promotion, if any: a manual send composed from a list's contacts tab
     * (`list_uuid` on the message), campaigns launched with a
     * `contact_list_uuid` filter, or sequence enrollments started from a
     * list-scoped bulk-enroll action.
     */
    async resolveAttributedListUuid(message: {
        list_uuid?: string | null;
        campaign_uuid?: string | null;
        sequence_enrollment_uuid?: string | null;
    }): Promise<string | null> {
        if (message.list_uuid) {
            return message.list_uuid;
        }

        if (message.campaign_uuid) {
            const campaign = await this.prisma.marketingCampaign.findUnique({
                where: { uuid: message.campaign_uuid },
                select: { filters_snapshot: true },
            });
            const filters = campaign?.filters_snapshot as
                | { contact_list_uuid?: string }
                | null
                | undefined;
            if (filters?.contact_list_uuid) {
                return filters.contact_list_uuid;
            }
        }

        if (message.sequence_enrollment_uuid) {
            const enrollment = await this.prisma.sequenceEnrollment.findUnique({
                where: { uuid: message.sequence_enrollment_uuid },
                select: { list_uuid: true },
            });
            if (enrollment?.list_uuid) {
                return enrollment.list_uuid;
            }
        }

        return null;
    }

    /**
     * Promotes a list-scoped status (`ContactListMember.status`) from unset/NEW to
     * CONTACTED on first send, mirroring ContactsService.buildPromoteToContactedIfNewOps
     * but scoped to the list a send was attributed to. A missing membership row is a
     * safe no-op (updateMany matches zero rows).
     */
    buildPromoteListStatusToContactedIfNewOps(
        list_uuid: string,
        contact_uuid: string,
        currentListStatus: LeadStatus | null,
    ): Prisma.PrismaPromise<unknown>[] {
        if (currentListStatus !== null && currentListStatus !== LeadStatus.NEW) {
            return [];
        }

        return [
            this.prisma.contactListMember.updateMany({
                where: { list_uuid, contact_uuid, status: currentListStatus },
                data: { status: LeadStatus.CONTACTED },
            }),
        ];
    }

    /**
     * Promotes a list-scoped status to ENGAGED on reply, mirroring
     * ContactsService.buildPromoteToEngagedOnReplyOps - only fires if the list
     * status hasn't already moved past CONTACTED, so a reply never downgrades it.
     */
    buildPromoteListStatusToEngagedOnReplyOps(
        list_uuid: string,
        contact_uuid: string,
        currentListStatus: LeadStatus | null,
    ): Prisma.PrismaPromise<unknown>[] {
        if (
            currentListStatus !== null &&
            currentListStatus !== LeadStatus.NEW &&
            currentListStatus !== LeadStatus.CONTACTED
        ) {
            return [];
        }

        return [
            this.prisma.contactListMember.updateMany({
                where: { list_uuid, contact_uuid, status: currentListStatus },
                data: { status: LeadStatus.ENGAGED },
            }),
        ];
    }

    async getMemberContactUuids(listUuid: string): Promise<string[]> {
        const rows = await this.prisma.contactListMember.findMany({
            where: { list_uuid: listUuid },
            select: { contact_uuid: true },
        });
        return rows.map((r) => r.contact_uuid);
    }

    private async ensureListOwned(organisation_uuid: string, uuid: string) {
        const list = await this.prisma.contactList.findFirst({
            where: { uuid, organisation_uuid },
            select: { uuid: true },
        });
        if (!list) throw new NotFoundException('Contact list not found');
        return list;
    }

    private async assertValidParent(
        organisation_uuid: string,
        parent_list_uuid: string,
        listUuid?: string,
    ) {
        if (listUuid && parent_list_uuid === listUuid) {
            throw new BadRequestException('A list cannot be its own parent');
        }

        const parent = await this.prisma.contactList.findFirst({
            where: { uuid: parent_list_uuid, organisation_uuid },
            select: { uuid: true, parent_list_uuid: true },
        });

        if (!parent) {
            throw new BadRequestException('Parent list not found');
        }

        if (!listUuid) return;

        let cursor: string | null = parent.parent_list_uuid;
        while (cursor) {
            if (cursor === listUuid) {
                throw new BadRequestException('Cannot set a descendant as parent');
            }
            const ancestor = await this.prisma.contactList.findFirst({
                where: { uuid: cursor, organisation_uuid },
                select: { parent_list_uuid: true },
            });
            cursor = ancestor?.parent_list_uuid ?? null;
        }
    }
}
