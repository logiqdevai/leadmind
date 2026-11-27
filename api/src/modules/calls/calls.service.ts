import { Injectable } from '@nestjs/common';
import { InteractionType, Prisma } from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { ListCallsDto, NO_NOTE_STATUS } from './dto/list-calls.dto';

@Injectable()
export class CallsService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Logged calls across the organisation, newest first. Outcome, direction and reached-owner live
     * in the interaction's metadata JSON, so those filters are JSON-path matches.
     */
    async list(organisation_uuid: string, query: ListCallsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 25;
        const search = query.search?.trim();

        const metadataFilters: Prisma.InteractionWhereInput[] = [];
        if (query.outcome) metadataFilters.push({ metadata: { path: ['outcome'], equals: query.outcome } });
        if (query.direction) metadataFilters.push({ metadata: { path: ['direction'], equals: query.direction } });
        if (query.reached_owner === true) {
            metadataFilters.push({ metadata: { path: ['reached_owner'], equals: true } });
        } else if (query.reached_owner === false) {
            // Calls logged without the flag count as "not reached".
            metadataFilters.push({ NOT: { metadata: { path: ['reached_owner'], equals: true } } });
        }

        const where: Prisma.InteractionWhereInput = {
            organisation_uuid,
            type: InteractionType.CALL,
            ...(query.user_uuid && { created_by_user_uuid: query.user_uuid }),
            ...(query.note_status && {
                call_note_status: query.note_status === NO_NOTE_STATUS ? null : query.note_status,
            }),
            ...((query.date_from || query.date_to) && {
                created_at: {
                    ...(query.date_from && { gte: new Date(query.date_from) }),
                    ...(query.date_to && { lte: new Date(query.date_to) }),
                },
            }),
            ...(search && {
                contact: {
                    OR: [
                        { name: { contains: search, mode: 'insensitive' } },
                        { email: { contains: search, mode: 'insensitive' } },
                        { phone: { contains: search, mode: 'insensitive' } },
                    ],
                },
            }),
            ...(metadataFilters.length && { AND: metadataFilters }),
        };

        const [total, rows] = await Promise.all([
            this.prisma.interaction.count({ where }),
            this.prisma.interaction.findMany({
                where,
                orderBy: { created_at: query.sort_dir === 'asc' ? 'asc' : 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    uuid: true,
                    contact_uuid: true,
                    type: true,
                    content: true,
                    metadata: true,
                    call_note_status: true,
                    outreach_message_uuid: true,
                    created_by_user_uuid: true,
                    created_at: true,
                    updated_at: true,
                    contact: { select: { uuid: true, name: true, email: true, phone: true } },
                },
            }),
        ]);

        // Interaction has no relation to User, so the loggers are resolved in one extra query.
        const userUuids = [...new Set(rows.map((r) => r.created_by_user_uuid).filter((u): u is string => !!u))];
        const users = userUuids.length
            ? await this.prisma.user.findMany({
                  where: { uuid: { in: userUuids } },
                  select: { uuid: true, full_name: true, email: true },
              })
            : [];
        const userByUuid = new Map(users.map((u) => [u.uuid, u]));

        return {
            data: rows.map((row) => ({
                ...row,
                created_by: row.created_by_user_uuid ? (userByUuid.get(row.created_by_user_uuid) ?? null) : null,
            })),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }
}
