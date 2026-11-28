import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Input, Label, ListBox, Select, Switch, TextField } from "@heroui/react";
import { ChevronDown, Filter, X } from "lucide-react";
import type {
    ContactFilters,
    ContactFiltersFormSections,
} from "@/interfaces/contact-filters.interface";
import { ProfileFieldFilter } from "@/pages/dashboard/components/profile-field-filter";
import { SavedContactFiltersBar } from "@/pages/dashboard/components/saved-contact-filters-bar";
import type { LeadStatus } from "@/features/contacts/interfaces/contact.interface";
import { STATUS_OPTIONS } from "@/features/contacts/constants/contacts.constants";
import { useFilters } from "@/features/filters/hooks/use-filters";
import { useContactTags } from "@/features/contacts/hooks/use-contacts";
import { useAllContactLists } from "@/features/contact-lists/hooks/use-contact-lists";
import { AppDatePicker } from "@/components/ui/date-picker";
import { MultiSelect } from "@/components/ui/multi-select";
import { ScoreRulesFilter } from "@/pages/dashboard/components/score-rules-filter";
import { SOURCE_OPTIONS } from "@/features/filters/constants/source-options";
import type { SourceType } from "@/features/leads/interfaces/lead.interface";
import { hasActiveContactFilters, toFullContactFiltersPatch } from "@/lib/contact-filter-params";
import { cn } from "@/lib/utils";
import { SearchSelect } from "@/components/ui/search-select";
import { COMPANY_TYPE_OPTIONS, companyTypeOptions } from "@/features/contacts/constants/company-type.constants";
import { WEEKDAYS, WEEKDAY_LABELS, type Weekday } from "@/features/contacts/constants/opening-hours.constants";
import { CALL_NOTE_STATUS_OPTIONS, type CallNoteStatus } from "@/features/contacts/constants/call-note-status.constants";
import { CallOutcome } from "@/features/contacts/interfaces/contact.interface";

const CALLED_OPTIONS = [
    { id: "", label: "Any" },
    { id: "true", label: "Called at least once" },
    { id: "false", label: "Never called" },
];

const CALL_OUTCOME_OPTIONS = [
    { id: "", label: "Any outcome" },
    { id: CallOutcome.CONNECTED, label: "Connected" },
    { id: CallOutcome.NO_ANSWER, label: "No answer" },
    { id: CallOutcome.VOICEMAIL, label: "Voicemail" },
    { id: CallOutcome.BUSY, label: "Busy" },
];

const CALL_NOTE_OPTIONS = [{ id: "", label: "Any quick note" }, ...CALL_NOTE_STATUS_OPTIONS];

const REACHED_OWNER_OPTIONS = [
    { id: "", label: "Any" },
    { id: "true", label: "Yes - got past the gatekeeper" },
    { id: "false", label: "No - never reached the owner" },
];

const boolToId = (value: boolean | undefined) => (value === undefined ? "" : String(value));
const idToBool = (id: string) => (id === "" ? undefined : id === "true");

interface ContactFiltersFormProps {
    value: ContactFilters;
    onChange: (patch: Partial<ContactFilters>) => void;
    disabled?: boolean;
    sections?: ContactFiltersFormSections;
    showSourceFilter?: boolean;
    showLeadSourceType?: boolean;
    showContactListFilter?: boolean;
    showSavedFilters?: boolean;
    savedFilterUuid?: string | null;
    onSavedFilterUuidChange?: (uuid: string | null) => void;
    onApplySavedFilter?: (
        patch: Partial<ContactFilters>,
        uuid: string | null,
    ) => void;
    collapsible?: boolean;
    defaultOpen?: boolean;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    collapsibleLabel?: string;
}

const DEFAULT_SECTIONS: Required<ContactFiltersFormSections> = {
    engagement: false,
    outreach: false,
};

