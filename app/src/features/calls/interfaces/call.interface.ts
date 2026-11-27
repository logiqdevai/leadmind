import type { CallDirection, CallOutcome, Interaction } from "@/features/contacts/interfaces/contact.interface";
import type { CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";

/** Note-status filter value for calls logged without a Quick note. */
export const NO_NOTE_STATUS = "NONE";

export interface CallLogRow extends Omit<Interaction, "user_uuid" | "status_change" | "outreach_message"> {
    created_by_user_uuid: string | null;
    contact: { uuid: string; name: string | null; email: string | null; phone: string | null };
    created_by: { uuid: string; full_name: string | null; email: string } | null;
}

export interface CallsListResponse {
    data: CallLogRow[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface ListCallsQuery {
    page?: number;
    limit?: number;
    search?: string;
    user_uuid?: string;
    outcome?: CallOutcome;
    direction?: CallDirection;
    note_status?: CallNoteStatus | typeof NO_NOTE_STATUS;
    reached_owner?: boolean;
    date_from?: string;
    date_to?: string;
    sort_dir?: "asc" | "desc";
}

export interface CallUserStats {
    user_uuid: string | null;
    user: { uuid: string; full_name: string | null; email: string } | null;
    calls: number;
    connected: number;
    reached_owner: number;
    positive: number;
    meetings_booked: number;
    duration_minutes: number;
}

export interface CallStats {
    total: number;
    connected: number;
    reached_owner: number;
    /** Calls marked Interested or Meeting booked. */
    positive: number;
    meetings_booked: number;
    by_outcome: { outcome: CallOutcome; count: number }[];
    by_note_status: { status: CallNoteStatus | null; count: number }[];
    by_user: CallUserStats[];
}
