import { useState } from "react";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus, ScrollText, Star, Trash2 } from "lucide-react";
import { useDashboardNavbarTitle } from "@/components/providers/dashboard-navbar-provider";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { CallScript } from "@/features/call-scripts/interfaces/call-script.interface";
import {
    useCallScripts,
    useDeleteCallScript,
    useSetDefaultCallScript,
} from "@/features/call-scripts/hooks/use-call-scripts";
import {
    CALL_SCRIPT_CONTENT_CLASS,
    renderCallScript,
} from "@/features/call-scripts/utils/call-script-placeholders";
import { CallScriptDownloadMenu } from "@/features/call-scripts/components/call-script-download-menu";
import { ContactsToolbar } from "@/pages/dashboard/pages/contacts/components/contacts-toolbar";
import { cn } from "@/lib/utils";
import { CallScriptModal } from "./components/call-script-modal";

export default function CallScriptsPage() {
    useDashboardNavbarTitle("Call scripts");
    const { data: scripts, isLoading } = useCallScripts();
    const setDefault = useSetDefaultCallScript();
    const deleteMut = useDeleteCallScript();

    const [editor, setEditor] = useState<{ open: boolean; script: CallScript | null }>({ open: false, script: null });
    const [deleting, setDeleting] = useState<CallScript | null>(null);

    const openNew = () => setEditor({ open: true, script: null });
    const count = scripts?.length ?? 0;

    return (
        <div className="flex h-full min-h-0 flex-col gap-3">
            <ContactsToolbar
                title="Call scripts"
                meta={isLoading ? undefined : `${count} script${count === 1 ? "" : "s"}`}
                actions={
                    <Button size="sm" variant="secondary" onPress={openNew}>
                        <Plus className="size-3.5" />
                        New script
                    </Button>
                }
            />

            {isLoading ? (
                <div className="grid animate-pulse gap-3 md:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="h-40 rounded-xl bg-surface-secondary" />
                    ))}
                </div>
            ) : count === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-surface-secondary/30 p-10 text-center">
                    <ScrollText className="size-6 text-muted" />
                    <div>
                        <p className="text-sm font-medium text-foreground">No call scripts yet</p>
                        <p className="mt-1 text-sm text-muted">
                            Write what to say on calls, with the contact's name and company filled in automatically.
                        </p>
                    </div>
                    <Button size="sm" variant="secondary" onPress={openNew}>
                        <Plus className="size-3.5" />
                        New script
                    </Button>
                </div>
            ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                    {scripts!.map((script) => (
                        <li
                            key={script.uuid}
                            className={cn(
                                "flex min-w-0 flex-col gap-3 rounded-xl border bg-surface p-4",
                                script.is_default ? "border-accent/50" : "border-border",
                            )}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <button
                                    type="button"
                                    className="min-w-0 text-left"
                                    onClick={() => setEditor({ open: true, script })}
                                >
                                    <h3 className="truncate text-sm font-semibold text-foreground hover:text-accent">
                                        {script.name}
                                    </h3>
                                    <p className="text-[11px] text-muted">
                                        Updated {new Date(script.updated_at).toLocaleDateString()}
                                    </p>
                                </button>
                                {script.is_default ? (
                                    <Chip size="sm" variant="soft" color="accent" className="shrink-0">
                                        <Star className="size-3 fill-current" />
                                        Default
                                    </Chip>
                                ) : null}
                            </div>

                            <div
                                className={cn(CALL_SCRIPT_CONTENT_CLASS, "line-clamp-5 text-foreground/80")}
                                dangerouslySetInnerHTML={{ __html: renderCallScript(script.content) }}
                            />

                            <div className="mt-auto flex flex-wrap items-center justify-end gap-1 border-t border-border pt-2">
                                <CallScriptDownloadMenu script={script} className="mr-auto h-7 w-7" />
                                {!script.is_default ? (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2 text-[12px]"
                                        isDisabled={setDefault.isPending}
                                        onPress={() => setDefault.mutate(script.uuid)}
                                    >
                                        <Star className="size-3.5" />
                                        Make default
                                    </Button>
                                ) : null}
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[12px]"
                                    onPress={() => setEditor({ open: true, script })}
                                >
                                    <Pencil className="size-3.5" />
                                    Edit
                                </Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[12px] text-danger"
                                    onPress={() => setDeleting(script)}
                                >
                                    <Trash2 className="size-3.5" />
                                    Delete
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {editor.open ? (
                <CallScriptModal
                    key={editor.script?.uuid ?? "new"}
                    script={editor.script}
                    onOpenChange={(open) => !open && setEditor({ open: false, script: null })}
                />
            ) : null}

            <ConfirmDialog
                isOpen={!!deleting}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Delete this script?"
                description={
                    deleting
                        ? `"${deleting.name}" will be deleted.${deleting.is_default && count > 1 ? " The oldest remaining script becomes the default." : ""}`
                        : undefined
                }
                confirmLabel="Delete script"
                variant="danger"
                isPending={deleteMut.isPending}
                onConfirm={async () => {
                    if (!deleting) return;
                    await deleteMut.mutateAsync(deleting.uuid);
                    setDeleting(null);
                }}
            />
        </div>
    );
}
