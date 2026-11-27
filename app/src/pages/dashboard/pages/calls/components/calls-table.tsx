import { Button, Chip } from "@heroui/react";
import { ArrowDownLeft, ArrowUpRight, Eye, Pencil, UserCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { CallDirection } from "@/features/contacts/interfaces/contact.interface";
import {
    CALL_NOTE_STATUS_COLORS,
    CALL_NOTE_STATUS_LABELS,
    isCallNoteStatus,
} from "@/features/contacts/constants/call-note-status.constants";
import type { CallLogRow } from "@/features/calls/interfaces/call.interface";
import { Routes } from "@/routes/routes";
import {
    CALL_OUTCOME_COLORS,
    CALL_OUTCOME_LABELS,
    formatCallDate,
    getCallDetails,
    getCallUserLabel,
} from "../utils/calls.utils";

interface CallsTableProps {
    rows: CallLogRow[];
    onOpen: (call: CallLogRow) => void;
    onEdit: (call: CallLogRow) => void;
}

export function CallNoteStatusChip({ call }: { call: CallLogRow }) {
    if (!isCallNoteStatus(call.call_note_status)) return <span className="text-xs text-muted">—</span>;
    return (
        <Chip size="sm" variant="soft" color={CALL_NOTE_STATUS_COLORS[call.call_note_status]}>
            {CALL_NOTE_STATUS_LABELS[call.call_note_status]}
        </Chip>
    );
}

export function CallOutcomeChip({ call }: { call: CallLogRow }) {
    const { outcome } = getCallDetails(call);
    if (!outcome) return <span className="text-xs text-muted">—</span>;
    return (
        <Chip size="sm" variant="soft" color={CALL_OUTCOME_COLORS[outcome]}>
            {CALL_OUTCOME_LABELS[outcome]}
        </Chip>
    );
}

export function CallsTable({ rows, onOpen, onEdit }: CallsTableProps) {
    if (rows.length === 0) {
        return (
            <div className="rounded-xl border border-dashed border-border bg-surface-secondary/30 p-8 text-center text-sm text-muted">
                No calls match your filters.
            </div>
        );
    }

    return (
        <div className="overflow-x-hidden rounded-xl">
            <table className="w-full table-fixed text-sm">
                <thead className="bg-surface-secondary/40 text-muted">
                    <tr>
                        <th className="px-3 py-2 text-left font-medium">Contact</th>
                        <th className="w-32 px-3 py-2 text-left font-medium">Outcome</th>
                        <th className="hidden w-44 px-3 py-2 text-left font-medium md:table-cell">Status</th>
                        <th className="hidden px-3 py-2 text-left font-medium lg:table-cell">Notes</th>
                        <th className="hidden w-36 px-3 py-2 text-left font-medium lg:table-cell">Called by</th>
                        <th className="hidden w-44 px-3 py-2 text-left font-medium md:table-cell">When</th>
                        <th className="w-20 px-3 py-2" aria-label="Actions" />
                    </tr>
                </thead>
                <tbody>
                    {rows.map((call) => {
                        const details = getCallDetails(call);
                        const DirectionIcon = details.direction === CallDirection.INBOUND ? ArrowDownLeft : ArrowUpRight;
                        return (
                            <tr
                                key={call.uuid}
                                className="cursor-pointer border-t border-border hover:bg-surface-secondary/30"
                                onClick={() => onOpen(call)}
                            >
                                <td className="min-w-0 overflow-hidden px-3 py-2 align-top">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                        <DirectionIcon
                                            className="size-3.5 shrink-0 text-muted"
                                            aria-label={details.direction === CallDirection.INBOUND ? "Inbound" : "Outbound"}
                                        />
                                        <Link
                                            to={Routes.dashboard.contacts_detail.replace(":uuid", call.contact.uuid)}
                                            onClick={(e) => e.stopPropagation()}
                                            className="block truncate font-medium text-foreground hover:text-accent"
                                        >
                                            {call.contact.name ?? "Unnamed contact"}
                                        </Link>
                                        {details.reachedOwner ? (
                                            <UserCheck className="size-3.5 shrink-0 text-success" aria-label="Reached owner" />
                                        ) : null}
                                    </div>
                                    <div className="truncate text-xs text-muted">{call.contact.phone ?? call.contact.email ?? "—"}</div>
                                    {/* Fields hidden on narrow screens collapse into the contact cell. */}
                                    <div className="truncate text-xs text-muted md:hidden">
                                        {formatCallDate(details.occurredAt)} · {getCallUserLabel(call)}
                                    </div>
                                </td>
                                <td className="px-3 py-2 align-top">
                                    <CallOutcomeChip call={call} />
                                    {details.durationMinutes ? (
                                        <div className="mt-0.5 text-xs text-muted tabular-nums">{details.durationMinutes} min</div>
                                    ) : null}
                                    <div className="mt-1 md:hidden">
                                        {isCallNoteStatus(call.call_note_status) ? <CallNoteStatusChip call={call} /> : null}
                                    </div>
                                </td>
                                <td className="hidden px-3 py-2 align-top md:table-cell">
                                    <CallNoteStatusChip call={call} />
                                </td>
                                <td className="hidden min-w-0 px-3 py-2 align-top lg:table-cell">
                                    <p className="line-clamp-2 text-xs text-foreground/80" title={call.content ?? undefined}>
                                        {call.content || <span className="text-muted">—</span>}
                                    </p>
                                </td>
                                <td className="hidden truncate px-3 py-2 align-top text-xs text-foreground/90 lg:table-cell">
                                    {getCallUserLabel(call)}
                                </td>
                                <td className="hidden px-3 py-2 align-top text-xs text-foreground/90 tabular-nums md:table-cell">
                                    {formatCallDate(details.occurredAt)}
                                </td>
                                <td className="px-2 py-1.5 align-top" onClick={(e) => e.stopPropagation()}>
                                    <div className="flex justify-end gap-0.5">
                                        <Button
                                            isIconOnly
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Open call"
                                            onPress={() => onOpen(call)}
                                        >
                                            <Eye className="size-3.5" />
                                        </Button>
                                        <Button
                                            isIconOnly
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Edit call"
                                            onPress={() => onEdit(call)}
                                        >
                                            <Pencil className="size-3.5" />
                                        </Button>
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
