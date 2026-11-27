import type { ReactNode } from "react";
import { CalendarCheck, CalendarClock, PhoneCall, PhoneIncoming, PhoneMissed, UserCheck } from "lucide-react";
import { CALL_NOTE_STATUS_LABELS, CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";
import { NO_NOTE_STATUS, type CallStats } from "@/features/calls/interfaces/call.interface";
import { cn } from "@/lib/utils";
import { CALL_OUTCOME_LABELS } from "../utils/calls.utils";
import type { CallsFilters } from "./calls-filters-bar";

interface CallsStatsProps {
    stats: CallStats | undefined;
    isLoading: boolean;
    filters: CallsFilters;
    /** Clicking a breakdown row toggles it as a filter. */
    onFilter: (key: keyof CallsFilters, value: string) => void;
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

function formatMinutes(minutes: number): string {
    if (minutes < 60) return `${Math.round(minutes)}m`;
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return m ? `${h}h ${m}m` : `${h}h`;
}

function StatTile({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-surface p-3">
            <div className="flex items-center gap-1.5 text-[12px] text-muted">
                {icon}
                <span className="truncate">{label}</span>
            </div>
            <div className="text-xl font-semibold tabular-nums text-foreground">{value}</div>
            {sub ? <div className="truncate text-[11px] text-muted tabular-nums">{sub}</div> : null}
        </div>
    );
}

function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
    return (
        <section className={cn("flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-3", className)}>
            <h3 className="text-[12px] font-medium text-muted">{title}</h3>
            {children}
        </section>
    );
}

/** One magnitude bar: label + value in text inks, a single-hue bar scaled to the largest row. */
function BarRow({
    label,
    count,
    max,
    total,
    isActive,
    onClick,
}: {
    label: string;
    count: number;
    max: number;
    total: number;
    isActive: boolean;
    onClick: () => void;
}) {
    const share = pct(count, total);
    return (
        <li>
            <button
                type="button"
                onClick={onClick}
                aria-pressed={isActive}
                title={`${label}: ${count.toLocaleString()} call${count === 1 ? "" : "s"} (${share}%) - click to ${isActive ? "clear" : "filter"}`}
                className={cn(
                    "group flex w-full flex-col gap-1 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-surface-secondary/60",
                    isActive && "bg-accent/10",
                )}
            >
                <span className="flex w-full items-baseline justify-between gap-2 text-[12px]">
                    <span className={cn("truncate text-foreground", isActive && "font-medium")}>{label}</span>
                    <span className="shrink-0 tabular-nums text-muted">
                        <span className="text-foreground">{count.toLocaleString()}</span> · {share}%
                    </span>
                </span>
                <span className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                    <span
                        className="block h-full rounded-full bg-accent"
                        style={{ width: `${max ? Math.max((count / max) * 100, count ? 2 : 0) : 0}%` }}
                    />
                </span>
            </button>
        </li>
    );
}

function StatsSkeleton() {
    return (
        <div className="flex animate-pulse flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-[84px] rounded-xl bg-surface-secondary" />
                ))}
            </div>
            <div className="grid gap-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-48 rounded-xl bg-surface-secondary" />
                ))}
            </div>
        </div>
    );
}

