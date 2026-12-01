import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth";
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

/**
 * Number of calls the signed-in user has logged today (local day), or undefined while unknown.
 * The day window is fixed each time `isActive` flips on, so a modal left open past midnight
 * picks up the new day on its next open.
 */
export function useMyCallsToday(isActive = true) {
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
    return currentUserUuid ? data?.total : undefined;
}
