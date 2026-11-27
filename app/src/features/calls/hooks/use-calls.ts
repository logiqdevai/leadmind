import { useQuery } from "@tanstack/react-query";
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