export function ContactFiltersForm({
    value,
    onChange,
    disabled,
    sections: sectionsProp,
    showSourceFilter = true,
    showLeadSourceType = false,
    showContactListFilter = false,
    showSavedFilters = true,
    savedFilterUuid,
    onSavedFilterUuidChange,
    onApplySavedFilter,
    collapsible = false,
    defaultOpen = false,
    open: openProp,
    onOpenChange,
    collapsibleLabel = "Contact filters",
}: ContactFiltersFormProps) {
    const sections = { ...DEFAULT_SECTIONS, ...sectionsProp };
    const { data: filters, isLoading: filtersLoading } = useFilters();
    const { data: availableTags = [] } = useContactTags();
    const { data: contactListsData, isLoading: contactListsLoading } = useAllContactLists(
        showContactListFilter,
    );
    const contactLists = contactListsData ?? [];
    const contactListUuid = value.contact_list_uuid;
    const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
    const isControlled = openProp !== undefined;
    const panelOpen = isControlled ? openProp : uncontrolledOpen;

    const setPanelOpen = (next: boolean) => {
        if (!isControlled) setUncontrolledOpen(next);
        onOpenChange?.(next);
    };

    const hasActiveFilters = hasActiveContactFilters(value);
    const handleClearAll = () => {
        const patch = toFullContactFiltersPatch();
        if (onApplySavedFilter) {
            onApplySavedFilter(patch, null);
        } else {
            onChange(patch);
            onSavedFilterUuidChange?.(null);
        }
    };

    const clearAllButton = hasActiveFilters ? (
        <Button
            size="sm"
            variant="tertiary"
            className="shrink-0"
            onPress={handleClearAll}
            isDisabled={disabled}
        >
            <X className="size-4" />
            Clear all
        </Button>
    ) : null;

    const form = (
        <div className="flex flex-col gap-4">
            {showSavedFilters ? (
                <SavedContactFiltersBar
                    value={value}
                    onChange={onChange}
                    disabled={disabled}
                    appliedUuid={savedFilterUuid}
                    onAppliedUuidChange={onSavedFilterUuidChange}
                    onApply={onApplySavedFilter}
                />
            ) : null}

            <FilterSection
                title="Find contacts"
                description="Narrow the audience by keyword or lead source."
            >
                <FilterSearchField
                    value={value.search ?? ""}
                    onChange={(search) => onChange({ search })}
                    disabled={disabled}
                />

                {showSourceFilter ? (
                <div>
                    <Label>Source filter</Label>
                    <SearchSelect
                        aria-label="Source filter"
                        emptyLabel="Any filter"
                        searchPlaceholder="Search filters…"
                        options={(filters ?? []).map((f) => ({ id: f.uuid, label: f.name }))}
                        value={value.filter_uuid}
                        onChange={(v) => onChange({ filter_uuid: v === "" ? undefined : v })}
                        isDisabled={disabled || filtersLoading}
                        fullWidth
                    />
                    <p className="text-xs text-muted mt-1">
                        Restrict to contacts linked to a specific filter (primary source or also found by).
                    </p>
                </div>
                ) : null}

                {showContactListFilter ? (
                    <div>
                        <Label>Contact list</Label>
                        <SearchSelect
                            aria-label="Contact list"
                            emptyLabel="Any list"
                            searchPlaceholder="Search lists…"
                            options={contactLists.map((list) => ({ id: list.uuid, label: list.title }))}
                            value={contactListUuid}
                            onChange={(v) => onChange({ contact_list_uuid: v === "" ? undefined : v })}
                            isDisabled={disabled || contactListsLoading}
                            fullWidth
                        />
                        <p className="text-xs text-muted mt-1">
                            Only include contacts that belong to the selected list.
                        </p>
                    </div>
                ) : null}

                {showLeadSourceType ? (
                    <div>
                        <Label>Lead source</Label>
                        <Select
                            aria-label="Lead source"
                            value={value.source_type ?? ""}
                            onChange={(v) => {
                                if (typeof v !== "string") return;
                                onChange({
                                    source_type: v === "" ? undefined : (v as SourceType),
                                });
                            }}
                            isDisabled={disabled}
                        >
                            <Select.Trigger>
                                <Select.Value />
                                <Select.Indicator />
                            </Select.Trigger>
                            <Select.Popover>
                                <ListBox>
                                    <ListBox.Item id="" textValue="Any source">
                                        Any source
                                        <ListBox.ItemIndicator />
                                    </ListBox.Item>
                                    {SOURCE_OPTIONS.map((opt) => (
                                        <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
                                            {opt.label}
                                            <ListBox.ItemIndicator />
                                        </ListBox.Item>
                                    ))}
                                </ListBox>
                            </Select.Popover>
                        </Select>
                    </div>
                ) : null}
            </FilterSection>

            <FilterSection
                title="Contact criteria"
                description="Filter by CRM status, tags, and score thresholds."
            >
                <div>
                    <Label>Company type</Label>
                    <SearchSelect
                        aria-label="Company type"
                        emptyLabel="Any type"
                        searchPlaceholder="Search types…"
                        options={value.company_type ? companyTypeOptions(value.company_type) : COMPANY_TYPE_OPTIONS}
                        value={value.company_type}
                        onChange={(v) => onChange({ company_type: v === "" ? undefined : v })}
                        isDisabled={disabled}
                        fullWidth
                    />
                </div>
                <div>
                    <Label>Status</Label>
                    <Select
                        aria-label="Status"
                        value={value.status ?? ""}
                        onChange={(v) => {
                            if (typeof v !== "string") return;
                            onChange({
                                status: v === "" ? undefined : (v as LeadStatus),
                            });
                        }}
                        isDisabled={disabled}
                    >
                        <Select.Trigger>
                            <Select.Value />
                            <Select.Indicator />
                        </Select.Trigger>
                        <Select.Popover>
                            <ListBox>
                                <ListBox.Item id="" textValue="Any status">
                                    Any status
                                    <ListBox.ItemIndicator />
                                </ListBox.Item>
                                {STATUS_OPTIONS.map((opt) => (
                                    <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
                                        {opt.label}
                                        <ListBox.ItemIndicator />
                                    </ListBox.Item>
                                ))}
                            </ListBox>
                        </Select.Popover>
                    </Select>
                </div>

                <div>
                    <Label className="mb-1 block">Tags</Label>
                    <MultiSelect
                        options={availableTags}
                        value={value.tags ?? []}
                        onChange={(next: string[]) => onChange({ tags: next.length ? next : undefined })}
                        placeholder="Any tags"
                        disabled={disabled}
                        aria-label="Filter by tags"
                    />
                </div>

                <div className="sm:col-span-2">
                    <ScoreRulesFilter
                        value={value.score_rules ?? []}
                        onChange={(next) =>
                            onChange({ score_rules: next.length > 0 ? next : undefined })
                        }
                        disabled={disabled}
                    />
                </div>

                <ProfileFieldFilter
                    profileField={value.profile_field}
                    hasProfileField={value.has_profile_field}
                    onProfileFieldChange={(field) =>
                        onChange({
                            profile_field: field,
                            has_profile_field: field ? (value.has_profile_field ?? true) : undefined,
                        })
                    }
                    onHasProfileFieldChange={(has) => onChange({ has_profile_field: has })}
                    disabled={disabled}
                />
            </FilterSection>

            <FilterSection
                title="Opening hours"
                description="Only contacts whose business is open for the whole time range you pick. Contacts without opening hours are left out."
            >
                <div>
                    <Label>Open on</Label>
                    <Select
                        aria-label="Open on"
                        value={value.open_day ?? ""}
                        onChange={(v) => {
                            if (typeof v !== "string") return;
                            onChange({ open_day: v === "" ? undefined : (v as Weekday) });
                        }}
                        isDisabled={disabled}
                    >
                        <Select.Trigger>
                            <Select.Value />
                            <Select.Indicator />
                        </Select.Trigger>
                        <Select.Popover>
                            <ListBox>
                                <ListBox.Item id="" textValue="Any day">
                                    Any day
                                    <ListBox.ItemIndicator />
                                </ListBox.Item>
                                {WEEKDAYS.map((day) => (
                                    <ListBox.Item key={day} id={day} textValue={WEEKDAY_LABELS[day]}>
                                        {WEEKDAY_LABELS[day]}
                                        <ListBox.ItemIndicator />
                                    </ListBox.Item>
                                ))}
                            </ListBox>
                        </Select.Popover>
                    </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="open-from">Open from</Label>
                        <Input
                            id="open-from"
                            type="time"
                            value={value.open_from ?? ""}
                            onChange={(e) => onChange({ open_from: e.target.value || undefined })}
                            disabled={disabled}
                        />
                    </div>
                    <div>
                        <Label htmlFor="open-to">Open until</Label>
                        <Input
                            id="open-to"
                            type="time"
                            value={value.open_to ?? ""}
                            onChange={(e) => onChange({ open_to: e.target.value || undefined })}
                            disabled={disabled}
                        />
                    </div>
                </div>
            </FilterSection>

            <FilterSection
                title="Call activity"
                description="Filter by logged calls. Outcome, quick note and gatekeeper all have to match on the same call."
            >
                <OptionSelect
                    label="Called"
                    value={boolToId(value.has_calls)}
                    options={CALLED_OPTIONS}
                    disabled={disabled}
                    onChange={(id) => {
                        const has_calls = idToBool(id);
                        // "Never called" can't be combined with criteria about a call.
                        onChange(
                            has_calls === false
                                ? { has_calls, call_outcome: undefined, call_note_status: undefined, call_reached_owner: undefined }
                                : { has_calls },
                        );
                    }}
                />
                <OptionSelect
                    label="Call outcome"
                    value={value.call_outcome ?? ""}
                    options={CALL_OUTCOME_OPTIONS}
                    disabled={disabled || value.has_calls === false}
                    onChange={(id) => onChange({ call_outcome: (id || undefined) as CallOutcome | undefined })}
                />
                <OptionSelect
                    label="Quick note"
                    value={value.call_note_status ?? ""}
                    options={CALL_NOTE_OPTIONS}
                    disabled={disabled || value.has_calls === false}
                    onChange={(id) => onChange({ call_note_status: (id || undefined) as CallNoteStatus | undefined })}
                />
                <OptionSelect
                    label="Spoke with the owner"
                    value={boolToId(value.call_reached_owner)}
                    options={REACHED_OWNER_OPTIONS}
                    disabled={disabled || value.has_calls === false}
                    onChange={(id) => onChange({ call_reached_owner: idToBool(id) })}
                />
            </FilterSection>

            {sections.engagement ? (
                <FilterSection
                    title="Engagement history"
                    description="Limit contacts by when they last interacted with you."
                >
                    <AppDatePicker
                        name="last_after"
                        label="Last interaction after"
                        value={
                            value.last_interaction_after
                                ? value.last_interaction_after.slice(0, 10)
                                : ""
                        }
                        isDisabled={disabled}
                        onChange={(next) =>
                            onChange({
                                last_interaction_after: next
                                    ? new Date(next).toISOString()
                                    : undefined,
                            })
                        }
                    />

                    <AppDatePicker
                        name="last_before"
                        label="Last interaction before"
                        value={
                            value.last_interaction_before
                                ? value.last_interaction_before.slice(0, 10)
                                : ""
                        }
                        isDisabled={disabled}
                        onChange={(next) =>
                            onChange({
                                last_interaction_before: next
                                    ? new Date(next).toISOString()
                                    : undefined,
                            })
                        }
                    />
                </FilterSection>
            ) : null}

            {sections.outreach ? (
                <FilterSection
                    title="Outreach rules"
                    description="Control who is eligible based on past campaign activity."
                >
                    <SwitchRow
                        label="Never contacted"
                        description="Only include contacts who have never been sent an email or SMS campaign."
                        checked={!!value.never_contacted}
                        onChange={(checked) =>
                            onChange({ never_contacted: checked || undefined })
                        }
                        disabled={disabled}
                    />

                    <SwitchRow
                        label="Include unsubscribed & bounced"
                        description="Off by default — keeps unsubscribed and bounced contacts safe."
                        checked={!!value.include_unsubscribed}
                        onChange={(checked) =>
                            onChange({ include_unsubscribed: checked || undefined })
                        }
                        disabled={disabled}
                    />
                </FilterSection>
            ) : null}
        </div>
    );

    if (!collapsible) {
        if (!clearAllButton) return form;
        return (
            <div className="flex flex-col gap-4">
                <div className="flex justify-end">{clearAllButton}</div>
                {form}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
                <Button
                    size="sm"
                    variant="tertiary"
                    className="self-start"
                    onPress={() => setPanelOpen(!panelOpen)}
                >
                    <Filter className="size-4" />
                    {collapsibleLabel}
                    <ChevronDown
                        className={cn("size-4 transition-transform", panelOpen && "rotate-180")}
                    />
                </Button>
                {clearAllButton}
            </div>
            {panelOpen ? (
                <div className="rounded-xl border border-border bg-surface p-4">{form}</div>
            ) : null}
        </div>
    );
}

const SEARCH_DEBOUNCE_MS = 300;

interface FilterSearchFieldProps {
    value: string;
    onChange: (search: string | undefined) => void;
    disabled?: boolean;
}

function FilterSearchField({ value, onChange, disabled }: FilterSearchFieldProps) {
    const [draft, setDraft] = useState(value);
    const lastEmittedRef = useRef(value);
    const onChangeRef = useRef(onChange);
    const draftRef = useRef(draft);
    onChangeRef.current = onChange;
    draftRef.current = draft;

    useEffect(() => {
        if (value === lastEmittedRef.current) return;
        lastEmittedRef.current = value;
        setDraft(value);
    }, [value]);

    useEffect(() => {
        const id = window.setTimeout(() => {
            if (draft === lastEmittedRef.current) return;
            lastEmittedRef.current = draft;
            onChangeRef.current(draft || undefined);
        }, SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(id);
    }, [draft]);

    useEffect(
        () => () => {
            const next = draftRef.current;
            if (next === lastEmittedRef.current) return;
            lastEmittedRef.current = next;
            onChangeRef.current(next || undefined);
        },
        [],
    );

    return (
        <TextField name="search" className="w-full">
            <Label>Search</Label>
            <Input
                placeholder="Name, email, company, phone, website"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={disabled}
            />
        </TextField>
    );
}

interface FilterSectionProps {
    title: string;
    description?: string;
    children: ReactNode;
}

function FilterSection({ title, description, children }: FilterSectionProps) {
    const [open, setOpen] = useState(false);

    return (
        <section className="rounded-xl border border-border bg-surface">
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                className={cn(
                    "flex w-full items-center justify-between gap-3 bg-surface-secondary/30 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    open ? "rounded-t-xl border-b border-border/60" : "rounded-xl",
                )}
            >
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                    {description ? (
                        <p className="text-xs text-muted mt-0.5">{description}</p>
                    ) : null}
                </div>
                <ChevronDown
                    className={cn(
                        "size-4 shrink-0 text-muted transition-transform",
                        open && "rotate-180",
                    )}
                />
            </button>
            {open ? (
                <div className="grid gap-4 p-4 sm:grid-cols-2">{children}</div>
            ) : null}
        </section>
    );
}

interface OptionSelectProps {
    label: string;
    value: string;
    options: { id: string; label: string }[];
    onChange: (id: string) => void;
    disabled?: boolean;
}

/** Single-choice select whose first option (id "") means "no filter". */
function OptionSelect({ label, value, options, onChange, disabled }: OptionSelectProps) {
    return (
        <div>
            <Label>{label}</Label>
            <Select
                aria-label={label}
                value={value}
                onChange={(v) => {
                    if (typeof v === "string") onChange(v);
                }}
                isDisabled={disabled}
            >
                <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                    <ListBox>
                        {options.map((opt) => (
                            <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
                                {opt.label}
                                <ListBox.ItemIndicator />
                            </ListBox.Item>
                        ))}
                    </ListBox>
                </Select.Popover>
            </Select>
        </div>
    );
}

interface SwitchRowProps {
    label: string;
    description: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}

function SwitchRow({ label, description, checked, onChange, disabled }: SwitchRowProps) {
    return (
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-surface-secondary/20 px-3 py-2.5 cursor-pointer">
            <div className="min-w-0">
                <div className="text-sm text-foreground">{label}</div>
                <p className="text-xs text-muted">{description}</p>
            </div>
            <Switch
                isSelected={checked}
                onChange={(v) => onChange(typeof v === "boolean" ? v : !checked)}
                isDisabled={disabled}
                aria-label={label}
            >
                <Switch.Control>
                    <Switch.Thumb />
                </Switch.Control>
            </Switch>
        </label>
    );
}
