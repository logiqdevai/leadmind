import type { CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";
import type { OpeningHours, Weekday } from "@/features/contacts/constants/opening-hours.constants";
import type { ContactProfileField } from "../constants/contact-profile-fields.constants";
import type { ContactInfoType } from "../constants/contact-info-types.constants";
import type { Lead, SourceType } from "@/features/leads/interfaces/lead.interface";
import type { EnrichmentSource } from "@/features/lead-enrichment/constants/enrichment-sources";
import type { EmailProviderAllocation } from "@/features/integrations/interfaces/integrations.interface";
import type { SequenceEnrollmentStatus } from "@/features/sequences/interfaces/sequence.interface";

export const LeadStatus = {
    NEW: "NEW",
    CONTACTED: "CONTACTED",
    ENGAGED: "ENGAGED",
    QUALIFIED: "QUALIFIED",
    NURTURING: "NURTURING",
    OFFER_MADE: "OFFER_MADE",
    CONVERTED: "CONVERTED",
    LOST: "LOST",
    ARCHIVED: "ARCHIVED",
} as const;

export type LeadStatus = (typeof LeadStatus)[keyof typeof LeadStatus];

export const EmailValidationStatus = {
    UNKNOWN: "UNKNOWN",
    VALID: "VALID",
    INVALID: "INVALID",
} as const;

export type EmailValidationStatus = (typeof EmailValidationStatus)[keyof typeof EmailValidationStatus];

export const Channel = {
    EMAIL: "EMAIL",
    SMS: "SMS",
    PHONE_CALL: "PHONE_CALL",
    LINKEDIN: "LINKEDIN",
} as const;

export type Channel = (typeof Channel)[keyof typeof Channel];

export const MsgStatus = {
    PENDING: "PENDING",
    QUEUED: "QUEUED",
    SENT: "SENT",
    FAILED: "FAILED",
    DELIVERED: "DELIVERED",
    OPENED: "OPENED",
    CLICKED: "CLICKED",
    REPLIED: "REPLIED",
    BOUNCED: "BOUNCED",
    UNSUBSCRIBED: "UNSUBSCRIBED",
    SKIPPED: "SKIPPED",
} as const;

export type MsgStatus = (typeof MsgStatus)[keyof typeof MsgStatus];

export const InteractionType = {
    NOTE: "NOTE",
    CALL: "CALL",
    EMAIL: "EMAIL",
    SMS: "SMS",
    MEETING: "MEETING",
    STATUS_CHANGE: "STATUS_CHANGE",
    CAMPAIGN_EMAIL_SENT: "CAMPAIGN_EMAIL_SENT",
    CAMPAIGN_SMS_SENT: "CAMPAIGN_SMS_SENT",
    EMAIL_DELIVERED: "EMAIL_DELIVERED",
    SMS_DELIVERED: "SMS_DELIVERED",
    EMAIL_OPENED: "EMAIL_OPENED",
    LINK_CLICKED: "LINK_CLICKED",
    WEBSITE_VISIT: "WEBSITE_VISIT",
    BOOKING_VISIT: "BOOKING_VISIT",
    REPLY_RECEIVED: "REPLY_RECEIVED",
    EMAIL_BOUNCED: "EMAIL_BOUNCED",
    EMAIL_FAILED: "EMAIL_FAILED",
    SMS_FAILED: "SMS_FAILED",
    UNSUBSCRIBED: "UNSUBSCRIBED",
    BOOKING_SCHEDULED: "BOOKING_SCHEDULED",
    BOOKING_CANCELLED: "BOOKING_CANCELLED",
    BOOKING_LINK_SENT: "BOOKING_LINK_SENT",
    BOOKING_REMINDER_SENT: "BOOKING_REMINDER_SENT",
} as const;

export type InteractionType = (typeof InteractionType)[keyof typeof InteractionType];

export const CallOutcome = {
    CONNECTED: "CONNECTED",
    NO_ANSWER: "NO_ANSWER",
    VOICEMAIL: "VOICEMAIL",
    BUSY: "BUSY",
} as const;

export type CallOutcome = (typeof CallOutcome)[keyof typeof CallOutcome];

export const CallDirection = {
    OUTBOUND: "OUTBOUND",
    INBOUND: "INBOUND",
} as const;

export type CallDirection = (typeof CallDirection)[keyof typeof CallDirection];

export interface CallMetadata {
    outcome: CallOutcome;
    direction: CallDirection;
    /** Got past the gatekeeper and spoke with the owner. */
    reached_owner?: boolean;
    duration_minutes?: number;
    occurred_at?: string;
}

export const MeetingOutcome = {
    SCHEDULED: "SCHEDULED",
    COMPLETED: "COMPLETED",
    NO_SHOW: "NO_SHOW",
    CANCELLED: "CANCELLED",
    RESCHEDULED: "RESCHEDULED",
    FOLLOW_UP_NEEDED: "FOLLOW_UP_NEEDED",
    PROPOSAL_SENT: "PROPOSAL_SENT",
    NOT_INTERESTED: "NOT_INTERESTED",
    CLOSED_WON: "CLOSED_WON",
    CLOSED_LOST: "CLOSED_LOST",
} as const;

export type MeetingOutcome = (typeof MeetingOutcome)[keyof typeof MeetingOutcome];

export interface MeetingMetadata {
    outcome?: MeetingOutcome;
    occurred_at: string;
    duration_minutes?: number;
    location?: string;
}

export interface LogCallPayload {
    outcome: CallOutcome;
    direction: CallDirection;
    /** The Quick note choice, stored so calls can be counted by outcome. */
    note_status?: CallNoteStatus;
    /** Got past the gatekeeper and spoke with the owner. */
    reached_owner?: boolean;
    duration_minutes?: number;
    occurred_at?: string;
    content?: string;
}

/** Edit of a manually logged call, meeting, email or SMS; send only what applies to its type. */
export interface UpdateInteractionPayload {
    outcome?: CallOutcome | MeetingOutcome;
    direction?: CallDirection;
    /** Calls only. */
    reached_owner?: boolean;
    duration_minutes?: number;
    occurred_at?: string;
    location?: string;
    subject?: string;
    content?: string;
    /** Calls only; null clears the status. */
    note_status?: CallNoteStatus | null;
}

export interface LogMeetingPayload {
    outcome: MeetingOutcome;
    occurred_at: string;
    duration_minutes?: number;
    location?: string;
    content?: string;
}

export interface MessageMetadata {
    direction: CallDirection;
    subject?: string;
    occurred_at?: string;
}

export interface LogEmailPayload {
    direction: CallDirection;
    subject?: string;
    occurred_at?: string;
    content?: string;
}

export interface LogSmsPayload {
    direction: CallDirection;
    occurred_at?: string;
    content?: string;
}

export interface ReplyToContactPayload {
    outreach_message_uuid: string;
    subject?: string;
    content: string;
}

export interface InteractionStatusChange {
    from: LeadStatus;
    to: LeadStatus;
}

export interface OutreachMessage {
    uuid: string;
    user_uuid: string;
    contact_uuid: string;
    campaign_uuid?: string | null;
    thread_uuid?: string | null;
    channel: Channel;
    subject: string | null;
    content: string;
    status: MsgStatus;
    scheduled_at: string | null;
    sent_at: string | null;
    delivered_at?: string | null;
    replied_at?: string | null;
    /** Latest-reply snapshot only — see the message thread endpoint for full reply history. */
    reply_subject?: string | null;
    reply_text?: string | null;
    reply_html?: string | null;
    /** The address the email went out from; null for SMS/calls and sends whose account can no longer be resolved. */
    from_email?: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
    updated_at: string;
}

/** Whose turn it is in a conversation: theirs (we sent last), ours (they replied last), or neither. */
export const ThreadReplyState = {
    NONE: "NONE",
    AWAITING_US: "AWAITING_US",
    AWAITING_THEM: "AWAITING_THEM",
} as const;

export type ThreadReplyState = (typeof ThreadReplyState)[keyof typeof ThreadReplyState];

export const ThreadOrigin = {
    MANUAL: "MANUAL",
    SEQUENCE: "SEQUENCE",
    CAMPAIGN: "CAMPAIGN",
} as const;

export type ThreadOrigin = (typeof ThreadOrigin)[keyof typeof ThreadOrigin];

/** A persisted conversation grouping - one per sequence enrollment, one per campaign+contact, or one per standalone manual conversation. */
export interface ConversationThread {
    uuid: string;
    organisation_uuid: string;
    contact_uuid: string;
    channel: Channel;
    subject: string | null;
    origin: ThreadOrigin;
    sequence_enrollment_uuid: string | null;
    campaign_uuid: string | null;
    last_message_at: string | null;
    message_count: number;
    last_inbound_at: string | null;
    last_outbound_at: string | null;
    reply_state: ThreadReplyState;
    /** The contact's latest reply hasn't been opened yet. */
    has_unread_reply: boolean;
    needs_reply: boolean;
    /** We sent last and the contact hasn't answered within the follow-up window - or someone flagged it by hand. */
    needs_follow_up: boolean;
    /** When someone manually flagged this conversation for follow-up; null if not flagged. */
    manual_follow_up_at: string | null;
    last_message: { uuid: string; status: MsgStatus } | null;
    sequence_enrollment: {
        uuid: string;
        status: SequenceEnrollmentStatus;
        sequence: { uuid: string; name: string };
    } | null;
    created_at: string;
    updated_at: string;
}

export type ThreadTimelineEntry =
    | { kind: "outbound"; at: string; message: OutreachMessage }
    | { kind: "interaction"; at: string; interaction: Interaction };

export interface ThreadDetail {
    thread: ConversationThread;
    timeline: ThreadTimelineEntry[];
}

export interface InteractionOutreachRef {
    uuid: string;
    subject: string | null;
    channel: Channel;
    status: MsgStatus;
    sent_at: string | null;
    reply_subject?: string | null;
    reply_text?: string | null;
    reply_html?: string | null;
}

export interface MessageThread {
    message: OutreachMessage;
    interactions: Interaction[];
}

export interface Interaction {
    uuid: string;
    contact_uuid: string;
    user_uuid: string;
    type: InteractionType;
    content: string | null;
    metadata: Record<string, unknown> | null;
    status_change: InteractionStatusChange | null;
    outreach_message_uuid: string | null;
    outreach_message: InteractionOutreachRef | null;
    /** Calls only. */
    call_note_status?: CallNoteStatus | null;
    created_at: string;
    updated_at: string;
}

export interface ContactScoreRule {
    scoring_instruction_uuid: string;
    min: number;
}

export interface ContactScoreRow {
    scoring_instruction_uuid: string;
    score: number;
    scoring_instruction?: {
        uuid: string;
        name: string;
    };
}

export interface ContactFilterRef {
    uuid: string;
    name: string;
}

export interface Contact {
    uuid: string;
    user_uuid: string;
    lead_uuid: string;
    filter_uuid: string | null;
    status: LeadStatus;
    contact_scores?: ContactScoreRow[];
    notes: string | null;
    name: string | null;
    email: string | null;
    email_validation_status: EmailValidationStatus;
    email_validation_reason: string | null;
    email_validated_at: string | null;
    unsubscribed_at: string | null;
    bounced_at: string | null;
    bounce_reason: string | null;
    phone: string | null;
    company: string | null;
    website: string | null;
    google_maps_url: string | null;
    linkedin_url: string | null;
    title: string | null;
    location: string | null;
    /** ISO 3166-1 alpha-2 code, e.g. "GR". */
    country: string | null;
    /** Free-text business type, e.g. "Hotel". */
    company_type: string | null;
    industry: string | null;
    description: string | null;
    /** Business opening hours; only on the single-contact response. */
    opening_hours?: OpeningHours | null;
    enrichment_summary: string | null;
    enrichment_metadata: Record<string, unknown> | null;
    created_at: string;
    updated_at: string;
    tags: string[];
    contact_infos?: ContactInfo[];
    lead: Lead;
    filter?: {
        uuid: string;
        name?: string;
        enrichment_sources?: EnrichmentSource[];
        scoring_instructions?: Array<{
            uuid: string;
            name: string;
            instructions: string;
        }>;
        outreach_instructions?: string | null;
    } | null;
    also_found_by?: ContactFilterRef[];
    filters?: ContactFilterRef[];
    lists?: ContactListRef[];
    outreach_messages?: OutreachMessage[];
    interactions?: Interaction[];
}

export interface ContactListRef {
    uuid: string;
    title: string;
}

export interface ContactInfo {
    uuid: string;
    contact_uuid: string;
    type: ContactInfoType;
    value: string;
    created_at: string;
    updated_at: string;
}

export interface CreateContactInfoPayload {
    type: ContactInfoType;
    value: string;
}

export interface UpdateContactInfoPayload {
    type?: ContactInfoType;
    value?: string;
}

/** Sortable columns across the contacts list and list-members list (the latter adds added_at/list_status). */
export type ContactSortField =
    | "name"
    | "company"
    | "email"
    | "phone"
    | "website"
    | "status"
    | "last_interaction_at"
    | "created_at"
    | "added_at"
    | "list_status"
    | "called"
    | "reminder";

export type SortOrder = "asc" | "desc";

export interface ListContactsQuery {
    page?: number;
    limit?: number;
    search?: string;
    status?: LeadStatus;
    score_rules?: ContactScoreRule[];
    tags?: string[];
    source_type?: SourceType;
    company_type?: string;
    filter_uuid?: string;
    lead_uuid?: string;
    profile_field?: ContactProfileField;
    has_profile_field?: boolean;
    exclude_list_uuid?: string;
    contact_list_uuid?: string;
    /** With contact_list_uuid: also include members of nested sublists. */
    include_sublists?: boolean;
    campaign_uuid?: string;
    last_interaction_after?: string;
    last_interaction_before?: string;
    never_contacted?: boolean;
    include_unsubscribed?: boolean;
    /** Open on this weekday; with open_from/open_to, open for the whole time range. */
    open_day?: Weekday;
    open_from?: string;
    open_to?: string;
    /** Call activity: outcome, quick note and reached-owner must match on the same logged call. */
    has_calls?: boolean;
    call_outcome?: CallOutcome;
    call_note_status?: CallNoteStatus;
    /** true: a call got past the gatekeeper; false: called, but never reached the owner. */
    call_reached_owner?: boolean;
    sort_by?: ContactSortField;
    sort_order?: SortOrder;
}

export interface PaginatedContacts {
    data: Contact[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface SendMessagePayload {
    email_provider?: "RESEND" | "SMTP";
    email_account?: string;
    email_domain_uuid?: string;
    sender_profile_uuid?: string;
    restart_sequence?: boolean;
}

export interface UpdateMessagePayload {
    subject?: string;
    content?: string;
}

export interface CreateMessagePayload {
    channel: Channel;
    content: string;
    subject?: string;
    contact_uuid: string;
    email_provider?: "RESEND" | "SMTP";
    email_account?: string;
    email_domain_uuid?: string;
    sender_profile_uuid?: string;
    list_uuid?: string;
}

export interface BulkCreateMessageResult {
    created: number;
    skipped: number;
    failed: number;
    queued?: number;
}

export interface BulkAiDraftMessagesPayload {
    contact_uuids: string[];
    channel: Channel;
    prompt: string;
    language?: string;
    send?: boolean;
    email_provider_allocations?: EmailProviderAllocation[];
    sender_profile_uuid?: string;
}

export interface AiDraftMessagePayload {
    contact_uuid: string;
    channel: Channel;
    action?: string;
    prompt?: string;
    language?: string;
    current_subject?: string;
    current_content?: string;
    /** Message being replied to, if drafting inside an existing conversation - scopes AI context to that thread only. */
    outreach_message_uuid?: string;
}

export interface AiDraftMessageResult {
    subject: string | null;
    content: string;
}

export interface CreateContactPayload {
    filter_uuid?: string;
    list_uuids?: string[];
    name?: string;
    email?: string;
    phone?: string;
    company?: string;
    website?: string;
    google_maps_url?: string;
    title?: string;
    location?: string;
    country?: string;
    linkedin_url?: string;
    industry?: string;
    company_type?: string;
    description?: string;
    tags?: string[];
    notes?: string;
}

export interface UpdateContactPayload {
    list_uuids?: string[];
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    website?: string | null;
    google_maps_url?: string | null;
    title?: string | null;
    location?: string | null;
    /** Null clears the country. */
    country?: string | null;
    linkedin_url?: string | null;
    industry?: string | null;
    /** Null (or empty) clears the company type. */
    company_type?: string | null;
    description?: string | null;
    notes?: string;
    /** null clears the hours. */
    opening_hours?: OpeningHours | null;
}

export interface BulkTriggerContactScorePayload {
    contact_uuids: string[];
    scoring_instruction_uuids: string[];
    use_batch?: boolean;
}

export type BulkTriggerContactScoreResult =
    | { jobIds: string[]; queued: number; skipped_contacts: number; is_batch: false }
    | { batch_id: string; queued: number; skipped_contacts: number; is_batch: true };

export type BulkScrapeContactEmailsFilters = Omit<ListContactsQuery, "page" | "limit">;

export interface BulkScrapeContactEmailsPayload {
    contact_uuids?: string[];
    list_uuid?: string;
    filters?: BulkScrapeContactEmailsFilters;
}

export interface BulkScrapeContactEmailsResult {
    queued: number;
    skipped: number;
}
