import { useEffect, useState } from "react";
import { Button, Calendar, Checkbox, DateField, DatePicker, Input, Label, ListBox, Modal, Select, Switch, TextArea } from "@heroui/react";
import {
    fromDate,
    getLocalTimeZone,
    now,
    Time,
    type DateValue,
    type ZonedDateTime,
} from "@internationalized/date";
import { Search, User } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { ActionButtonWithPending } from "@/components/ui/action-button-with-pending";
import { useCreateReminder, useReminderCalendarMembers, useUpdateReminder } from "@/features/reminders/hooks/use-reminders";
import { useFilters } from "@/features/filters/hooks/use-filters";
import { listContacts } from "@/features/contacts/services/contacts.service";
import { contactsQueryKeys } from "@/features/contacts/hooks/use-contacts";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Reminder, ReminderContact } from "@/features/reminders/interfaces/reminder.interface";
import { emptyToNullOnEdit } from "@/lib/profile";
import { SearchSelect } from "@/components/ui/search-select";
import { MultiSelect } from "@/components/ui/multi-select";
import { useOrganisationMembers } from "@/features/organisations/hooks/use-organisations";
import { useAuthStore } from "@/stores/auth";
import {
    REMINDER_QUICK_OPTIONS,
    REMINDER_QUICK_OPTION_LABELS,
    isReminderQuickOption,
    type ReminderQuickOption,
} from "@/features/reminders/constants/reminder-quick-option.constants";

interface ReminderFormModalProps {
    contactUuid?: string;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    editing?: Reminder | null;
}

function defaultRemindAt(): ZonedDateTime {
    return now(getLocalTimeZone());
}

/** One-tap ways to set the reminder relative to now. */
const QUICK_ACTIONS: { label: string; resolve: (from: ZonedDateTime) => ZonedDateTime }[] = [
    { label: "In 30 minutes", resolve: (t) => t.add({ minutes: 30 }) },
    { label: "In 1 hour", resolve: (t) => t.add({ hours: 1 }) },
    { label: "In 3 hours", resolve: (t) => t.add({ hours: 3 }) },
    { label: "Tomorrow 9:00", resolve: (t) => t.add({ days: 1 }).set({ hour: 9, minute: 0 }) },
    { label: "In 1 week", resolve: (t) => t.add({ weeks: 1 }) },
    {
        label: "Start of next week",
        // Always the Monday that follows, so on a Monday it means a week from today.
        resolve: (t) => t.add({ days: ((8 - t.toDate().getDay()) % 7) || 7 }).set({ hour: 9, minute: 0 }),
    },
    { label: "Next month", resolve: (t) => t.add({ months: 1 }) },
    { label: "In 1 year", resolve: (t) => t.add({ years: 1 }) },
];

const pad2 = (n: number) => String(n).padStart(2, "0");

function toDateValue(d: Date): ZonedDateTime {
    return fromDate(d, getLocalTimeZone());
}

function toJsDate(value: DateValue): Date {
    if ("timeZone" in value) {
        return (value as ZonedDateTime).toDate();
    }
    return value.toDate(getLocalTimeZone());
}

