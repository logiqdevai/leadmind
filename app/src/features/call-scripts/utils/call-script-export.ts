import { downloadBlob } from "@/lib/download-file";
import type { CallScript } from "../interfaces/call-script.interface";
import { renderCallScript } from "./call-script-placeholders";

export type CallScriptExportFormat = "markdown" | "pdf" | "docx";

/* ------------------------------------------------------------------------------------------------
 * Script HTML -> a small block/run model that all three writers share. The editor only produces
 * headings, paragraphs, lists (possibly nested) and inline bold/italic/underline/links/line breaks.
 * --------------------------------------------------------------------------------------------- */

interface Run {
    text: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    href?: string;
}

interface Block {
    kind: "h1" | "h2" | "h3" | "p" | "li";
    runs: Run[];
    /** List items only. */
    ordered?: boolean;
    /** 1-based position within its list (ordered items). */
    index?: number;
    depth?: number;
    /** Distinguishes separate ordered lists so each restarts at 1. */
    listId?: number;
}

type Style = Omit<Run, "text">;

function collectRuns(node: Node, style: Style, out: Run[]) {
    if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent ?? "").replace(/\s+/g, " ");
        if (text) out.push({ text, ...style });
        return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "br") {
        out.push({ text: "\n", ...style });
        return;
    }
    if (tag === "ul" || tag === "ol") return; // nested lists become their own blocks
    const next: Style = { ...style };
    if (tag === "strong" || tag === "b") next.bold = true;
    if (tag === "em" || tag === "i") next.italic = true;
    if (tag === "u") next.underline = true;
    if (tag === "a") next.href = node.getAttribute("href") ?? undefined;
    node.childNodes.forEach((child) => collectRuns(child, next, out));
}

function trimRuns(runs: Run[]): Run[] {
    const out = runs.filter((r) => r.text !== "");
    if (out.length) {
        out[0] = { ...out[0], text: out[0].text.replace(/^ +/, "") };
        const last = out.length - 1;
        out[last] = { ...out[last], text: out[last].text.replace(/ +$/, "") };
    }
    return out.filter((r) => r.text !== "");
}

function parseScriptHtml(html: string): Block[] {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    const blocks: Block[] = [];
    let listCounter = 0;

    const walkList = (list: HTMLElement, depth: number) => {
        const ordered = list.tagName.toLowerCase() === "ol";
        const listId = ++listCounter;
        let index = 0;
        list.childNodes.forEach((li) => {
            if (!(li instanceof HTMLElement) || li.tagName.toLowerCase() !== "li") return;
            index++;
            const runs: Run[] = [];
            const nested: HTMLElement[] = [];
            li.childNodes.forEach((child) => {
                if (child instanceof HTMLElement && /^(ul|ol)$/i.test(child.tagName)) nested.push(child);
                else {
                    // Tiptap wraps item text in <p>; separate multiple paragraphs with a line break.
                    if (runs.length && child instanceof HTMLElement && child.tagName.toLowerCase() === "p") {
                        runs.push({ text: "\n" });
                    }
                    collectRuns(child, {}, runs);
                }
            });
            blocks.push({ kind: "li", runs: trimRuns(runs), ordered, index, depth, listId });
            nested.forEach((n) => walkList(n, depth + 1));
        });
    };

    doc.body.childNodes.forEach((node) => {
        if (node instanceof HTMLElement) {
            const tag = node.tagName.toLowerCase();
            if (tag === "ul" || tag === "ol") return walkList(node, 0);
            const runs: Run[] = [];
            collectRuns(node, {}, runs);
            const kind = tag === "h1" || tag === "h2" || tag === "h3" ? tag : "p";
            blocks.push({ kind, runs: trimRuns(runs) });
        } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
            blocks.push({ kind: "p", runs: [{ text: node.textContent.trim() }] });
        }
    });
    return blocks;
}

/* ------------------------------------------------------------------------------------------------
 * Markdown
 * --------------------------------------------------------------------------------------------- */

