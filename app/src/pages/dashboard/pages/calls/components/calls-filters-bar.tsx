import { Button, Input, TextField } from "@heroui/react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, X } from "lucide-react";
import { MobileListFilters } from "@/components/ui/mobile-list-filters";
import { AppDatePicker } from "@/components/ui/date-picker";
import {
    FilterSelect,
    type SendHistoryFilterOption,
} from "../../send-history/components/send-history-filters-form";
import {
    DIRECTION_OPTIONS,
    NOTE_STATUS_OPTIONS,
    OUTCOME_OPTIONS,
    REACHED_OWNER_OPTIONS,
} from "../utils/calls.utils";

export interface CallsFilters {
    search: string;
    userUuid: string;
    outcome: string;
    direction: string;
    noteStatus: string;
    reachedOwner: string;
    dateFrom: string;
    dateTo: string;
    sortDir: "asc" | "desc";
}

interface CallsFiltersBarProps {
    filters: CallsFilters;
    userOptions: SendHistoryFilterOption[];
    hasActiveFilters: boolean;
    onChange: (key: keyof CallsFilters, value: string) => void;
    onClear: () => void;
}

export function CallsFiltersBar({ filters, userOptions, hasActiveFilters, onChange, onClear }: CallsFiltersBarProps) {
    const SortIcon = filters.sortDir === "asc" ? ArrowUpNarrowWide : ArrowDownWideNarrow;
    const dateClassName = "w-full lg:w-[10.5rem] [&_[data-slot=input]]:h-8 [&_[data-slot=input]]:text-[12px]";
    const selectClassName = "w-full lg:w-[10rem]";

    return (
        <MobileListFilters
            search={
                <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                        <TextField name="search" className="w-full">
                            <Input
                                className="h-8 pl-8 text-[13px]"
                                placeholder="Search contact name, email, or phone…"
                                value={filters.search}
                                onChange={(e) => onChange("search", e.target.value)}
                                aria-label="Search calls by contact name, email, or phone"
                            />
                        </TextField>
                    </div>
                    <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 shrink-0 px-2.5 text-[12px]"
                        onPress={() => onChange("sortDir", filters.sortDir === "asc" ? "desc" : "asc")}
                        aria-label={filters.sortDir === "asc" ? "Oldest first" : "Newest first"}
                    >
                        <SortIcon className="size-3.5" />
                        <span className="hidden sm:inline">{filters.sortDir === "asc" ? "Oldest" : "Newest"}</span>
                    </Button>
                </div>
            }
            extras={
                <>
                    <FilterSelect
                        label="Called by"
                        searchable
                        value={filters.userUuid}
                        options={userOptions}
                        onChange={(v) => onChange("userUuid", v)}
                        className="w-full lg:w-[11rem]"
                    />
                    <FilterSelect
                        label="Outcome"
                        value={filters.outcome}
                        options={OUTCOME_OPTIONS}
                        onChange={(v) => onChange("outcome", v)}
                        className={selectClassName}
                    />
                    <FilterSelect
                        label="Call status"
                        searchable
                        value={filters.noteStatus}
                        options={NOTE_STATUS_OPTIONS}
                        onChange={(v) => onChange("noteStatus", v)}
                        className="w-full lg:w-[12rem]"
                    />
                    <FilterSelect
                        label="Direction"
                        value={filters.direction}
                        options={DIRECTION_OPTIONS}
                        onChange={(v) => onChange("direction", v)}
                        className={selectClassName}
                    />
                    <FilterSelect
                        label="Reached owner"
                        value={filters.reachedOwner}
                        options={REACHED_OWNER_OPTIONS}
                        onChange={(v) => onChange("reachedOwner", v)}
                        className={selectClassName}
                    />
                    <AppDatePicker
                        name="date_from"
                        className={dateClassName}
                        aria-label="Logged from"
                        value={filters.dateFrom}
                        maxValue={filters.dateTo || undefined}
                        onChange={(v) => onChange("dateFrom", v)}
                    />
                    <AppDatePicker
                        name="date_to"
                        className={dateClassName}
                        aria-label="Logged to"
                        value={filters.dateTo}
                        minValue={filters.dateFrom || undefined}
                        onChange={(v) => onChange("dateTo", v)}
                    />
                    {hasActiveFilters ? (
                        <Button size="sm" variant="tertiary" className="h-8 px-2.5 text-[12px]" onPress={onClear}>
                            <X className="size-3.5" />
                            Reset
                        </Button>
                    ) : null}
                </>
            }
        />
    );
}
