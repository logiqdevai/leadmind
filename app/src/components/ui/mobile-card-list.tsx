import type { ReactNode } from "react";
import { Checkbox } from "@heroui/react";
import { Link } from "react-router-dom";
import { flexRender, type Row, type Table } from "@tanstack/react-table";

interface MobileCardListProps<T> {
    table: Table<T>;
    isLoading: boolean;
    /** Column rendered as the card title. */
    primaryColumnId: string;
    /** Column rendered top-right (row actions). */
    actionsColumnId?: string;
    /** Columns left out of the card body. */
    skipColumnIds?: string[];
    /** Link wrapped around the title. Omit when the title cell is already interactive. */
    getHref?: (row: Row<T>) => string;
    getRowLabel?: (row: Row<T>) => string;
    /** Passing this adds a selection checkbox to each card. */
    selectedKeys?: Set<string>;
    onSelectionChange?: (keys: Set<string>) => void;
    emptyState: ReactNode;
}

/** Card-per-row replacement for a table on small screens; reuses the table's column cells. */
export function MobileCardList<T>({
    table,
    isLoading,
    primaryColumnId,
    actionsColumnId = "actions",
    skipColumnIds = [],
    getHref,
    getRowLabel,
    selectedKeys,
    onSelectionChange,
    emptyState,
}: MobileCardListProps<T>) {
    if (isLoading) {
        return (
            <div className="flex flex-col gap-2 p-3 md:hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-24 animate-pulse rounded-xl bg-surface-secondary" />
                ))}
            </div>
        );
    }

    const rows = table.getRowModel().rows;
    if (rows.length === 0) return <div className="md:hidden">{emptyState}</div>;

    const toggle = (id: string, selected: boolean) => {
        if (!selectedKeys || !onSelectionChange) return;
        const next = new Set(selectedKeys);
        if (selected) next.add(id);
        else next.delete(id);
        onSelectionChange(next);
    };

    return (
        <ul className="flex flex-col gap-2 p-3 md:hidden">
            {rows.map((row) => {
                const cells = row.getVisibleCells();
                const primary = cells.find((c) => c.column.id === primaryColumnId);
                const actions = cells.find((c) => c.column.id === actionsColumnId);
                const body = cells.filter(
                    (c) => ![primaryColumnId, actionsColumnId, ...skipColumnIds].includes(c.column.id),
                );
                const title = primary ? flexRender(primary.column.columnDef.cell, primary.getContext()) : null;
                const href = getHref?.(row);

                return (
                    <li key={row.id} className="rounded-xl border border-border/70 bg-surface p-3">
                        <div className="flex items-start gap-3">
                            {selectedKeys && onSelectionChange ? (
                                <Checkbox
                                    aria-label={getRowLabel ? `Select ${getRowLabel(row)}` : "Select row"}
                                    isSelected={selectedKeys.has(row.id)}
                                    onChange={(selected) => toggle(row.id, selected)}
                                    className="mt-0.5"
                                >
                                    <Checkbox.Control>
                                        <Checkbox.Indicator />
                                    </Checkbox.Control>
                                </Checkbox>
                            ) : null}
                            <div className="min-w-0 flex-1 text-sm font-medium text-foreground">
                                {href ? (
                                    <Link to={href} aria-label={getRowLabel?.(row)} className="block min-w-0 hover:text-accent">
                                        {title}
                                    </Link>
                                ) : (
                                    title
                                )}
                            </div>
                            {actions ? (
                                <div className="shrink-0">
                                    {flexRender(actions.column.columnDef.cell, actions.getContext())}
                                </div>
                            ) : null}
                        </div>

                        {body.length > 0 ? (
                            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
                                {body.map((cell) => {
                                    const header = cell.column.columnDef.header;
                                    return (
                                        <div key={cell.id} className="min-w-0">
                                            <dt className="mb-0.5 text-[11px] font-medium text-muted">
                                                {typeof header === "string" ? header : cell.column.id}
                                            </dt>
                                            <dd className="min-w-0 text-sm text-foreground">
                                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                            </dd>
                                        </div>
                                    );
                                })}
                            </dl>
                        ) : null}
                    </li>
                );
            })}
        </ul>
    );
}
