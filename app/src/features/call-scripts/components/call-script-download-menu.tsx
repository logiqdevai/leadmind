import { useState } from "react";
import { Button, Dropdown, Spinner } from "@heroui/react";
import { Download, FileText, FileType, Hash } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import type { CallScript } from "../interfaces/call-script.interface";
import { downloadCallScript, type CallScriptExportFormat } from "../utils/call-script-export";

interface CallScriptDownloadMenuProps {
    script: CallScript;
    /** When given, placeholders are filled with this contact's details. */
    contact?: { name?: string | null; company?: string | null } | null;
    className?: string;
}

const FORMATS: { id: CallScriptExportFormat; label: string; icon: typeof FileText }[] = [
    { id: "pdf", label: "PDF", icon: FileText },
    { id: "docx", label: "Word (.docx)", icon: FileType },
    { id: "markdown", label: "Markdown (.md)", icon: Hash },
];

export function CallScriptDownloadMenu({ script, contact, className }: CallScriptDownloadMenuProps) {
    const [pending, setPending] = useState(false);

    const handleDownload = async (format: CallScriptExportFormat) => {
        setPending(true);
        try {
            await downloadCallScript(script, format, contact);
        } catch (error) {
            toast({
                title: "Could not download script",
                description: error instanceof Error ? error.message : undefined,
                variant: "error",
                duration: 3000,
            });
        } finally {
            setPending(false);
        }
    };

    return (
        <Dropdown>
            <Dropdown.Trigger>
                <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className={className}
                    aria-label="Download script"
                    isDisabled={pending}
                >
                    {pending ? <Spinner size="sm" /> : <Download className="size-3.5" />}
                </Button>
            </Dropdown.Trigger>
            <Dropdown.Popover placement="bottom end">
                <Dropdown.Menu
                    aria-label="Download format"
                    onAction={(key) => void handleDownload(String(key) as CallScriptExportFormat)}
                >
                    {FORMATS.map(({ id, label, icon: Icon }) => (
                        <Dropdown.Item key={id} id={id} textValue={label}>
                            <Icon className="size-4" />
                            {label}
                        </Dropdown.Item>
                    ))}
                </Dropdown.Menu>
            </Dropdown.Popover>
        </Dropdown>
    );
}
