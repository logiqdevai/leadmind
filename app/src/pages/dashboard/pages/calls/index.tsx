import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@heroui/react";
import { BarChart3 } from "lucide-react";
import { useDashboardNavbarTitle } from "@/components/providers/dashboard-navbar-provider";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useOrganisationPermission } from "@/hooks/use-organisation-permission";
import { useCallStats, useCalls } from "@/features/calls/hooks/use-calls";
import type { CallLogRow, ListCallsQuery } from "@/features/calls/interfaces/call.interface";
import type { Interaction } from "@/features/contacts/interfaces/contact.interface";
import { useDeleteInteraction } from "@/features/contacts/hooks/use-contacts";
import { ContactsToolbar } from "@/pages/dashboard/pages/contacts/components/contacts-toolbar";
import { LogCallModal } from "@/pages/dashboard/pages/contacts/pages/detail/components/log-call-modal";
import { SendHistoryTableSkeleton } from "../send-history/components/send-history-table-skeleton";
import { useSendHistoryFilterOptions } from "../send-history/utils/send-history-filter-options";
import { dateToEndIso, dateToStartIso } from "../send-history/utils/send-history.utils";
import { CallsFiltersBar, type CallsFilters } from "./components/calls-filters-bar";
import { CallsTable } from "./components/calls-table";
import { CallDetailModal } from "./components/call-detail-modal";
import { CallsStats } from "./components/calls-stats";

const PAGE_SIZE = 25;

const STATS_STORAGE_KEY = "calls.show-stats";

function readShowStats(): boolean {
    try {
        return window.localStorage.getItem(STATS_STORAGE_KEY) !== "false";
    } catch {
        return true;
    }
}

/** URL search param backing each filter, so filtered views can be shared and survive reloads. */
const PARAM: Record<keyof CallsFilters, string> = {
    search: "search",
    userUuid: "user_uuid",
    outcome: "outcome",
    direction: "direction",
    noteStatus: "note_status",
    reachedOwner: "reached_owner",
    dateFrom: "date_from",
    dateTo: "date_to",
    sortDir: "sort_dir",
};

