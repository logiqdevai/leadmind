import { useQuery } from "@tanstack/react-query";
import { listCalls } from "../services/calls.service";
import type { ListCallsQuery } from "../interfaces/call.interface";

export const callsQueryKeys = {
    all: ["calls"] as const,
    list: (query: ListCallsQuery) => ["calls", "list", query] as const,
};

export function useCalls(query: ListCallsQuery) {
    return useQuery({
        queryKey: callsQueryKeys.list(query),
        queryFn: () => listCalls(query),
        placeholderData: (prev) => prev,
    });
}
