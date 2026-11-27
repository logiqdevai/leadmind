import { CallDirection, CallOutcome } from "@/features/contacts/interfaces/contact.interface";
import { CALL_NOTE_STATUS_OPTIONS } from "@/features/contacts/constants/call-note-status.constants";
import { NO_NOTE_STATUS, type CallLogRow } from "@/features/calls/interfaces/call.interface";
import type { SendHistoryFilterOption } from "../../send-history/components/send-history-filters-form";

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
    CONNECTED: "Connected",
    NO_ANSWER: "No answer",
    VOICEMAIL: "Voicemail",
    BUSY: "Busy",
};

export const CALL_OUTCOME_COLORS: Record<CallOutcome, "success" | "default" | "warning" | "danger"> = {
    CONNECTED: "success",
    NO_ANSWER: "default",
    VOICEMAIL: "warning",
    BUSY: "danger",
};

export const CALL_DIRECTION_LABELS: Record<CallDirection, string> = {
    OUTBOUND: "Outbound",
    INBOUND: "Inbound",
};

export const OUTCOME_OPTIONS: SendHistoryFilterOption[] = [
    { id: "", label: "All outcomes" },
    ...(Object.keys(CALL_OUTCOME_LABELS) as CallOutcome[]).map((id) => ({ id, label: CALL_OUTCOME_LABELS[id] })),
];

export const DIRECTION_OPTIONS: SendHistoryFilterOption[] = [
    { id: "", label: "All directions" },
    { id: CallDirection.OUTBOUND, label: "Outbound" },
    { id: CallDirection.INBOUND, label: "Inbound" },
];

export const NOTE_STATUS_OPTIONS: SendHistoryFilterOption[] = [
    { id: "", label: "All statuses" },
    { id: NO_NOTE_STATUS, label: "No status" },
    ...CALL_NOTE_STATUS_OPTIONS,
];

export const REACHED_OWNER_OPTIONS: SendHistoryFilterOption[] = [
    { id: "", label: "Owner: any" },
    { id: "true", label: "Reached owner" },
    { id: "false", label: "Didn't reach owner" },
];

const isOutcome = (value: unknown): value is CallOutcome => typeof value === "string" && value in CALL_OUTCOME_LABELS;
const isDirection = (value: unknown): value is CallDirection =>
    typeof value === "string" && value in CALL_DIRECTION_LABELS;

/** Typed view over a call's metadata JSON. */
export function getCallDetails(call: CallLogRow) {
    const meta = (call.metadata ?? {}) as Record<string, unknown>;
    return {
        outcome: isOutcome(meta.outcome) ? meta.outcome : null,
        direction: isDirection(meta.direction) ? meta.direction : null,
        reachedOwner: meta.reached_owner === true,
        durationMinutes: typeof meta.duration_minutes === "number" ? meta.duration_minutes : null,
        /** When the call happened; falls back to when it was logged. */
        occurredAt: typeof meta.occurred_at === "string" ? meta.occurred_at : call.created_at,
    };
}

export function getCallUserLabel(call: CallLogRow): string {
    if (!call.created_by) return "—";
    return call.created_by.full_name?.trim() || call.created_by.email;
}

export function formatCallDate(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}
