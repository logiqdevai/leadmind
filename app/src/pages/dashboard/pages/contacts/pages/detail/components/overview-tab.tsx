import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Chip, Input, Label, TextArea } from "@heroui/react";
import { ActionButtonWithPending } from "@/components/ui/action-button-with-pending";
import { MultiSelect } from "@/components/ui/multi-select";
import {
    AtSign,
    Briefcase,
    Building2,
    CalendarClock,
    ExternalLink,
    Globe,
    MapPin,
    Pencil,
    Plus,
    Tag,
    X,
} from "lucide-react";
import type { Contact } from "@/features/contacts/interfaces/contact.interface";
import { useUpdateContact } from "@/features/contacts/hooks/use-contacts";
import type { UpdateContactPayload } from "@/features/contacts/interfaces/contact.interface";
import { useFilters } from "@/features/filters/hooks/use-filters";
import { useContactLists } from "@/features/contact-lists/hooks/use-contact-lists";
import type { ContactList } from "@/features/contact-lists/interfaces/contact-list.interface";
import { CopyButton } from "@/components/ui/copy-button";
import { SourceBadge } from "@/components/ui/source-badge";
import { OverviewUrlField } from "@/components/ui/overview-url-field";
import { EnrichmentSnapshotPanel } from "@/components/ui/enrichment-snapshot-panel";
import { SectionCard, Row, ProfileValue } from "@/components/ui/profile-section";
import { GemiLeadSourcePanel } from "@/components/ui/gemi-lead-source-panel";
import { initialsFromName, formatShortDate, normalizeUrl } from "@/lib/profile";
import { EmailValidationChip, StatusChip } from "@/pages/dashboard/pages/leads/components/badges";
import { ContactListFormModal } from "@/pages/dashboard/pages/lists/components/contact-list-form-modal";
import { Routes } from "@/routes/routes";
import { CountryLabel, CountryPicker } from "@/components/ui/country-picker";
import { SearchSelect } from "@/components/ui/search-select";
import { companyTypeOptions } from "@/features/contacts/constants/company-type.constants";
import type { ProfileDraft } from "../types";
import { profileDraftFromContact, profileFieldPatch, sameUuidSet } from "../utils/profile-draft";
import { BounceNotice } from "./bounce-notice";
import { ContactInfosSection } from "./contact-infos-section";
import { MarketingPreferenceNotice } from "./marketing-opt-out-notice";
import { OpeningHoursSection } from "./opening-hours-section";

interface OverviewTabProps {
    contact: Contact;
    onNavigationLockChange?: (locked: boolean) => void;
}

export function OverviewTab({ contact, onNavigationLockChange }: OverviewTabProps) {
    const [editing, setEditing] = useState(false);

    return (
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
            <IdentitySidebar contact={contact} />
            <div className="flex-1 min-w-0">
                {editing ? (
                    <EditForm
                        contact={contact}
                        onDone={() => {
                            setEditing(false);
                            onNavigationLockChange?.(false);
                        }}
                    />
                ) : (
                    <DetailPanel
                        contact={contact}
                        onEdit={() => {
                            setEditing(true);
                            onNavigationLockChange?.(true);
                        }}
                    />
                )}
            </div>
        </div>
    );
}