const escapeMd = (text: string) => text.replace(/([\\`*_[\]#])/g, "\\$1");

function runToMarkdown(run: Run): string {
    if (run.text === "\n") return "  \n";
    // Emphasis markers must hug the text, so surrounding spaces move outside them.
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text)!;
    if (!core) return run.text;
    let text = escapeMd(core);
    if (run.italic) text = `_${text}_`;
    if (run.bold) text = `**${text}**`;
    if (run.underline) text = `<u>${text}</u>`;
    if (run.href) text = `[${text}](${run.href})`;
    return `${lead}${text}${trail}`;
}

function toMarkdown(title: string, blocks: Block[]): string {
    const lines: string[] = [`# ${escapeMd(title)}`, ""];
    blocks.forEach((block, i) => {
        const text = block.runs.map(runToMarkdown).join("");
        if (block.kind === "li") {
            const indent = "   ".repeat(block.depth ?? 0);
            lines.push(`${indent}${block.ordered ? `${block.index}.` : "-"} ${text.replace(/\n/g, `\n${indent}   `)}`);
            if (blocks[i + 1]?.kind !== "li") lines.push("");
            return;
        }
        // Headings in the script sit one level below the title.
        const prefix = block.kind === "h1" ? "## " : block.kind === "h2" ? "### " : block.kind === "h3" ? "#### " : "";
        lines.push(`${prefix}${text}`, "");
    });
    return `${lines.join("\n").trim()}\n`;
}

/* ------------------------------------------------------------------------------------------------
 * DOCX
 * --------------------------------------------------------------------------------------------- */

async function toDocx(title: string, blocks: Block[]): Promise<Blob> {
    const { AlignmentType, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun } =
        await import("docx");

    const children = (runs: Run[]) =>
        runs.map((run) => {
            if (run.text === "\n") return new TextRun({ text: "", break: 1 });
            const textRun = new TextRun({
                text: run.text,
                bold: run.bold,
                italics: run.italic,
                underline: run.underline || run.href ? {} : undefined,
                style: run.href ? "Hyperlink" : undefined,
            });
            return run.href ? new ExternalHyperlink({ link: run.href, children: [textRun] }) : textRun;
        });

    const heading = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3 } as const;

    const paragraphs = [
        new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
        ...blocks.map((block) => {
            if (block.kind === "li") {
                const level = Math.min(block.depth ?? 0, 8);
                return new Paragraph({
                    children: children(block.runs),
                    ...(block.ordered
                        ? { numbering: { reference: "script-numbering", level, instance: block.listId } }
                        : { bullet: { level } }),
                });
            }
            return new Paragraph({
                children: children(block.runs),
                ...(block.kind !== "p" && { heading: heading[block.kind] }),
                spacing: { after: 120 },
            });
        }),
    ];

    const doc = new Document({
        creator: "Leadmind",
        title,
        numbering: {
            config: [
                {
                    reference: "script-numbering",
                    levels: Array.from({ length: 9 }, (_, level) => ({
                        level,
                        format: LevelFormat.DECIMAL,
                        text: `%${level + 1}.`,
                        alignment: AlignmentType.START,
                        style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
                    })),
                },
            ],
        },
        sections: [{ children: paragraphs }],
    });
    return Packer.toBlob(doc);
}

/* ------------------------------------------------------------------------------------------------
 * PDF - jsPDF's built-in fonts have no Greek, so DejaVu Sans is embedded, loading only the
 * variants the script actually uses.
 * --------------------------------------------------------------------------------------------- */

type FontStyle = "normal" | "bold" | "italic" | "bolditalic";

const FONT_FILES: Record<FontStyle, () => Promise<{ default: string }>> = {
    normal: () => import("dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url"),
    bold: () => import("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url"),
    italic: () => import("dejavu-fonts-ttf/ttf/DejaVuSans-Oblique.ttf?url"),
    bolditalic: () => import("dejavu-fonts-ttf/ttf/DejaVuSans-BoldOblique.ttf?url"),
};

async function fontBase64(style: FontStyle): Promise<string> {
    const { default: url } = await FONT_FILES[style]();
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

const fontStyleOf = (run: Style, forceBold = false): FontStyle => {
    const bold = forceBold || !!run.bold;
    return bold && run.italic ? "bolditalic" : bold ? "bold" : run.italic ? "italic" : "normal";
};

const PDF_SIZES = { h1: 17, h2: 14, h3: 12, p: 11, li: 11 } as const;

async function toPdf(title: string, blocks: Block[]): Promise<Blob> {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });

    const needed = new Set<FontStyle>(["bold"]); // title
    blocks.forEach((b) => b.runs.forEach((r) => needed.add(fontStyleOf(r, b.kind !== "p" && b.kind !== "li"))));
    if (blocks.some((b) => b.kind === "p" || b.kind === "li")) needed.add("normal");
    await Promise.all(
        [...needed].map(async (style) => {
            const file = `DejaVuSans-${style}.ttf`;
            doc.addFileToVFS(file, await fontBase64(style));
            doc.addFont(file, "DejaVu", style);
        }),
    );

    const margin = 56;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const maxX = pageWidth - margin;
    let y = margin;

    const ensureRoom = (height: number) => {
        if (y + height > pageHeight - margin) {
            doc.addPage();
            y = margin;
        }
    };

    /** Lays out runs word by word, wrapping at the right margin; returns nothing, advances `y`. */
    const writeRuns = (runs: Run[], size: number, left: number, forceBold: boolean) => {
        const lineHeight = size * 1.45;
        let x = left;
        ensureRoom(lineHeight);
        let baseline = y + size;

        const newLine = () => {
            y += lineHeight;
            ensureRoom(lineHeight);
            baseline = y + size;
            x = left;
        };

        for (const run of runs) {
            if (run.text === "\n") {
                newLine();
                continue;
            }
            doc.setFont("DejaVu", fontStyleOf(run, forceBold));
            doc.setFontSize(size);
            doc.setTextColor(run.href ? "#2563eb" : "#111111");
            for (const token of run.text.split(/(\s+)/)) {
                if (!token) continue;
                const isSpace = /^\s+$/.test(token);
                if (isSpace && x === left) continue; // no leading spaces on a wrapped line
                const width = doc.getTextWidth(isSpace ? " " : token);
                if (!isSpace && x + width > maxX && x > left) newLine();
                if (!isSpace) {
                    doc.text(token, x, baseline);
                    if (run.underline || run.href) {
                        doc.setDrawColor(run.href ? "#2563eb" : "#111111");
                        doc.setLineWidth(0.5);
                        doc.line(x, baseline + 1.5, x + width, baseline + 1.5);
                    }
                    if (run.href) doc.link(x, baseline - size, width, size * 1.2, { url: run.href });
                }
                x += width;
            }
        }
        y += lineHeight;
    };

    writeRuns([{ text: title }], 20, margin, true);
    y += 10;

    blocks.forEach((block, i) => {
        const size = PDF_SIZES[block.kind];
        if (block.kind === "li") {
            const indent = margin + 18 * ((block.depth ?? 0) + 1);
            const marker = block.ordered ? `${block.index}.` : "•";
            doc.setFont("DejaVu", "normal");
            doc.setFontSize(size);
            doc.setTextColor("#111111");
            ensureRoom(size * 1.45);
            doc.text(marker, indent - 4 - doc.getTextWidth(marker), y + size);
            writeRuns(block.runs, size, indent, false);
            if (blocks[i + 1]?.kind !== "li") y += 6;
            return;
        }
        const isHeading = block.kind !== "p";
        if (isHeading) y += 6;
        if (block.runs.length) writeRuns(block.runs, size, margin, isHeading);
        else y += size; // empty paragraph = blank line
        y += isHeading ? 2 : 6;
    });

    return doc.output("blob");
}

