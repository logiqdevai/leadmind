import type { Weekday } from "@/features/contacts/constants/opening-hours.constants";
import type { CallOutcome, ContactScoreRule, LeadStatus } from "@/features/contacts/interfaces/contact.interface";
import type { CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";
import type { ContactProfileField } from "@/features/contacts/constants/contact-profile-fields.constants";
import type { SourceType } from "@/features/leads/interfaces/lead.interface";

export interface ContactFilters {
    search?: string;
    filter_uuid?: string;
    contact_list_uuid?: string;
    source_type?: SourceType;
    company_type?: string;
    status?: LeadStatus;
    tags?: string[];
    score_rules?: ContactScoreRule[];
    profile_field?: ContactProfileField;
    has_profile_field?: boolean;
    last_interaction_after?: string;
    last_interaction_before?: string;
    never_contacted?: boolean;
    include_unsubscribed?: boolean;
    has_email?: boolean;
    has_phone?: boolean;
    open_day?: Weekday;
    open_from?: string;
    open_to?: string;
    /** Call activity: outcome, quick note and reached-owner must match on the same logged call. */
    has_calls?: boolean;
    call_outcome?: CallOutcome;
    call_note_status?: CallNoteStatus;
    /** true: a call got past the gatekeeper; false: called, but never reached the owner. */
    call_reached_owner?: boolean;
}

export interface ContactFiltersFormSections {
    engagement?: boolean;
    outreach?: boolean;
}