export default function CallsPage() {
    useDashboardNavbarTitle("Calls");
    const [searchParams, setSearchParams] = useSearchParams();

    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const filters: CallsFilters = {
        search: searchParams.get(PARAM.search) ?? "",
        userUuid: searchParams.get(PARAM.userUuid) ?? "",
        outcome: searchParams.get(PARAM.outcome) ?? "",
        direction: searchParams.get(PARAM.direction) ?? "",
        noteStatus: searchParams.get(PARAM.noteStatus) ?? "",
        reachedOwner: searchParams.get(PARAM.reachedOwner) ?? "",
        dateFrom: searchParams.get(PARAM.dateFrom) ?? "",
        dateTo: searchParams.get(PARAM.dateTo) ?? "",
        sortDir: searchParams.get(PARAM.sortDir) === "asc" ? "asc" : "desc",
    };
    const debouncedSearch = useDebouncedValue(filters.search, 300);

    const hasActiveFilters = (Object.keys(PARAM) as (keyof CallsFilters)[]).some(
        (key) => key !== "sortDir" && filters[key] !== "",
    );

    const updateParams = (next: Record<string, string | null>) => {
        const params = new URLSearchParams(searchParams);
        for (const [k, v] of Object.entries(next)) {
            if (v == null || v === "") params.delete(k);
            else params.set(k, v);
        }
        setSearchParams(params, { replace: true });
    };

    const handleFilterChange = (key: keyof CallsFilters, value: string) =>
        updateParams({ [PARAM[key]]: key === "sortDir" && value === "desc" ? null : value, page: "1" });

    const query = useMemo<ListCallsQuery>(
        () => ({
            page,
            limit: PAGE_SIZE,
            search: debouncedSearch || undefined,
            user_uuid: filters.userUuid || undefined,
            outcome: (filters.outcome || undefined) as ListCallsQuery["outcome"],
            direction: (filters.direction || undefined) as ListCallsQuery["direction"],
            note_status: (filters.noteStatus || undefined) as ListCallsQuery["note_status"],
            reached_owner: filters.reachedOwner === "" ? undefined : filters.reachedOwner === "true",
            date_from: filters.dateFrom ? dateToStartIso(filters.dateFrom) : undefined,
            date_to: filters.dateTo ? dateToEndIso(filters.dateTo) : undefined,
            sort_dir: filters.sortDir === "asc" ? "asc" : undefined,
        }),
        [
            page,
            debouncedSearch,
            filters.userUuid,
            filters.outcome,
            filters.direction,
            filters.noteStatus,
            filters.reachedOwner,
            filters.dateFrom,
            filters.dateTo,
            filters.sortDir,
        ],
    );

    const { data, isLoading, isFetching } = useCalls(query);

    const [showStats, setShowStats] = useState(readShowStats);
    useEffect(() => {
        try {
            window.localStorage.setItem(STATS_STORAGE_KEY, String(showStats));
        } catch {
            // Storage unavailable (private mode); the toggle just won't be remembered.
        }
    }, [showStats]);
    // Stats cover every matching call, so pagination and sort are left out.
    const statsQuery = useMemo(
        () => ({ ...query, page: undefined, limit: undefined, sort_dir: undefined }),
        [query],
    );
    const { data: stats, isLoading: statsLoading } = useCallStats(statsQuery);
    const rows = data?.data ?? [];
    const total = data?.total ?? 0;
    const totalPages = Math.max(data?.totalPages ?? 1, 1);

    const { userOptions } = useSendHistoryFilterOptions();
    const canDelete = useOrganisationPermission("contact_activity_delete");
    const deleteInteraction = useDeleteInteraction();

    const [openCall, setOpenCall] = useState<CallLogRow | null>(null);
    const [editingCall, setEditingCall] = useState<CallLogRow | null>(null);
    const [deletingCall, setDeletingCall] = useState<CallLogRow | null>(null);

    const startEdit = (call: CallLogRow) => {
        setOpenCall(null);
        setEditingCall(call);
    };

    const startDelete = (call: CallLogRow) => {
        setOpenCall(null);
        setDeletingCall(call);
    };

    const meta = isLoading ? undefined : `${total.toLocaleString()} call${total === 1 ? "" : "s"}${isFetching ? " · Updating…" : ""}`;

    return (
        <div className="flex h-full min-h-0 flex-col gap-2">
            <ContactsToolbar
                title="Calls"
                meta={meta}
                actions={
                    <Button
                        size="sm"
                        variant={showStats ? "secondary" : "tertiary"}
                        className="h-8 px-2.5 text-[12px]"
                        aria-pressed={showStats}
                        onPress={() => setShowStats((v) => !v)}
                    >
                        <BarChart3 className="size-3.5" />
                        <span className="hidden sm:inline">{showStats ? "Hide stats" : "Show stats"}</span>
                    </Button>
                }
            />

            <CallsFiltersBar
                filters={filters}
                userOptions={userOptions}
                hasActiveFilters={hasActiveFilters}
                onChange={handleFilterChange}
                onClear={() => setSearchParams(new URLSearchParams(), { replace: true })}
            />

            {showStats ? (
                <CallsStats
                    stats={stats}
                    isLoading={statsLoading}
                    filters={filters}
                    onFilter={handleFilterChange}
                />
            ) : null}

            {isLoading ? (
                <SendHistoryTableSkeleton />
            ) : (
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-[12px] text-muted tabular-nums">
                            {total.toLocaleString()} result{total === 1 ? "" : "s"}
                            {isFetching ? " · Updating…" : ""}
                        </p>
                        <div className="flex items-center gap-1.5">
                            <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2.5 text-[12px]"
                                isDisabled={page <= 1}
                                onPress={() => updateParams({ page: String(page - 1) })}
                            >
                                Previous
                            </Button>
                            <span className="min-w-[5.5rem] text-center text-[12px] text-muted tabular-nums">
                                {page} / {totalPages}
                            </span>
                            <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2.5 text-[12px]"
                                isDisabled={page >= totalPages}
                                onPress={() => updateParams({ page: String(page + 1) })}
                            >
                                Next
                            </Button>
                        </div>
                    </div>

                    <CallsTable rows={rows} onOpen={setOpenCall} onEdit={startEdit} />
                </div>
            )}

            <CallDetailModal
                call={openCall}
                canDelete={canDelete}
                onOpenChange={(open) => !open && setOpenCall(null)}
                onEdit={startEdit}
                onDelete={startDelete}
            />

            {editingCall ? (
                <LogCallModal
                    contactUuid={editingCall.contact_uuid}
                    // The modal only reads the call's own fields (metadata, notes, status, dates).
                    interaction={editingCall as unknown as Interaction}
                    isOpen
                    onOpenChange={(open) => !open && setEditingCall(null)}
                />
            ) : null}

            <ConfirmDialog
                isOpen={!!deletingCall}
                onOpenChange={(open) => !open && setDeletingCall(null)}
                title="Delete this call?"
                description={
                    deletingCall
                        ? `The call with ${deletingCall.contact.name ?? "this contact"} will be removed from their activity and from call goals.`
                        : undefined
                }
                confirmLabel="Delete call"
                variant="danger"
                isPending={deleteInteraction.isPending}
                onConfirm={async () => {
                    if (!deletingCall) return;
                    await deleteInteraction.mutateAsync({
                        uuid: deletingCall.contact_uuid,
                        interactionUuid: deletingCall.uuid,
                    });
                    setDeletingCall(null);
                }}
            />
        </div>
    );
}
