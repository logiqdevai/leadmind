import { useState, type FC, type SyntheticEvent } from "react";
import { Bell } from "lucide-react";
import { ReminderFormModal } from "@/components/reminders";
import { useReminders } from "@/features/reminders/hooks/use-reminders";

interface ContactReminderChipProps {
    contactUuid: string;
    count: number;
    nextReminderAt?: string | null;
}

/** Fetches only once opened, then shows the contact's next pending reminder in the reminder modal. */
const ReminderDetailsModal: FC<{ contactUuid: string; onClose: () => void }> = ({ contactUuid, onClose }) => {
    const { data } = useReminders({ contact_uuid: contactUuid, status: "PENDING", sort: "closest", limit: 1 });
    const reminder = data?.data[0];
    if (!reminder) return null;
    return (
        <ReminderFormModal
            contactUuid={contactUuid}
            isOpen
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
            editing={reminder}
        />
    );
};

export const ContactReminderChip: FC<ContactReminderChipProps> = ({ contactUuid, count, nextReminderAt }) => {
    const [open, setOpen] = useState(false);
    const title = nextReminderAt ? `Next reminder ${new Date(nextReminderAt).toLocaleString()}` : undefined;

    // Table rows select on pointer-down, and portal events (the modal) bubble through the React
    // tree to the row, so both are stopped here - otherwise the chip only toggles row selection.
    const stop = (e: SyntheticEvent) => e.stopPropagation();

    return (
        <span onPointerDown={stop} onClick={stop} onKeyDown={stop} className="inline-flex">
            <button
                type="button"
                title={title}
                aria-label={`Open reminder${count > 1 ? "s" : ""}`}
                onClick={() => setOpen(true)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent transition-colors hover:bg-accent/20"
            >
                <Bell className="size-3" />
                Reminder{count > 1 ? ` ×${count}` : ""}
            </button>
            {open ? <ReminderDetailsModal contactUuid={contactUuid} onClose={() => setOpen(false)} /> : null}
        </span>
    );
};
