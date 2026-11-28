import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, ListBox, Select, Tabs } from "@heroui/react";
import { ScrollableTabs, ScrollableTabsList, tabTriggerClassName } from "@/components/ui/scrollable-tabs";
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

const DEFAULT_PAGE_SIZE = 25;
/** Page size value that loads every matching call in one go. */
const SHOW_ALL = "all";
/** The API caps a page at this many rows; "Show all" asks for that. */
const SHOW_ALL_LIMIT = 10000;
const PAGE_SIZE_OPTIONS = [
    { id: "25", label: "25 per page" },
    { id: "50", label: "50 per page" },
    { id: "100", label: "100 per page" },
    { id: SHOW_ALL, label: "Show all" },
];

const TABS = [
    { id: "calls", label: "Calls" },
    { id: "analytics", label: "Analytics" },
];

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

    const tab = searchParams.get("tab") === "analytics" ? "analytics" : "calls";
    const pageSizeParam = searchParams.get("page_size") ?? String(DEFAULT_PAGE_SIZE);
    const showAll = pageSizeParam === SHOW_ALL;
    const pageSize = showAll ? SHOW_ALL_LIMIT : PAGE_SIZE_OPTIONS.some((o) => o.id === pageSizeParam) ? Number(pageSizeParam) : DEFAULT_PAGE_SIZE;
    const page = showAll ? 1 : Math.max(1, Number(searchParams.get("page") ?? 1));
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
            limit: pageSize,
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
            pageSize,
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

    // Analytics cover every matching call (aggregated server-side), so pagination and sort are left out.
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
            />

            <ScrollableTabs
                selectedKey={tab}
                onSelectionChange={(key) => updateParams({ tab: String(key) === "analytics" ? "analytics" : null })}
            >
                <ScrollableTabsList mobileColumns={2}>
                    {TABS.map((t) => (
                        <Tabs.Tab key={t.id} id={t.id} className={tabTriggerClassName}>
                            {t.label}
                        </Tabs.Tab>
                    ))}
                </ScrollableTabsList>
            </ScrollableTabs>

            <CallsFiltersBar
                filters={filters}
                userOptions={userOptions}
                hasActiveFilters={hasActiveFilters}
                onChange={handleFilterChange}
                onClear={() => {
                    const keep = new URLSearchParams();
                    for (const k of ["tab", "page_size"]) {
                        const v = searchParams.get(k);
                        if (v) keep.set(k, v);
                    }
                    setSearchParams(keep, { replace: true });
                }}
            />

            {tab === "analytics" ? (
                <CallsStats
                    stats={stats}
                    isLoading={statsLoading}
                    filters={filters}
                    onFilter={handleFilterChange}
                />
            ) : isLoading ? (
                <SendHistoryTableSkeleton />
            ) : (
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-[12px] text-muted tabular-nums">
                            {total.toLocaleString()} result{total === 1 ? "" : "s"}
                            {isFetching ? " · Updating…" : ""}
                        </p>
                        <div className="flex items-center gap-1.5">
                            <Select
                                aria-label="Rows per page"
                                value={showAll ? SHOW_ALL : String(pageSize)}
                                onChange={(v) =>
                                    updateParams({
                                        page_size: String(v) === String(DEFAULT_PAGE_SIZE) ? null : String(v),
                                        page: null,
                                    })
                                }
                                className="w-36"
                            >
                                <Select.Trigger>
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover>
                                    <ListBox>
                                        {PAGE_SIZE_OPTIONS.map((o) => (
                                            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
                                                {o.label}
                                                <ListBox.ItemIndicator />
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>
                            {showAll ? null : (
                                <>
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
                                </>
                            )}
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
