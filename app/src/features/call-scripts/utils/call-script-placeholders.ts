import { sanitizeEmailHtml } from "@/lib/sanitize-html";

/** Contact placeholders a call script can use; same `contact.` namespace as booking emails. */
export const CALL_SCRIPT_PLACEHOLDERS = [
    { key: "contact.first_name", label: "First name" },
    { key: "contact.last_name", label: "Last name" },
    { key: "contact.company", label: "Company" },
] as const;

export type CallScriptPlaceholderKey = (typeof CALL_SCRIPT_PLACEHOLDERS)[number]["key"];

export const placeholderToken = (key: CallScriptPlaceholderKey) => `{{${key}}}`;

const PLACEHOLDER_PATTERN = /\{\{\s*(contact\.(?:first_name|last_name|company))\s*\}\}/g;

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Contacts store one `name`; the first word is the first name and the rest the last name. */
export function contactPlaceholderValues(contact: {
    name?: string | null;
    company?: string | null;
}): Record<CallScriptPlaceholderKey, string> {
    const [first = "", ...rest] = (contact.name ?? "").trim().split(/\s+/).filter(Boolean);
    return {
        "contact.first_name": first,
        "contact.last_name": rest.join(" "),
        "contact.company": contact.company?.trim() ?? "",
    };
}

/**
 * Fills the placeholders and returns sanitized HTML ready to render. Without a contact (the editor
 * preview) or when a value is missing, the placeholder shows as a highlighted label instead, so the
 * caller sees there's a gap to fill in by ear.
 */
export function renderCallScript(
    html: string,
    contact?: { name?: string | null; company?: string | null } | null,
): string {
    const values = contact ? contactPlaceholderValues(contact) : null;
    // Sanitize the stored HTML first; the substituted markup below is ours and its values are escaped.
    return sanitizeEmailHtml(html).replace(PLACEHOLDER_PATTERN, (_, key: CallScriptPlaceholderKey) => {
        const value = values?.[key];
        if (value) return `<strong>${escapeHtml(value)}</strong>`;
        const label = CALL_SCRIPT_PLACEHOLDERS.find((p) => p.key === key)?.label ?? key;
        return `<mark>[${escapeHtml(label)}]</mark>`;
    });
}

/** Read-only styles matching the rich-text editor's content area. */
export const CALL_SCRIPT_CONTENT_CLASS =
    "text-sm leading-relaxed text-foreground " +
    "[&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 " +
    "[&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1.5 " +
    "[&_h1]:text-xl [&_h1]:font-semibold [&_h1]:my-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:my-2 " +
    "[&_h3]:text-base [&_h3]:font-semibold [&_h3]:my-2 " +
    "[&_a]:text-accent [&_a]:underline [&_strong]:font-semibold [&_em]:italic [&_u]:underline " +
    "[&_mark]:rounded [&_mark]:bg-warning/20 [&_mark]:px-1 [&_mark]:text-foreground";
