import type { ReactNode } from "react";
import { Button, Modal } from "@heroui/react";
import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { CallLogRow } from "@/features/calls/interfaces/call.interface";
import { Routes } from "@/routes/routes";
import {
    CALL_DIRECTION_LABELS,
    formatCallDate,
    getCallDetails,
    getCallUserLabel,
} from "../utils/calls.utils";
import { CallNoteStatusChip, CallOutcomeChip } from "./calls-table";

interface CallDetailModalProps {
    call: CallLogRow | null;
    canDelete: boolean;
    onOpenChange: (open: boolean) => void;
    onEdit: (call: CallLogRow) => void;
    onDelete: (call: CallLogRow) => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</span>
            <div className="text-sm text-foreground">{children}</div>
        </div>
    );
}

export function CallDetailModal({ call, canDelete, onOpenChange, onEdit, onDelete }: CallDetailModalProps) {
    const details = call ? getCallDetails(call) : null;

    return (
        <Modal.Backdrop isOpen={!!call} onOpenChange={onOpenChange}>
            <Modal.Container>
                <Modal.Dialog className="sm:max-w-lg">
                    <Modal.CloseTrigger />
                    {call && details ? (
                        <>
                            <Modal.Header>
                                <Modal.Heading className="flex min-w-0 flex-col gap-0.5">
                                    <span className="truncate">{call.contact.name ?? "Unnamed contact"}</span>
                                    <span className="truncate text-xs font-normal text-muted">
                                        {[call.contact.phone, call.contact.email].filter(Boolean).join(" · ") || "No contact details"}
                                    </span>
                                </Modal.Heading>
                            </Modal.Header>
                            <Modal.Body className="space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <Field label="Outcome">
                                        <CallOutcomeChip call={call} />
                                    </Field>
                                    <Field label="Status">
                                        <CallNoteStatusChip call={call} />
                                    </Field>
                                    <Field label="Direction">
                                        {details.direction ? CALL_DIRECTION_LABELS[details.direction] : "—"}
                                    </Field>
                                    <Field label="Reached owner">{details.reachedOwner ? "Yes" : "No"}</Field>
                                    <Field label="Duration">
                                        {details.durationMinutes != null ? `${details.durationMinutes} min` : "—"}
                                    </Field>
                                    <Field label="When">{formatCallDate(details.occurredAt)}</Field>
                                    <Field label="Called by">{getCallUserLabel(call)}</Field>
                                    <Field label="Logged">{formatCallDate(call.created_at)}</Field>
                                </div>
                                <Field label="Notes">
                                    {call.content ? (
                                        <p className="whitespace-pre-wrap rounded-lg bg-surface-secondary/50 p-3 text-sm">
                                            {call.content}
                                        </p>
                                    ) : (
                                        <span className="text-muted">No notes</span>
                                    )}
                                </Field>
                            </Modal.Body>
                            <Modal.Footer className="flex-wrap justify-between gap-2">
                                <Link
                                    to={Routes.dashboard.contacts_detail.replace(":uuid", call.contact.uuid)}
                                    className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
                                >
                                    <ExternalLink className="size-3.5" />
                                    Open contact
                                </Link>
                                <div className="flex gap-2">
                                    {canDelete ? (
                                        <Button size="sm" variant="danger-soft" onPress={() => onDelete(call)}>
                                            <Trash2 className="size-3.5" />
                                            Delete
                                        </Button>
                                    ) : null}
                                    <Button size="sm" variant="secondary" onPress={() => onEdit(call)}>
                                        <Pencil className="size-3.5" />
                                        Edit
                                    </Button>
                                </div>
                            </Modal.Footer>
                        </>
                    ) : null}
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}
