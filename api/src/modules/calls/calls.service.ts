import { Injectable } from '@nestjs/common';
import { CallNoteStatus, InteractionType, Prisma } from '@/generated/prisma';
import { PrismaService } from '@/core/databases/prisma/prisma.service';
import { CallOutcome } from '@/modules/contacts/dto/log-call.dto';
import { ListCallsDto, NO_NOTE_STATUS } from './dto/list-calls.dto';

type CallFilters = Omit<ListCallsDto, 'page' | 'limit' | 'sort_dir'>;

interface UserStats {
    user_uuid: string | null;
    calls: number;
    connected: number;
    reached_owner: number;
    positive: number;
    meetings_booked: number;
    duration_minutes: number;
}

/** Call statuses that count as a good result for the "positive" metric. */
const POSITIVE_STATUSES: CallNoteStatus[] = [CallNoteStatus.INTERESTED, CallNoteStatus.MEETING_BOOKED];

@Injectable()
export class CallsService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Shared by the list and the stats so both always describe the same calls. Outcome, direction
     * and reached-owner live in the interaction's metadata JSON, so those are JSON-path matches.
     */
    private buildWhere(organisation_uuid: string, query: CallFilters): Prisma.InteractionWhereInput {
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

        return {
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
    }

    /** Interaction has no relation to User, so loggers are resolved in one extra query. */
    private async resolveUsers(userUuids: (string | null)[]) {
        const unique = [...new Set(userUuids.filter((u): u is string => !!u))];
        const users = unique.length
            ? await this.prisma.user.findMany({
                  where: { uuid: { in: unique } },
                  select: { uuid: true, full_name: true, email: true },
              })
            : [];
        return new Map(users.map((u) => [u.uuid, u]));
    }

    /** Logged calls across the organisation, newest first. */
    async list(organisation_uuid: string, query: ListCallsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 25;
        const where = this.buildWhere(organisation_uuid, query);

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

        const userByUuid = await this.resolveUsers(rows.map((r) => r.created_by_user_uuid));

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

    /**
     * Totals and breakdowns for the calls matching the same filters as the list. Calls are manual
     * logs (low volume), so they're aggregated in memory from a narrow select rather than raw SQL
     * over the metadata JSON.
     */
    async stats(organisation_uuid: string, query: CallFilters) {
        const rows = await this.prisma.interaction.findMany({
            where: this.buildWhere(organisation_uuid, query),
            select: { metadata: true, call_note_status: true, created_by_user_uuid: true },
        });

        const byOutcome = new Map<string, number>();
        const byStatus = new Map<CallNoteStatus | null, number>();
        const byUser = new Map<string | null, UserStats>();
        let connected = 0;
        let reachedOwner = 0;
        let positive = 0;
        let meetingsBooked = 0;

        for (const row of rows) {
            const meta = (row.metadata ?? {}) as Record<string, unknown>;
            const outcome = typeof meta.outcome === 'string' ? meta.outcome : null;
            const isConnected = outcome === CallOutcome.CONNECTED;
            const isReached = meta.reached_owner === true;
            const isPositive = !!row.call_note_status && POSITIVE_STATUSES.includes(row.call_note_status);
            const isMeeting = row.call_note_status === CallNoteStatus.MEETING_BOOKED;
            const duration =
                typeof meta.duration_minutes === 'number' && meta.duration_minutes > 0 ? meta.duration_minutes : 0;

            if (outcome) byOutcome.set(outcome, (byOutcome.get(outcome) ?? 0) + 1);
            byStatus.set(row.call_note_status, (byStatus.get(row.call_note_status) ?? 0) + 1);
            if (isConnected) connected++;
            if (isReached) reachedOwner++;
            if (isPositive) positive++;
            if (isMeeting) meetingsBooked++;

            const user = byUser.get(row.created_by_user_uuid) ?? {
                user_uuid: row.created_by_user_uuid,
                calls: 0,
                connected: 0,
                reached_owner: 0,
                positive: 0,
                meetings_booked: 0,
                duration_minutes: 0,
            };
            user.calls++;
            if (isConnected) user.connected++;
            if (isReached) user.reached_owner++;
            if (isPositive) user.positive++;
            if (isMeeting) user.meetings_booked++;
            user.duration_minutes += duration;
            byUser.set(row.created_by_user_uuid, user);
        }

        const userByUuid = await this.resolveUsers([...byUser.keys()]);
        const desc = (a: { count: number }, b: { count: number }) => b.count - a.count;

        return {
            total: rows.length,
            connected,
            reached_owner: reachedOwner,
            positive,
            meetings_booked: meetingsBooked,
            by_outcome: [...byOutcome].map(([outcome, count]) => ({ outcome, count })).sort(desc),
            by_note_status: [...byStatus].map(([status, count]) => ({ status, count })).sort(desc),
            by_user: [...byUser.values()]
                .map((u) => ({ ...u, user: u.user_uuid ? (userByUuid.get(u.user_uuid) ?? null) : null }))
                .sort((a, b) => b.calls - a.calls),
        };
    }
}
