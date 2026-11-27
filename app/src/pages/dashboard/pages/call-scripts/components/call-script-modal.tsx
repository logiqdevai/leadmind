import { useRef, useState } from "react";
import { Button, Checkbox, FieldError, Input, Label, Modal } from "@heroui/react";
import { Plus } from "lucide-react";
import { ActionButtonWithPending } from "@/components/ui/action-button-with-pending";
import { RichTextEditor, type RichTextEditorHandle } from "@/components/ui/rich-text-editor";
import { isEmailHtmlEmpty } from "@/lib/sanitize-html";
import type { CallScript } from "@/features/call-scripts/interfaces/call-script.interface";
import { useCreateCallScript, useUpdateCallScript } from "@/features/call-scripts/hooks/use-call-scripts";
import {
    CALL_SCRIPT_PLACEHOLDERS,
    placeholderToken,
} from "@/features/call-scripts/utils/call-script-placeholders";

interface CallScriptModalProps {
    /** Edits this script when set; creates a new one otherwise. */
    script: CallScript | null;
    onOpenChange: (open: boolean) => void;
}

/** Mount only while open (keyed per script) so the form starts from the script's current values. */
export function CallScriptModal({ script, onOpenChange }: CallScriptModalProps) {
    const createMut = useCreateCallScript();
    const updateMut = useUpdateCallScript();
    const editorRef = useRef<RichTextEditorHandle>(null);
    const [name, setName] = useState(script?.name ?? "");
    const [content, setContent] = useState(script?.content ?? "");
    const [isDefault, setIsDefault] = useState(script?.is_default ?? false);
    const [submitted, setSubmitted] = useState(false);

    const nameError = submitted && !name.trim() ? "Give the script a name." : null;
    const contentError = submitted && isEmailHtmlEmpty(content) ? "Write the script." : null;
    const pending = createMut.isPending || updateMut.isPending;

    const handleSave = () => {
        setSubmitted(true);
        if (!name.trim() || isEmailHtmlEmpty(content)) return;
        const payload = { name: name.trim(), content, is_default: isDefault };
        const close = { onSuccess: () => onOpenChange(false) };
        if (script) updateMut.mutate({ uuid: script.uuid, payload }, close);
        else createMut.mutate(payload, close);
    };

    return (
        <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
            <Modal.Container size="lg">
                <Modal.Dialog className="flex max-h-[90vh] flex-col sm:max-w-3xl">
                    <Modal.CloseTrigger />
                    <Modal.Header>
                        <Modal.Heading>{script ? "Edit call script" : "New call script"}</Modal.Heading>
                    </Modal.Header>
                    <Modal.Body className="flex-1 space-y-5 overflow-y-auto">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="call-script-name">Name</Label>
                            <Input
                                id="call-script-name"
                                placeholder="e.g. Cold call - clinics"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                            {nameError ? <FieldError>{nameError}</FieldError> : null}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label>Script</Label>
                                <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[11px] text-muted">Insert:</span>
                                    {CALL_SCRIPT_PLACEHOLDERS.map((p) => (
                                        <Button
                                            key={p.key}
                                            size="sm"
                                            variant="tertiary"
                                            className="h-7 px-2 text-[12px]"
                                            isDisabled={pending}
                                            onPress={() => editorRef.current?.insertHtml(placeholderToken(p.key))}
                                        >
                                            <Plus className="size-3" />
                                            {p.label}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                            <RichTextEditor
                                ref={editorRef}
                                value={content}
                                onChange={setContent}
                                disabled={pending}
                                aria-label="Call script"
                                placeholder="Hi {{contact.first_name}}, this is … from … - do you have a minute?"
                            />
                            <p className="text-[11px] text-muted">
                                Placeholders are filled with the contact's details during a call; first and last name
                                come from the contact's name.
                            </p>
                            {contentError ? <FieldError>{contentError}</FieldError> : null}
                        </div>

                        <Checkbox isSelected={isDefault} onChange={setIsDefault} isDisabled={pending}>
                            <Checkbox.Control>
                                <Checkbox.Indicator />
                            </Checkbox.Control>
                            <span className="text-sm text-foreground">
                                Default script - opened automatically in call mode
                            </span>
                        </Checkbox>
                    </Modal.Body>
                    <Modal.Footer className="shrink-0 justify-end gap-2">
                        <Button size="sm" variant="tertiary" onPress={() => onOpenChange(false)}>
                            Cancel
                        </Button>
                        <ActionButtonWithPending
                            size="sm"
                            variant="secondary"
                            isDisabled={pending}
                            isPending={pending}
                            onPress={handleSave}
                        >
                            {script ? "Save changes" : "Create script"}
                        </ActionButtonWithPending>
                    </Modal.Footer>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}