function IdentitySidebar({ contact }: { contact: Contact }) {
    const websiteHref = contact.website?.trim() ? normalizeUrl(contact.website.trim()) : undefined;
    const googleMapsHref = contact.google_maps_url?.trim() || undefined;
    const linkedinHref = contact.linkedin_url?.trim() || undefined;
    const hasLinks = !!(linkedinHref || websiteHref || googleMapsHref);

    return (
        <aside className="flex flex-col gap-5 lg:w-56 lg:shrink-0 lg:border-r lg:border-border/50 lg:pr-8">
            {/* Avatar + identity */}
            <div className="flex flex-col gap-4">
                <div
                    className="flex size-[4.5rem] items-center justify-center rounded-2xl bg-linear-to-br from-accent/25 to-accent/5 text-xl font-semibold tracking-tight text-accent-foreground ring-2 ring-accent/20 ring-offset-2 ring-offset-[var(--background)]"
                    aria-hidden
                >
                    {initialsFromName(contact.name)}
                </div>

                <div className="space-y-0.5">
                    <h2 className="text-xl font-semibold tracking-tight text-foreground leading-snug">
                        {contact.name?.trim() || "Unnamed contact"}
                    </h2>
                    {contact.title?.trim() ? (
                        <p className="text-sm text-muted">{contact.title.trim()}</p>
                    ) : null}
                    {contact.company?.trim() ? (
                        <p className="flex items-center gap-1.5 pt-0.5 text-sm text-foreground/70">
                            <Building2 className="size-3.5 shrink-0 text-muted" strokeWidth={2} aria-hidden />
                            {contact.company.trim()}
                        </p>
                    ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <StatusChip status={contact.status} />
                    <SourceBadge source={contact.lead.source_type} />
                </div>

                {contact.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                        {contact.tags.map((tag) => (
                            <Chip key={tag} size="sm" variant="soft">
                                <Chip.Label>{tag}</Chip.Label>
                            </Chip>
                        ))}
                    </div>
                ) : null}
            </div>

            <div className="border-t border-border/50" />

            {/* Quick links */}
            <div className="flex flex-col gap-0.5">
                {hasLinks ? (
                    <>
                        {linkedinHref ? (
                            <a
                                href={linkedinHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm text-muted transition-colors hover:bg-surface-secondary/80 hover:text-foreground"
                            >
                                <ExternalLink className="size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden />
                                LinkedIn
                            </a>
                        ) : null}
                        {websiteHref ? (
                            <a
                                href={websiteHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm text-muted transition-colors hover:bg-surface-secondary/80 hover:text-foreground"
                            >
                                <Globe className="size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden />
                                Website
                            </a>
                        ) : null}
                        {googleMapsHref ? (
                            <a
                                href={googleMapsHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm text-muted transition-colors hover:bg-surface-secondary/80 hover:text-foreground"
                            >
                                <MapPin className="size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden />
                                Google Maps
                            </a>
                        ) : null}
                    </>
                ) : (
                    <p className="px-2 text-xs italic text-muted/50">No links on file.</p>
                )}
            </div>

            <div className="border-t border-border/50" />

            {/* Timestamps */}
            <div className="flex flex-col gap-1.5 text-xs text-muted/60">
                <span className="flex items-center gap-1.5">
                    <CalendarClock className="size-3.5 shrink-0 opacity-60" strokeWidth={2} aria-hidden />
                    Added {formatShortDate(contact.created_at)}
                </span>
                <span className="pl-5">Updated {formatShortDate(contact.updated_at)}</span>
            </div>
        </aside>
    );
}

function DetailPanel({ contact, onEdit }: { contact: Contact; onEdit: () => void }) {
    const { data: filters = [] } = useFilters();
    const filterName = useMemo(
        () =>
            contact.filter?.name ??
            filters.find((f) => f.uuid === contact.filter_uuid)?.name ??
            null,
        [contact.filter?.name, contact.filter_uuid, filters],
    );

    const websiteHref = contact.website?.trim() ? normalizeUrl(contact.website.trim()) : undefined;
    const googleMapsHref = contact.google_maps_url?.trim() || undefined;
    const linkedinHref = contact.linkedin_url?.trim() || undefined;

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button size="sm" variant="secondary" onPress={onEdit}>
                    <Pencil className="size-3.5" />
                    Edit
                </Button>
            </div>

            <EnrichmentSnapshotPanel
                summary={contact.enrichment_summary ?? contact.lead.enrichment_summary}
                metadata={contact.enrichment_metadata ?? contact.lead.enrichment_metadata}
                hideWhenEmpty
            />

            <ContactInfosSection
                contactUuid={contact.uuid}
                infos={contact.contact_infos ?? []}
            />

            <SectionCard title="Contact" icon={AtSign}>
                <Row label="Email">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <ProfileValue
                                value={contact.email}
                                href={contact.email?.trim() ? `mailto:${contact.email.trim()}` : undefined}
                            />
                            {contact.email?.trim() ? (
                                <>
                                    <CopyButton value={contact.email.trim()} label="email" />
                                    <EmailValidationChip
                                        status={contact.email_validation_status}
                                        reason={contact.email_validation_reason}
                                    />
                                </>
                            ) : null}
                        </div>
                        <MarketingPreferenceNotice
                            contactUuid={contact.uuid}
                            unsubscribedAt={contact.unsubscribed_at}
                        />
                        <BounceNotice
                            contactUuid={contact.uuid}
                            bouncedAt={contact.bounced_at}
                            bounceReason={contact.bounce_reason}
                        />
                    </div>
                </Row>
                <Row label="Phone">
                    <CopyableValue
                        value={contact.phone}
                        href={contact.phone?.trim() ? `tel:${contact.phone.trim()}` : undefined}
                        label="phone"
                    />
                </Row>
            </SectionCard>

            <OpeningHoursSection contactUuid={contact.uuid} hours={contact.opening_hours} />

            <SectionCard title="Professional" icon={Briefcase}>
                <Row label="Title">
                    <ProfileValue value={contact.title} />
                </Row>
                <Row label="Company">
                    <ProfileValue value={contact.company} />
                </Row>
                <Row label="Company type">
                    <ProfileValue value={contact.company_type} />
                </Row>
                <Row label="Industry">
                    <ProfileValue value={contact.industry} />
                </Row>
                <Row label="Location">
                    <ProfileValue value={contact.location} />
                </Row>
                <Row label="Country">
                    {contact.country ? <CountryLabel code={contact.country} /> : <ProfileValue value={null} />}
                </Row>
            </SectionCard>

            <SectionCard title="Links & Presence" icon={Globe}>
                <Row label="Website">
                    <CopyableValue value={contact.website} href={websiteHref} label="website" />
                </Row>
                <Row label="Google Maps">
                    <CopyableValue value={contact.google_maps_url} href={googleMapsHref} label="Google Maps link" />
                </Row>
                <Row label="LinkedIn">
                    <CopyableValue value={contact.linkedin_url} href={linkedinHref} label="LinkedIn URL" />
                </Row>
            </SectionCard>

            <SectionCard title="Context" icon={Tag}>
                {filterName ? (
                    <Row label="Primary source filter">
                        <ProfileValue value={filterName} />
                    </Row>
                ) : null}
                {(contact.also_found_by?.length ?? 0) > 0 ? (
                    <Row label="Also found by">
                        <div className="flex flex-wrap gap-1.5">
                            {contact.also_found_by!.map((f) => (
                                <Chip key={f.uuid} size="sm" variant="secondary">
                                    {f.name}
                                </Chip>
                            ))}
                        </div>
                    </Row>
                ) : null}
                {(contact.lists?.length ?? 0) > 0 ? (
                    <Row label="Lists">
                        <div className="flex flex-wrap gap-1.5">
                            {contact.lists!.map((l) => (
                                <Chip key={l.uuid} size="sm" variant="secondary">
                                    {l.title}
                                </Chip>
                            ))}
                        </div>
                    </Row>
                ) : null}
                <Row label="About">
                    <ProfileValue value={contact.description} emptyLabel="No description on file." />
                </Row>
                {contact.notes ? (
                    <Row label="Notes">
                        <ProfileValue value={contact.notes} />
                    </Row>
                ) : null}
            </SectionCard>

            <GemiLeadSourcePanel lead={contact.lead} />
        </div>
    );
}

function CopyableValue({
    value,
    href,
    label,
}: {
    value: string | null | undefined;
    href?: string;
    label: string;
}) {
    const text = value?.trim();
    return (
        <div className="flex items-center gap-2">
            <ProfileValue value={value} href={href} />
            {text ? <CopyButton value={text} label={label} /> : null}
        </div>
    );
}

function EditForm({ contact, onDone }: { contact: Contact; onDone: () => void }) {
    const navigate = useNavigate();
    const updateProfile = useUpdateContact();
    const { data: filters = [] } = useFilters();
    const { data: listsPage, isLoading: listsLoading } = useContactLists({ limit: 100 });
    const allLists = listsPage?.data ?? [];
    const [draft, setDraft] = useState<ProfileDraft>(() => profileDraftFromContact(contact));
    const [createListOpen, setCreateListOpen] = useState(false);

    const filterName = useMemo(
        () =>
            contact.filter?.name ??
            filters.find((f) => f.uuid === contact.filter_uuid)?.name ??
            null,
        [contact.filter?.name, contact.filter_uuid, filters],
    );

    const dirty = useMemo(() => {
        const prev = profileDraftFromContact(contact);
        if (!sameUuidSet(draft.list_uuids, prev.list_uuids)) return true;
        return (Object.keys(prev) as (keyof ProfileDraft)[]).some((k) => {
            if (k === "list_uuids") return false;
            return draft[k].trim() !== prev[k].trim();
        });
    }, [contact, draft]);

    const setField = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) =>
        setDraft((p) => ({ ...p, [key]: value }));

    const handleSave = () => {
        const prev = profileDraftFromContact(contact);
        const payload: UpdateContactPayload = {
            name: profileFieldPatch(draft.name, prev.name),
            email: profileFieldPatch(draft.email, prev.email),
            phone: profileFieldPatch(draft.phone, prev.phone),
            company: profileFieldPatch(draft.company, prev.company),
            website: profileFieldPatch(draft.website, prev.website),
            google_maps_url: profileFieldPatch(draft.google_maps_url, prev.google_maps_url),
            title: profileFieldPatch(draft.title, prev.title),
            location: profileFieldPatch(draft.location, prev.location),
            country: profileFieldPatch(draft.country, prev.country),
            linkedin_url: profileFieldPatch(draft.linkedin_url, prev.linkedin_url),
            industry: profileFieldPatch(draft.industry, prev.industry),
            company_type: profileFieldPatch(draft.company_type, prev.company_type),
            description: profileFieldPatch(draft.description, prev.description),
        };
        if (!sameUuidSet(draft.list_uuids, prev.list_uuids)) {
            payload.list_uuids = draft.list_uuids;
        }
        updateProfile.mutate(
            { uuid: contact.uuid, payload },
            {
                onSuccess: (updated) => {
                    onDone();
                    if (updated.uuid !== contact.uuid) {
                        navigate(
                            Routes.dashboard.contacts_detail.replace(":uuid", updated.uuid),
                        );
                    }
                },
            },
        );
    };

    return (
        <>
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Edit contact</h3>
                <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" onPress={onDone} isDisabled={updateProfile.isPending}>
                        <X className="size-3.5" />
                        Cancel
                    </Button>
                    <ActionButtonWithPending
                        size="sm"
                        isDisabled={!dirty || updateProfile.isPending}
                        isPending={updateProfile.isPending}
                        onPress={handleSave}
                    >
                        Save changes
                    </ActionButtonWithPending>
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                {filterName ? (
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label>Primary source filter</Label>
                        <p className="rounded-lg border border-border bg-surface-secondary/50 px-3 py-2 text-sm text-foreground">
                            {filterName}
                        </p>
                        <p className="text-xs text-muted">
                            Set by the scrape that found this contact. Cannot be changed.
                        </p>
                    </div>
                ) : null}
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label>Lists</Label>
                    <MultiSelect
                        aria-label="Lists"
                        placeholder={
                            listsLoading
                                ? "Loading lists…"
                                : allLists.length === 0
                                  ? "No lists yet"
                                  : "Select lists"
                        }
                        searchPlaceholder="Search lists…"
                        disabled={listsLoading || allLists.length === 0}
                        options={[...allLists]
                            .toSorted((a, b) => a.title.localeCompare(b.title))
                            .map((l) => ({ value: l.uuid, label: l.title }))}
                        value={draft.list_uuids}
                        onChange={(next) => setField("list_uuids", next)}
                    />
                    <button
                        type="button"
                        className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
                        onClick={() => setCreateListOpen(true)}
                    >
                        <Plus className="size-3" />
                        Create list
                    </button>
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="pf-name">Name</Label>
                    <Input id="pf-name" placeholder="Full name" value={draft.name} onChange={(e) => setField("name", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-company">Company</Label>
                    <Input id="pf-company" placeholder="Acme Inc." value={draft.company} onChange={(e) => setField("company", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-email">Email</Label>
                    <Input id="pf-email" type="email" placeholder="name@company.com" value={draft.email} onChange={(e) => setField("email", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-phone">Phone</Label>
                    <Input id="pf-phone" placeholder="+1 555 0100" value={draft.phone} onChange={(e) => setField("phone", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-title">Title</Label>
                    <Input id="pf-title" placeholder="Head of Sales" value={draft.title} onChange={(e) => setField("title", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-location">Location</Label>
                    <Input id="pf-location" placeholder="City, Country" value={draft.location} onChange={(e) => setField("location", e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                    <CountryPicker
                        label="Country"
                        value={draft.country || null}
                        onChange={(code) => setField("country", code ?? "")}
                        clearLabel="None"
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label>Company type</Label>
                    <SearchSelect
                        aria-label="Company type"
                        emptyLabel="None"
                        placeholder="Select a type"
                        searchPlaceholder="Search types…"
                        options={companyTypeOptions(draft.company_type)}
                        value={draft.company_type}
                        onChange={(v) => setField("company_type", v)}
                        fullWidth
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pf-industry">Industry</Label>
                    <Input id="pf-industry" placeholder="Software" value={draft.industry} onChange={(e) => setField("industry", e.target.value)} />
                </div>
                <OverviewUrlField
                    id="pf-website"
                    label="Website"
                    value={draft.website}
                    onChange={(e) => setField("website", e.target.value)}
                    placeholder="https://example.com"
                    Icon={Globe}
                    openAriaLabel="Open website in new tab"
                />
                <OverviewUrlField
                    id="pf-google-maps"
                    label="Google Maps"
                    value={draft.google_maps_url}
                    onChange={(e) => setField("google_maps_url", e.target.value)}
                    placeholder="https://maps.google.com/…"
                    Icon={MapPin}
                    openAriaLabel="Open Google Maps listing in new tab"
                />
                <OverviewUrlField
                    id="pf-linkedin"
                    label="LinkedIn"
                    value={draft.linkedin_url}
                    onChange={(e) => setField("linkedin_url", e.target.value)}
                    placeholder="https://linkedin.com/in/…"
                    Icon={ExternalLink}
                    openAriaLabel="Open LinkedIn profile in new tab"
                />
            </div>
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="pf-description">Description</Label>
                <TextArea
                    id="pf-description"
                    rows={4}
                    placeholder="Short summary or notes about this contact…"
                    value={draft.description}
                    onChange={(e) => setField("description", e.target.value)}
                />
            </div>
        </div>
        <ContactListFormModal
            isOpen={createListOpen}
            onOpenChange={setCreateListOpen}
            onCreated={(list: ContactList) => {
                setDraft((prev) =>
                    prev.list_uuids.includes(list.uuid)
                        ? prev
                        : { ...prev, list_uuids: [...prev.list_uuids, list.uuid] },
                );
            }}
        />
        </>
    );
}