export function CallsStats({ stats, isLoading, filters, onFilter }: CallsStatsProps) {
    if (isLoading || !stats) return <StatsSkeleton />;
    if (stats.total === 0) return null;

    const toggle = (key: keyof CallsFilters, value: string) => onFilter(key, filters[key] === value ? "" : value);
    const outcomeMax = Math.max(...stats.by_outcome.map((r) => r.count), 0);
    const statusMax = Math.max(...stats.by_note_status.map((r) => r.count), 0);
    const userMax = Math.max(...stats.by_user.map((r) => r.calls), 0);
    const statusCount = (status: CallNoteStatus) =>
        stats.by_note_status.find((r) => r.status === status)?.count ?? 0;
    const notAvailable = statusCount(CallNoteStatus.NOT_AVAILABLE);
    const callLater = statusCount(CallNoteStatus.CALL_LATER);

    return (
        <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <StatTile icon={<PhoneCall className="size-3.5" />} label="Calls" value={stats.total.toLocaleString()} />
                <StatTile
                    icon={<PhoneIncoming className="size-3.5" />}
                    label="Connect rate"
                    value={`${pct(stats.connected, stats.total)}%`}
                    sub={`${stats.connected.toLocaleString()} connected`}
                />
                <StatTile
                    icon={<UserCheck className="size-3.5" />}
                    label="Reached owner"
                    value={`${pct(stats.reached_owner, stats.total)}%`}
                    sub={`${stats.reached_owner.toLocaleString()} calls`}
                />
                <StatTile
                    icon={<CalendarCheck className="size-3.5" />}
                    label="Interested / booked"
                    value={stats.positive.toLocaleString()}
                    sub={`${pct(stats.positive, stats.total)}% · ${stats.meetings_booked.toLocaleString()} meetings`}
                />
                <StatTile
                    icon={<PhoneMissed className="size-3.5" />}
                    label="Not available rate"
                    value={`${pct(notAvailable, stats.total)}%`}
                    sub={`${notAvailable.toLocaleString()} calls`}
                />
                <StatTile
                    icon={<CalendarClock className="size-3.5" />}
                    label="Call later rate"
                    value={`${pct(callLater, stats.total)}%`}
                    sub={`${callLater.toLocaleString()} calls`}
                />
            </div>

            <div className="grid gap-2 lg:grid-cols-3">
                <Card title="Outcomes">
                    <ul className="flex flex-col gap-0.5">
                        {stats.by_outcome.map((row) => (
                            <BarRow
                                key={row.outcome}
                                label={CALL_OUTCOME_LABELS[row.outcome] ?? row.outcome}
                                count={row.count}
                                max={outcomeMax}
                                total={stats.total}
                                isActive={filters.outcome === row.outcome}
                                onClick={() => toggle("outcome", row.outcome)}
                            />
                        ))}
                    </ul>
                </Card>

                <Card title="Call status">
                    <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                        {stats.by_note_status.map((row) => {
                            const id = row.status ?? NO_NOTE_STATUS;
                            return (
                                <BarRow
                                    key={id}
                                    label={row.status ? CALL_NOTE_STATUS_LABELS[row.status] : "No status"}
                                    count={row.count}
                                    max={statusMax}
                                    total={stats.total}
                                    isActive={filters.noteStatus === id}
                                    onClick={() => toggle("noteStatus", id)}
                                />
                            );
                        })}
                    </ul>
                </Card>

                <Card title="By user">
                    <div className="max-h-64 overflow-y-auto">
                        <table className="w-full table-fixed text-[12px]">
                            <thead className="text-muted">
                                <tr>
                                    <th className="pb-1 text-left font-medium">User</th>
                                    <th className="w-12 pb-1 text-right font-medium">Calls</th>
                                    <th className="w-14 pb-1 text-right font-medium" title="Connect rate">Conn.</th>
                                    <th className="w-12 pb-1 text-right font-medium" title="Meetings booked">Mtgs</th>
                                    <th className="w-14 pb-1 text-right font-medium" title="Talk time">Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {stats.by_user.map((row) => {
                                    const name = row.user ? row.user.full_name?.trim() || row.user.email : "Unknown user";
                                    const isActive = !!row.user_uuid && filters.userUuid === row.user_uuid;
                                    return (
                                        <tr
                                            key={row.user_uuid ?? "unknown"}
                                            onClick={row.user_uuid ? () => toggle("userUuid", row.user_uuid!) : undefined}
                                            title={row.user_uuid ? `Click to ${isActive ? "clear" : "filter by"} ${name}` : undefined}
                                            className={cn(
                                                "border-t border-border",
                                                row.user_uuid && "cursor-pointer hover:bg-surface-secondary/60",
                                                isActive && "bg-accent/10",
                                            )}
                                        >
                                            <td className="py-1.5 pr-2">
                                                <div className={cn("truncate text-foreground", isActive && "font-medium")}>{name}</div>
                                                <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-surface-secondary">
                                                    <span
                                                        className="block h-full rounded-full bg-accent"
                                                        style={{ width: `${userMax ? (row.calls / userMax) * 100 : 0}%` }}
                                                    />
                                                </span>
                                            </td>
                                            <td className="py-1.5 text-right tabular-nums text-foreground">{row.calls.toLocaleString()}</td>
                                            <td className="py-1.5 text-right tabular-nums text-foreground/90">{pct(row.connected, row.calls)}%</td>
                                            <td className="py-1.5 text-right tabular-nums text-foreground/90">{row.meetings_booked}</td>
                                            <td className="py-1.5 text-right tabular-nums text-foreground/90">{formatMinutes(row.duration_minutes)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </div>
    );
}