/* ------------------------------------------------------------------------------------------------ */

function exportFilename(script: CallScript, contactName: string | null | undefined, ext: string): string {
    const base = [script.name, contactName?.trim()].filter(Boolean).join(" - ");
    const safe = base.replace(/[\\:*?"<>|/]+/g, "").trim().replace(/\s+/g, "-") || "call-script";
    return `${safe}.${ext}`;
}

/**
 * Downloads the script. With a contact the placeholders are filled in; without one they're shown as
 * `[First name]`-style labels, matching the in-app preview.
 */
export async function downloadCallScript(
    script: CallScript,
    format: CallScriptExportFormat,
    contact?: { name?: string | null; company?: string | null } | null,
): Promise<void> {
    // <mark> labels from the preview become plain text; filled values stay bold.
    const html = renderCallScript(script.content, contact).replace(/<\/?mark>/g, "");
    const blocks = parseScriptHtml(html);
    const name = contact?.name;

    if (format === "markdown") {
        const blob = new Blob([toMarkdown(script.name, blocks)], { type: "text/markdown;charset=utf-8" });
        return downloadBlob(blob, exportFilename(script, name, "md"));
    }
    if (format === "docx") return downloadBlob(await toDocx(script.name, blocks), exportFilename(script, name, "docx"));
    return downloadBlob(await toPdf(script.name, blocks), exportFilename(script, name, "pdf"));
}
