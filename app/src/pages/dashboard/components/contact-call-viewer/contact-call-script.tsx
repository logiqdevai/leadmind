import { useMemo, useState, type FC } from "react";
import { ListBox, Select } from "@heroui/react";
import { ScrollText, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useCallScripts } from "@/features/call-scripts/hooks/use-call-scripts";
import { CallScriptDownloadMenu } from "@/features/call-scripts/components/call-script-download-menu";
import {
    CALL_SCRIPT_CONTENT_CLASS,
    renderCallScript,
} from "@/features/call-scripts/utils/call-script-placeholders";
import type { Contact } from "@/features/contacts/interfaces/contact.interface";
import { Routes } from "@/routes/routes";

/** Remembers the picked script while moving between contacts in one calling session. */
const SELECTED_SCRIPT_KEY = "call-mode.script";

function readSelected(): string | null {
    try {
        return window.sessionStorage.getItem(SELECTED_SCRIPT_KEY);
    } catch {
        return null;
    }
}

function writeSelected(uuid: string) {
    try {
        window.sessionStorage.setItem(SELECTED_SCRIPT_KEY, uuid);
    } catch {
        // Storage unavailable; the pick just won't carry over to the next contact.
    }
}

export const ContactCallScript: FC<{ contact: Contact }> = ({ contact }) => {
    const { data: scripts, isLoading } = useCallScripts();
    const [picked, setPicked] = useState<string | null>(readSelected);

    // A remembered pick wins if it still exists; otherwise the default (or the first script).
    const selected = useMemo(() => {
        if (!scripts?.length) return null;
        return (
            scripts.find((s) => s.uuid === picked) ??
            scripts.find((s) => s.is_default) ??
            scripts[0]
        );
    }, [scripts, picked]);

    const html = useMemo(
        () => (selected ? renderCallScript(selected.content, contact) : ""),
        [selected, contact],
    );

    if (isLoading) {
        return (
            <div className="flex animate-pulse flex-col gap-3">
                <div className="h-9 w-64 rounded-lg bg-surface-secondary" />
                <div className="h-40 rounded-xl bg-surface-secondary" />
            </div>
        );
    }

    if (!scripts?.length || !selected) {
        return (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface-secondary/30 p-8 text-center">
                <ScrollText className="size-5 text-muted" />
                <p className="text-sm text-muted">No call scripts yet.</p>
                <Link to={Routes.dashboard.call_scripts} className="text-sm text-accent hover:underline">
                    Create a script
                </Link>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
                <Select
                    aria-label="Call script"
                    className="min-w-0 flex-1 sm:max-w-xs"
                    selectedKey={selected.uuid}
                    onSelectionChange={(key) => {
                        if (key == null) return;
                        const uuid = String(key);
                        setPicked(uuid);
                        writeSelected(uuid);
                    }}
                >
                    <Select.Trigger className="h-9 text-[13px]">
                        <Select.Value className="min-w-0 truncate" />
                        <Select.Indicator />
                    </Select.Trigger>
                    <Select.Popover className="min-w-[var(--trigger-width)]">
                        <ListBox>
                            {scripts.map((s) => (
                                <ListBox.Item key={s.uuid} id={s.uuid} textValue={s.name} className="gap-2">
                                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                                    {s.is_default ? <span className="shrink-0 text-[11px] text-muted">Default</span> : null}
                                    <ListBox.ItemIndicator className="shrink-0" />
                                </ListBox.Item>
                            ))}
                        </ListBox>
                    </Select.Popover>
                </Select>
                <CallScriptDownloadMenu script={selected} contact={contact} />
                <Link
                    to={Routes.dashboard.call_scripts}
                    className="inline-flex shrink-0 items-center gap-1 text-[12px] text-muted hover:text-accent"
                    title="Manage call scripts"
                >
                    <Settings2 className="size-3.5" />
                    <span className="hidden sm:inline">Manage</span>
                </Link>
            </div>

            <article
                className={`${CALL_SCRIPT_CONTENT_CLASS} rounded-xl border border-border bg-surface p-4`}
                dangerouslySetInnerHTML={{ __html: html }}
            />
        </div>
    );
};
