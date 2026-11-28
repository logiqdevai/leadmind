import { useMemo, type FC } from "react";
import { ListBox, Select } from "@heroui/react";
import { Bell } from "lucide-react";
import { useIntegrations } from "@/features/integrations/hooks/use-integrations";
import { listReadyEmailAccounts } from "@/features/integrations/utils/email-provider-utils";
import { useCurrentOrganisation, useUpdateOrganisation } from "@/features/organisations/hooks/use-organisations";

const NONE = "__none__";

interface BookingNotificationEmailCardProps {
    canManage: boolean;
}

/** Where booking alerts for the organiser are sent; chosen from the organisation's email integration addresses. */
export const BookingNotificationEmailCard: FC<BookingNotificationEmailCardProps> = ({ canManage }) => {
    const { data: organisation } = useCurrentOrganisation();
    const { data: integrations } = useIntegrations();
    const update = useUpdateOrganisation(organisation?.uuid ?? "");

    const current = organisation?.booking_notification_email ?? null;

    const options = useMemo(() => {
        const addresses = new Map<string, string>();
        for (const row of listReadyEmailAccounts(integrations)) {
            if (!row.fromEmail) continue;
            addresses.set(row.fromEmail.toLowerCase(), row.fromEmail);
        }
        // Keep an address that is set but no longer offered by an integration (e.g. set through the API).
        if (current && !addresses.has(current.toLowerCase())) addresses.set(current.toLowerCase(), current);
        return [...addresses.values()].sort((a, b) => a.localeCompare(b));
    }, [integrations, current]);

    if (!organisation) return null;

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface px-4 py-3">
            <div className="flex min-w-0 items-start gap-3">
                <Bell className="mt-0.5 size-4 shrink-0 text-muted" />
                <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-foreground">Booking notification email</p>
                    <p className="text-xs text-muted">
                        New, rescheduled and cancelled booking alerts for your team go here.
                        {current ? "" : " None selected: no booking emails are sent to your team."}
                    </p>
                </div>
            </div>
            <Select
                aria-label="Booking notification email"
                placeholder="No notification email"
                className="w-full sm:w-72"
                isDisabled={!canManage || update.isPending}
                value={current ?? NONE}
                onChange={(key) =>
                    update.mutate({ booking_notification_email: key == null || String(key) === NONE ? null : String(key) })
                }
            >
                <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                    <ListBox>
                        <ListBox.Item id={NONE} textValue="No notification email">
                            No notification email
                            <ListBox.ItemIndicator />
                        </ListBox.Item>
                        {options.map((email) => (
                            <ListBox.Item key={email} id={email} textValue={email}>
                                {email}
                                <ListBox.ItemIndicator />
                            </ListBox.Item>
                        ))}
                    </ListBox>
                </Select.Popover>
            </Select>
        </div>
    );
};
