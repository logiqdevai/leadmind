import { useEffect, useRef, type FC } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "@heroui/react";
import { cn } from "@/lib/utils";
import { CALL_NOTE_STATUS_LABELS } from "@/features/contacts/constants/call-note-status.constants";
import { useMyCallsToday } from "@/features/calls/hooks/use-calls";
import { contactsQueryKeys, useContact } from "@/features/contacts/hooks/use-contacts";
import { getContact } from "@/features/contacts/services/contacts.service";
import { ContactStackViewerToolbar } from "../contact-stack-viewer/contact-stack-viewer-toolbar";
import { useContactStackNavigation } from "../contact-stack-viewer/use-contact-stack-navigation";
import type { ContactStackViewerProps } from "../contact-stack-viewer/types";
import { ContactCallView } from "./contact-call-view";

/** Pinned above the scrolling body so who you're calling stays visible. */
const ContactIdentityHeader: FC<{ contactUuid: string }> = ({ contactUuid }) => {
    const { data: contact } = useContact(contactUuid);
    if (!contact) return null;
    const name = contact.name?.trim() || "Unnamed contact";
    const space = name.indexOf(" ");
    const first = space === -1 ? name : name.slice(0, space);
    const last = space === -1 ? "" : name.slice(space + 1).trim();
    const company = contact.company?.trim();
    return (
        <div className="shrink-0 border-b border-separator bg-surface px-4 py-2 sm:px-6">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h2 className="text-base font-semibold leading-snug text-foreground break-words">
                    {first}
                    {last ? ` ${last}` : ""}
                </h2>
                {company ? <span className="text-sm text-muted break-words">{company}</span> : null}
            </div>
        </div>
    );
};

export const ContactCallViewerModal: FC<ContactStackViewerProps> = ({
    isOpen,
    onOpenChange,
    contactUuids,
    listUuid,
    activeUuid,
    currentIndex,
    onIndexChange,
    totalCount,
    globalOffset = 0,
    onRequestNextPage,
    onRequestPrevPage,
    hasNextPage = false,
    hasPrevPage = false,
}) => {
    const queryClient = useQueryClient();
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const callsToday = useMyCallsToday(isOpen);

    const { navigation, goPrev, goNext } = useContactStackNavigation({
        contactUuids,
        currentIndex,
        onIndexChange,
        totalCount,
        globalOffset,
        onRequestNextPage,
        onRequestPrevPage,
        hasNextPage,
        hasPrevPage,
    });

    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            const isPrev = event.key === "ArrowUp" || event.key === "ArrowLeft";
            const isNext = event.key === "ArrowDown" || event.key === "ArrowRight";
            if (!isPrev && !isNext) return;

            // Arrow keys belong to whatever the user is typing in or interacting with:
            // notes, selects, and any nested modal (log activity, reminders).
            const target = event.target as HTMLElement | null;
            if (target?.closest("input, textarea, select, [contenteditable], [role='listbox'], [role='menu']")) return;
            const targetDialog = target?.closest("[role='dialog']");
            if (targetDialog && targetDialog !== bodyRef.current?.closest("[role='dialog']")) return;

            event.preventDefault();
            if (isPrev) goPrev();
            else goNext();
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [goNext, goPrev, isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const prefetchUuid = contactUuids[currentIndex + 1] ?? contactUuids[currentIndex - 1];
        if (!prefetchUuid) return;

        void queryClient.prefetchQuery({
            queryKey: contactsQueryKeys.detail(prefetchUuid),
            queryFn: () => getContact(prefetchUuid),
        });
    }, [contactUuids, currentIndex, isOpen, queryClient]);

    const handleClose = () => onOpenChange(false);

    return (
        <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
            <Modal.Container scroll="inside">
                <Modal.Dialog
                    className={cn(
                        "w-full sm:max-w-2xl max-h-[92dvh]",
                        "flex flex-col bg-background overflow-hidden p-0",
                    )}
                >
                    {activeUuid ? (
                        <ContactStackViewerToolbar
                            contactUuid={activeUuid}
                            listUuid={listUuid}
                            navigation={navigation}
                            onClose={handleClose}
                            onPrev={goPrev}
                            onNext={goNext}
                        />
                    ) : null}

                    {activeUuid ? <ContactIdentityHeader contactUuid={activeUuid} /> : null}

                    {callsToday ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-separator px-4 py-1.5 text-xs text-muted sm:px-6">
                            <span>
                                Connected calls today:{" "}
                                <span className="font-semibold tabular-nums text-foreground">{callsToday.connected}</span>
                            </span>
                            <span>
                                Talked to owner:{" "}
                                <span className="font-semibold tabular-nums text-foreground">{callsToday.reachedOwner}</span>
                            </span>
                            {callsToday.breakdown.map(({ status, count }) => (
                                <span key={status} className="inline-flex items-center gap-1">
                                    {CALL_NOTE_STATUS_LABELS[status]}
                                    <span className="font-semibold tabular-nums text-foreground">{count}</span>
                                </span>
                            ))}
                        </div>
                    ) : null}

                    <div
                        ref={bodyRef}
                        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 py-4 sm:px-6"
                    >
                        {activeUuid ? (
                            <ContactCallView key={activeUuid} contactUuid={activeUuid} />
                        ) : (
                            <div className="flex min-h-[30vh] items-center justify-center text-sm text-muted">
                                No contacts to display.
                            </div>
                        )}
                    </div>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
};
