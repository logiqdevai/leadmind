export const ReminderQuickOption = {
    CALL_LATER: "CALL_LATER",
    SEND_EMAIL: "SEND_EMAIL",
    SEND_INFO: "SEND_INFO",
    SEND_PROPOSAL: "SEND_PROPOSAL",
    BOOK_MEETING: "BOOK_MEETING",
    FOLLOW_UP: "FOLLOW_UP",
    CHECK_IN: "CHECK_IN",
    THEY_WILL_CALL: "THEY_WILL_CALL",
} as const;

export type ReminderQuickOption = (typeof ReminderQuickOption)[keyof typeof ReminderQuickOption];

/** Label shown in the Quick options list; it also becomes the reminder's title when none was typed. */
export const REMINDER_QUICK_OPTION_LABELS: Record<ReminderQuickOption, string> = {
    CALL_LATER: "Call later",
    SEND_EMAIL: "Send email",
    SEND_INFO: "Send more info",
    SEND_PROPOSAL: "Send proposal",
    BOOK_MEETING: "Book a meeting",
    FOLLOW_UP: "Follow up",
    CHECK_IN: "Check in",
    THEY_WILL_CALL: "They will call",
};

export const REMINDER_QUICK_OPTIONS = (Object.keys(REMINDER_QUICK_OPTION_LABELS) as ReminderQuickOption[]).map((id) => ({
    id,
    label: REMINDER_QUICK_OPTION_LABELS[id],
}));

export const isReminderQuickOption = (value: unknown): value is ReminderQuickOption =>
    typeof value === "string" && value in ReminderQuickOption;
