import { InteractionType, Prisma } from '@/generated/prisma';
import type { CallActivityFilterDto } from '../dto/call-activity-filter.dto';

export type CallActivityFilters = Pick<
    CallActivityFilterDto,
    'has_calls' | 'call_outcome' | 'call_note_status' | 'call_reached_owner'
>;

/** Copies just the call-activity fields, for callers that build the filter params field by field. */
export function pickCallActivityFilters(filters: CallActivityFilters): CallActivityFilters {
    return {
        has_calls: filters.has_calls,
        call_outcome: filters.call_outcome,
        call_note_status: filters.call_note_status,
        call_reached_owner: filters.call_reached_owner,
    };
}

const REACHED_OWNER: Prisma.InteractionWhereInput = { metadata: { path: ['reached_owner'], equals: true } };

/**
 * Contact clauses for the call-activity filters, or [] when none are set.
 *
 * - Outcome, quick note and reached-owner=true must all match on the *same* call.
 * - reached-owner=false means "called, but never got past the gatekeeper": a matching call exists
 *   and none of the contact's calls reached the owner.
 * - has_calls=false means no logged calls at all.
 */
export function buildCallActivityWhere(filters: CallActivityFilters): Prisma.ContactWhereInput[] {
    const clauses: Prisma.ContactWhereInput[] = [];

    if (filters.has_calls === false) {
        clauses.push({ interactions: { none: { type: InteractionType.CALL } } });
    }

    const callAnd: Prisma.InteractionWhereInput[] = [];
    if (filters.call_outcome) callAnd.push({ metadata: { path: ['outcome'], equals: filters.call_outcome } });
    if (filters.call_note_status) callAnd.push({ call_note_status: filters.call_note_status });
    if (filters.call_reached_owner === true) callAnd.push(REACHED_OWNER);

    if (callAnd.length > 0 || filters.has_calls === true || filters.call_reached_owner === false) {
        clauses.push({
            interactions: { some: { type: InteractionType.CALL, ...(callAnd.length && { AND: callAnd }) } },
        });
    }
    if (filters.call_reached_owner === false) {
        clauses.push({ interactions: { none: { type: InteractionType.CALL, ...REACHED_OWNER } } });
    }

    return clauses;
}
