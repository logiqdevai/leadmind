import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth";
import type { CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";
import { getCallStats, listCalls } from "../services/calls.service";
import type { ListCallsQuery } from "../interfaces/call.interface";

export const callsQueryKeys = {
    all: ["calls"] as const,
    list: (query: ListCallsQuery) => ["calls", "list", query] as const,
    stats: (query: ListCallsQuery) => ["calls", "stats", query] as const,
};

export function useCalls(query: ListCallsQuery) {
    return useQuery({
        queryKey: callsQueryKeys.list(query),
        queryFn: () => listCalls(query),
        placeholderData: (prev) => prev,
    });
}

/** Stats for the same filters as the list; pagination and sort don't apply. */
export function useCallStats(query: Omit<ListCallsQuery, "page" | "limit" | "sort_dir">) {
    return useQuery({
        queryKey: callsQueryKeys.stats(query),
        queryFn: () => getCallStats(query),
        placeholderData: (prev) => prev,
    });
}

export interface MyCallsToday {
    /** Calls with the Connected outcome; the headline number. */
    connected: number;
    /** Calls where the caller reached the owner. */
    reachedOwner: number;
    /** Quick-note status counts for today's calls, empty ones left out. */
    breakdown: { status: CallNoteStatus; count: number }[];
}

/**
 * The signed-in user's calls for today (local day), or undefined while unknown. The day window
 * is fixed each time `isActive` flips on, so a modal left open past midnight picks up the new
 * day on its next open.
 */
export function useMyCallsToday(isActive = true): MyCallsToday | undefined {
    const currentUserUuid = useAuthStore((s) => s.user_uuid);
    const todayRange = useMemo(() => {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setHours(23, 59, 59, 999);
        return { date_from: start.toISOString(), date_to: end.toISOString() };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isActive]);
    const { data } = useCallStats({ user_uuid: currentUserUuid ?? undefined, ...todayRange });
    if (!currentUserUuid || !data) return undefined;
    return {
        connected: data.connected,
        reachedOwner: data.reached_owner,
        breakdown: data.by_note_status
            .filter((row): row is { status: CallNoteStatus; count: number } => row.status !== null && row.count > 0)
            .sort((a, b) => b.count - a.count),
    };
}