export function ReminderFormModal({
    contactUuid,
    isOpen,
    onOpenChange,
    editing,
}: ReminderFormModalProps) {
    const createReminder = useCreateReminder();
    const updateReminder = useUpdateReminder();
    const isPending = createReminder.isPending || updateReminder.isPending;

    const [title, setTitle] = useState("");
    const [notes, setNotes] = useState("");
    const [quickOption, setQuickOption] = useState<ReminderQuickOption | null>(null);

    const handleQuickOption = (value: string) => {
        if (!isReminderQuickOption(value)) return;
        const previous = quickOption ? REMINDER_QUICK_OPTION_LABELS[quickOption] : null;
        setQuickOption(value);
        // Fill the title unless the user typed their own.
        setTitle((current) => (!current.trim() || current.trim() === previous ? REMINDER_QUICK_OPTION_LABELS[value] : current));
    };
    const [remindAt, setRemindAt] = useState<DateValue | null>(defaultRemindAt);

    // Who gets the reminder. New reminders default to the member creating them; empty = everyone.
    const organisationUuid = useAuthStore((s) => s.organisation_uuid) ?? "";
    const currentUserUuid = useAuthStore((s) => s.user_uuid);
    const { data: members = [] } = useOrganisationMembers(organisationUuid);
    const memberOptions = members.map((m) => ({ value: m.user_uuid, label: m.full_name?.trim() || m.email }));
    const [assigneeUuids, setAssigneeUuids] = useState<string[]>([]);
    // Private reminders are only visible to, and only notify, their creator.
    const [isPrivate, setIsPrivate] = useState(false);
    const canEditPrivacy = !editing || !editing.created_by_user_uuid || editing.created_by_user_uuid === currentUserUuid;

    // The event goes on the calendar of one of the people the reminder is for (the saver when it is for everyone),
    // and only members with a connected Google Calendar can receive it.
    const { data: calendarMembers } = useReminderCalendarMembers();
    const connectedUuids = new Set(calendarMembers?.user_uuids ?? []);
    const candidateUuids =
        isPrivate || assigneeUuids.length === 0
            ? currentUserUuid
                ? [currentUserUuid]
                : []
            : assigneeUuids;
    const eligibleUuids = candidateUuids.filter((uuid) => connectedUuids.has(uuid));
    const [calendarOwnerChoice, setCalendarOwnerChoice] = useState("");
    const calendarOwnerUuid = eligibleUuids.includes(calendarOwnerChoice)
        ? calendarOwnerChoice
        : currentUserUuid && eligibleUuids.includes(currentUserUuid)
          ? currentUserUuid
          : (eligibleUuids[0] ?? "");
    const memberLabel = (uuid: string) => memberOptions.find((o) => o.value === uuid)?.label ?? "This member";
    // An existing event stays on the calendar it was created on.
    const hasCalendarEvent = !!editing?.calendar_event_id;
    // On by default, but only takes effect when there is a connected calendar to add it to.
    const [addToGoogleCalendarChoice, setAddToGoogleCalendar] = useState(true);
    const canToggleCalendar = !!calendarOwnerUuid || hasCalendarEvent;
    const addToGoogleCalendar = addToGoogleCalendarChoice && canToggleCalendar;
    const calendarLabel = hasCalendarEvent
        ? "Add to Google Calendar"
        : calendarOwnerUuid && calendarOwnerUuid !== currentUserUuid
          ? `Add to ${memberLabel(calendarOwnerUuid)}'s Google Calendar`
          : "Add to my Google Calendar";

    const [selectedContact, setSelectedContact] = useState<ReminderContact | null>(null);
    const [selectedFilterUuid, setSelectedFilterUuid] = useState<string>("");
    const [contactSearch, setContactSearch] = useState("");
    const debouncedContactSearch = useDebouncedValue(contactSearch, 300);

    const showContactSelector = !contactUuid && !editing;

    const { data: filters = [] } = useFilters();

    const contactQuery = {
        filter_uuid: selectedFilterUuid || undefined,
        search: debouncedContactSearch || undefined,
        limit: 50,
        page: 1,
    };
    const { data: contactsPage, isLoading: contactsLoading } = useQuery({
        queryKey: contactsQueryKeys.list(contactQuery),
        queryFn: () => listContacts(contactQuery),
        enabled: showContactSelector && !!selectedFilterUuid,
        staleTime: 30_000,
    });
    const contactResults = contactsPage?.data ?? [];

    useEffect(() => {
        if (!isOpen) return;
        if (editing) {
            setTitle(editing.title ?? "");
            setNotes(editing.notes ?? "");
            setQuickOption(isReminderQuickOption(editing.quick_option) ? editing.quick_option : null);
            setRemindAt(toDateValue(new Date(editing.remind_at)));
            setAssigneeUuids((editing.assignees ?? []).map((a) => a.uuid));
            setIsPrivate(!!editing.is_private);
            setAddToGoogleCalendar(!!editing.calendar_event_id);
            setCalendarOwnerChoice("");
        } else {
            setAddToGoogleCalendar(true);
            setCalendarOwnerChoice("");
            setTitle("");
            setNotes("");
            setQuickOption(null);
            setRemindAt(defaultRemindAt());
            setAssigneeUuids(currentUserUuid ? [currentUserUuid] : []);
            setIsPrivate(false);
            setSelectedContact(null);
            setSelectedFilterUuid("");
            setContactSearch("");
        }
    }, [isOpen, editing, currentUserUuid]);

    const resolvedContactUuid = contactUuid ?? selectedContact?.uuid;
    const canSubmit = !!remindAt && !!resolvedContactUuid && !isPending;

    const handleConfirm = () => {
        if (!remindAt || !resolvedContactUuid) return;
        const dt = toJsDate(remindAt);
        if (isNaN(dt.getTime())) return;

        if (editing) {
            updateReminder.mutate(
                {
                    uuid: editing.uuid,
                    payload: {
                        title: emptyToNullOnEdit(title, true),
                        notes: emptyToNullOnEdit(notes, true),
                        quick_option: quickOption,
                        remind_at: dt.toISOString(),
                        assignee_user_uuids: isPrivate && currentUserUuid ? [currentUserUuid] : assigneeUuids,
                        is_private: canEditPrivacy ? isPrivate : undefined,
                        add_to_google_calendar: addToGoogleCalendar,
                        calendar_user_uuid:
                            addToGoogleCalendar && !hasCalendarEvent ? calendarOwnerUuid || undefined : undefined,
                    },
                },
                { onSuccess: () => onOpenChange(false) },
            );
        } else {
            createReminder.mutate(
                {
                    contact_uuid: resolvedContactUuid,
                    title: title.trim() || undefined,
                    notes: notes.trim() || undefined,
                    quick_option: quickOption ?? undefined,
                    remind_at: dt.toISOString(),
                    assignee_user_uuids: isPrivate && currentUserUuid ? [currentUserUuid] : assigneeUuids,
                    is_private: isPrivate,
                    add_to_google_calendar: addToGoogleCalendar,
                    calendar_user_uuid: addToGoogleCalendar ? calendarOwnerUuid || undefined : undefined,
                },
                { onSuccess: () => onOpenChange(false) },
            );
        }
    };

    return (
        <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
            <Modal.Container>
                <Modal.Dialog className="sm:max-w-md">
                    <Modal.CloseTrigger />
                    <Modal.Header>
                        <Modal.Heading>{editing ? "Edit reminder" : "New reminder"}</Modal.Heading>
                    </Modal.Header>
                    <Modal.Body className="space-y-4">
                        {showContactSelector && (
                            <div className="flex flex-col gap-2">
                                <Label>
                                    Contact <span className="text-red-500">*</span>
                                </Label>

                                {selectedContact ? (
                                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary px-3 py-2.5">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <User className="size-3.5 text-muted shrink-0" />
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-foreground truncate">
                                                    {selectedContact.name ?? selectedContact.email ?? "Contact"}
                                                </p>
                                                {selectedContact.company && (
                                                    <p className="text-xs text-muted truncate">{selectedContact.company}</p>
                                                )}
                                            </div>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="tertiary"
                                            className="text-xs shrink-0"
                                            onPress={() => {
                                                setSelectedContact(null);
                                                setContactSearch("");
                                            }}
                                        >
                                            Change
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="flex flex-col gap-2">
                                        {/* Filter selector */}
                                        <SearchSelect
                                            aria-label="Select a filter"
                                            placeholder="Select a filter list…"
                                            searchPlaceholder="Search filters…"
                                            options={filters.map((f) => ({ id: f.uuid, label: f.name }))}
                                            value={selectedFilterUuid}
                                            onChange={(v) => {
                                                setSelectedFilterUuid(v);
                                                setContactSearch("");
                                            }}
                                            fullWidth
                                        />

                                        {/* Contacts from selected filter */}
                                        {selectedFilterUuid && (
                                            <div className="flex flex-col gap-1.5">
                                                <div className="relative">
                                                    <Search className="size-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                                    <Input
                                                        className="pl-9"
                                                        placeholder="Search contacts in this list…"
                                                        value={contactSearch}
                                                        onChange={(e) => setContactSearch(e.target.value)}
                                                    />
                                                </div>
                                                <div className="max-h-44 overflow-y-auto rounded-lg border border-border bg-surface divide-y divide-border/60">
                                                    {contactsLoading ? (
                                                        Array.from({ length: 3 }).map((_, i) => (
                                                            <div key={i} className="px-3 py-2.5">
                                                                <div className="h-3.5 w-2/3 rounded bg-surface-secondary animate-pulse" />
                                                                <div className="h-3 w-1/2 rounded bg-surface-secondary animate-pulse mt-1.5" />
                                                            </div>
                                                        ))
                                                    ) : contactResults.length === 0 ? (
                                                        <div className="px-3 py-4 text-center">
                                                            <p className="text-xs text-muted">No contacts found.</p>
                                                        </div>
                                                    ) : (
                                                        contactResults.map((c) => (
                                                            <button
                                                                key={c.uuid}
                                                                type="button"
                                                                className="w-full flex flex-col items-start px-3 py-2.5 text-left hover:bg-surface-secondary transition-colors"
                                                                onClick={() =>
                                                                    setSelectedContact({
                                                                        uuid: c.uuid,
                                                                        name: c.name ?? null,
                                                                        company: c.company ?? null,
                                                                        email: c.email ?? null,
                                                                    })
                                                                }
                                                            >
                                                                <span className="text-sm font-medium text-foreground">
                                                                    {c.name ?? c.email ?? "Contact"}
                                                                </span>
                                                                {(c.company || c.email) && (
                                                                    <span className="text-xs text-muted">
                                                                        {[c.company, c.email].filter(Boolean).join(" · ")}
                                                                    </span>
                                                                )}
                                                            </button>
                                                        ))
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                            <Label>Quick options</Label>
                            <Select
                                aria-label="Quick options"
                                placeholder="Choose a ready option"
                                value={quickOption}
                                onChange={(key) => key != null && handleQuickOption(String(key))}
                            >
                                <Select.Trigger className="w-full">
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover>
                                    <ListBox>
                                        {REMINDER_QUICK_OPTIONS.map((o) => (
                                            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
                                                {o.label}
                                                <ListBox.ItemIndicator />
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="reminder-title">Title</Label>
                            <Input
                                id="reminder-title"
                                placeholder="e.g. Follow-up Call, Contract Renewal…"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                maxLength={200}
                            />
                        </div>

                        <DatePicker
                            className="w-full"
                            granularity="minute"
                            hourCycle={24}
                            hideTimeZone
                            value={remindAt}
                            onChange={setRemindAt}
                            aria-label="Date and time"
                        >
                            {({ state }) => (
                                <>
                                    <Label>
                                        Date & Time <span className="text-red-500">*</span>
                                    </Label>
                                    <DateField.Group fullWidth>
                                        <DateField.Input>
                                            {(segment) => <DateField.Segment segment={segment} />}
                                        </DateField.Input>
                                        <DateField.Suffix>
                                            <DatePicker.Trigger>
                                                <DatePicker.TriggerIndicator />
                                            </DatePicker.Trigger>
                                        </DateField.Suffix>
                                    </DateField.Group>
                                    <DatePicker.Popover className="flex min-w-63 w-auto max-w-none flex-col gap-3">
                                        <Calendar aria-label="Choose date">
                                            <Calendar.Header>
                                                <Calendar.YearPickerTrigger>
                                                    <Calendar.YearPickerTriggerHeading />
                                                    <Calendar.YearPickerTriggerIndicator />
                                                </Calendar.YearPickerTrigger>
                                                <Calendar.NavButton slot="previous" aria-label="Previous month" />
                                                <Calendar.NavButton slot="next" aria-label="Next month" />
                                            </Calendar.Header>
                                            <Calendar.Grid>
                                                <Calendar.GridHeader>
                                                    {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                                                </Calendar.GridHeader>
                                                <Calendar.GridBody>
                                                    {(date) => <Calendar.Cell date={date} />}
                                                </Calendar.GridBody>
                                            </Calendar.Grid>
                                            <Calendar.YearPickerGrid>
                                                <Calendar.YearPickerGridBody>
                                                    {({ year }) => <Calendar.YearPickerCell year={year} />}
                                                </Calendar.YearPickerGridBody>
                                            </Calendar.YearPickerGrid>
                                        </Calendar>
                                        <div className="flex items-center justify-between gap-3">
                                            <Label htmlFor="reminder-time">Time</Label>
                                            <Input
                                                id="reminder-time"
                                                type="time"
                                                aria-label="Time"
                                                className="w-32"
                                                value={
                                                    state.timeValue
                                                        ? `${pad2(state.timeValue.hour)}:${pad2(state.timeValue.minute)}`
                                                        : ""
                                                }
                                                onChange={(e) => {
                                                    const [hour, minute] = e.target.value.split(":").map(Number);
                                                    if (Number.isFinite(hour) && Number.isFinite(minute)) {
                                                        state.setTimeValue(new Time(hour, minute));
                                                    }
                                                }}
                                            />
                                        </div>
                                    </DatePicker.Popover>
                                </>
                            )}
                        </DatePicker>

                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick reminder times">
                            {QUICK_ACTIONS.map((action) => (
                                <Button
                                    key={action.label}
                                    size="sm"
                                    variant="secondary"
                                    className="h-7 px-2.5 text-xs"
                                    onPress={() => setRemindAt(action.resolve(now(getLocalTimeZone())).set({ second: 0, millisecond: 0 }))}
                                >
                                    {action.label}
                                </Button>
                            ))}
                        </div>

                        {canEditPrivacy && (
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-foreground">Private reminder</p>
                                    <p className="text-xs text-muted">
                                        {isPrivate
                                            ? "Only you can see this reminder and you are the only one notified."
                                            : "Everyone in the organisation can see this reminder."}
                                    </p>
                                </div>
                                <Switch
                                    isSelected={isPrivate}
                                    onChange={(value) => {
                                        const next = typeof value === "boolean" ? value : !isPrivate;
                                        setIsPrivate(next);
                                        if (next && currentUserUuid) setAssigneeUuids([currentUserUuid]);
                                    }}
                                    isDisabled={isPending}
                                    aria-label="Private reminder"
                                    className="shrink-0"
                                >
                                    <Switch.Control>
                                        <Switch.Thumb />
                                    </Switch.Control>
                                </Switch>
                            </div>
                        )}

                        <div className={isPrivate ? "hidden" : "flex flex-col gap-1.5"}>
                            <Label htmlFor="reminder-assignees">Assigned to</Label>
                            <MultiSelect
                                id="reminder-assignees"
                                aria-label="Assigned to"
                                options={memberOptions}
                                value={assigneeUuids}
                                onChange={setAssigneeUuids}
                                placeholder="Everyone in the organisation"
                                searchPlaceholder="Search members…"
                            />
                            <p className="text-xs text-muted">
                                {assigneeUuids.length === 0
                                    ? "No one selected: every member of the organisation is notified."
                                    : "Only the selected members are notified."}
                            </p>
                        </div>

                        <div className="flex flex-col gap-1">
                            <Checkbox
                                isSelected={addToGoogleCalendar}
                                onChange={(checked: boolean) => setAddToGoogleCalendar(checked)}
                                isDisabled={!canToggleCalendar || isPending}
                            >
                                <Checkbox.Control>
                                    <Checkbox.Indicator />
                                </Checkbox.Control>
                                <span className="text-sm text-foreground">{calendarLabel}</span>
                            </Checkbox>
                            {addToGoogleCalendar && !hasCalendarEvent && eligibleUuids.length > 1 && (
                                <Select
                                    aria-label="Calendar to add the event to"
                                    className="w-full"
                                    value={calendarOwnerUuid}
                                    isDisabled={isPending}
                                    onChange={(value) => setCalendarOwnerChoice(String(value))}
                                >
                                    <Select.Trigger>
                                        <Select.Value />
                                        <Select.Indicator />
                                    </Select.Trigger>
                                    <Select.Popover>
                                        <ListBox>
                                            {eligibleUuids.map((uuid) => (
                                                <ListBox.Item key={uuid} id={uuid} textValue={memberLabel(uuid)}>
                                                    {memberLabel(uuid)}
                                                    <ListBox.ItemIndicator />
                                                </ListBox.Item>
                                            ))}
                                        </ListBox>
                                    </Select.Popover>
                                </Select>
                            )}
                            {!calendarOwnerUuid && !hasCalendarEvent && (
                                <p className="text-xs text-muted">
                                    {candidateUuids.length === 1 && candidateUuids[0] !== currentUserUuid
                                        ? `${memberLabel(candidateUuids[0])} hasn't connected a Google Calendar.`
                                        : candidateUuids.length > 1
                                          ? "None of the selected members have connected a Google Calendar."
                                          : "Connect your Google Calendar in the booking availability settings to enable this."}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="reminder-notes">Notes</Label>
                            <TextArea
                                id="reminder-notes"
                                rows={4}
                                placeholder="Additional context or action items…"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                maxLength={5000}
                            />
                        </div>
                    </Modal.Body>
                    <Modal.Footer className="gap-2 justify-end">
                        <Button
                            size="sm"
                            variant="tertiary"
                            onPress={() => onOpenChange(false)}
                            isDisabled={isPending}
                        >
                            Cancel
                        </Button>
                        <ActionButtonWithPending
                            size="sm"
                            variant="secondary"
                            isDisabled={!canSubmit}
                            isPending={isPending}
                            onPress={handleConfirm}
                        >
                            {editing ? "Save changes" : "Create reminder"}
                        </ActionButtonWithPending>
                    </Modal.Footer>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}
