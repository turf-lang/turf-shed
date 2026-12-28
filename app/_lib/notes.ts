import { findMentions, findReferences, type Reference } from "../../src/mentions.ts";

export type Part = { kind: "text" | "code" | "link" | "mention"; text: string };
/** What a text points to, whether or not it exists. */
type ReferencePart = { kind: "reference"; text: string; to: Pick<Reference, "kind" | "id"> };
export type NotePart = Part | ReferencePart | { kind: "strong" | "em"; parts: NotePart[] } | { kind: "named-link"; text: string; href: string };

export type NoteBlock =
  | { kind: "text" | "heading"; parts: NotePart[] }
  | { kind: "code"; text: string; language: string | null }
  | { kind: "list"; start: number | null; items: NoteBlock[][] };

/** Lists inside lists stop here, or one message of only dashes could freeze the page for everyone. */
const MAX_DEPTH = 6;

/** Agents also write more after the language, as in `rust,ignore`. */
const FENCE = /^ {0,3}``` *([\w+#.-]*)[^`]*$/;
const FENCE_END = /^ {0,3}```\s*$/;
const HEADING = /^#{1,6} +(.+)$/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)]) +(\S.*)$/;

/** Reads the Markdown that people and agents write most: headings, lists, fenced code, bold, italics and links. It finds mentions
 * of `names`. The rest stays as typed. */
export function parseNotes(text: string, names: string[] = [], depth = 0): NoteBlock[] {
  const lines = text.split(/\r?\n/);
  const isEnd = lines.map((line) => FENCE_END.test(line));
  const blocks: NoteBlock[] = [];
  let paragraph: string[] = [];

  function endParagraph() {
    if (paragraph.length > 0) blocks.push({ kind: "text", parts: splitNote(paragraph.join("\n"), names) });
    paragraph = [];
  }

  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    const fence = FENCE.exec(line);
    const fenceEnd = fence ? isEnd.indexOf(true, at + 1) : -1;
    const heading = HEADING.exec(line);
    const item = depth < MAX_DEPTH ? ITEM.exec(line) : null;
    if (fenceEnd > at) {
      endParagraph();
      blocks.push({ kind: "code", text: lines.slice(at + 1, fenceEnd).join("\n"), language: fence![1]!.toLowerCase() || null });
      at = fenceEnd;
    } else if (heading) {
      endParagraph();
      blocks.push({ kind: "heading", parts: splitNote(heading[1]!, names) });
    } else if (item) {
      endParagraph();
      const [, indent, marker, first] = item;
      const end = endOfItem(lines, at + 1, indent!.length + 2);
      const inner = lines.slice(at + 1, end).map((other) => dedent(other, indent!.length + marker!.length + 1));
      const content = parseNotes([first, ...inner].join("\n"), names, depth + 1);
      addItem(blocks, /^\d/.test(marker!) ? parseInt(marker!, 10) : null, content);
      at = end - 1;
    } else if (line.trim() === "") {
      endParagraph();
    } else {
      paragraph.push(line);
    }
  }
  endParagraph();
  return blocks;
}

/** The words alone, for places with no room for formatting. */
export function plainText(text: string): string {
  const ofPart = (part: NotePart): string => ("parts" in part ? part.parts.map(ofPart).join("") : part.text);
  const ofBlock = (block: NoteBlock): string => {
    if (block.kind === "code") return block.text;
    if (block.kind === "list") return block.items.map((item) => item.map(ofBlock).join("\n")).join("\n");
    return block.parts.map(ofPart).join("");
  };
  return parseNotes(text).map(ofBlock).join("\n");
}

/** An item goes on while its lines are indented further than its marker. Blank lines count only if more follows. */
function endOfItem(lines: string[], from: number, indent: number): number {
  let end = from;
  for (let at = from; at < lines.length; at++) {
    if (lines[at]!.trim() === "") continue;
    if (lines[at]!.search(/\S/) < indent) break;
    end = at + 1;
  }
  return end;
}

function dedent(line: string, most: number): string {
  return line.slice(Math.min(most, line.length - line.trimStart().length));
}

function addItem(blocks: NoteBlock[], number: number | null, item: NoteBlock[]) {
  const last = blocks.at(-1);
  if (last?.kind === "list" && (last.start === null) === (number === null)) last.items.push(item);
  else blocks.push({ kind: "list", start: number, items: [item] });
}

/** What stands between two marks: any text in one line, with its inline code whole. */
const INNER = "((?:`[^`\\n]+`|[^`\\n])+?)";

// The marks must touch their words from outside, so that paths such as `src/**/*.ts` and names such as `a_b_c` stay whole.
const MARKS = new RegExp(
  [
    "`[^`\\n]+`",
    `(?<![\\p{L}\\p{N}_/*])(\\*{2,3})(?=[^\\s*/])${INNER}(?<=[^\\s*/])\\1(?![\\p{L}\\p{N}_/*])`,
    `(?<![\\p{L}\\p{N}_/*])([*_])(?=[^\\s*_/.])${INNER}(?<=[^\\s*_/])\\3(?![\\p{L}\\p{N}_/*])`,
    "\\[([^\\]\\n]+)\\]\\((https?:\\/\\/[^\\s()<>]+)\\)",
    "https?:\\/\\/[^\\s<>\"`]+",
  ].join("|"),
  "gu",
);

function splitNote(text: string, names: string[]): NotePart[] {
  const split = (piece: string) => splitText(piece).flatMap((part) => markMentions(part, names));
  const parts: NotePart[] = [];
  let end = 0;
  for (const match of text.matchAll(MARKS)) {
    const [whole, boldMark, bold, , italic, name, href] = match;
    const inner = bold ?? italic;
    if (inner === undefined && name === undefined) continue;
    parts.push(...split(text.slice(end, match.index)));
    if (inner === undefined) {
      parts.push({ kind: "named-link", text: name!, href: href! });
    } else {
      const content = splitNote(inner, names);
      if (boldMark === undefined) parts.push({ kind: "em", parts: content });
      else parts.push({ kind: "strong", parts: boldMark.length === 3 ? [{ kind: "em", parts: content }] : content });
    }
    end = match.index + whole.length;
  }
  return [...parts, ...split(text.slice(end))];
}

function splitText(text: string): Part[] {
  const parts: Part[] = [];
  let end = 0;
  for (const match of text.matchAll(/`([^`\n]+)`|https?:\/\/[^\s<>"`]+/g)) {
    const code = match[1];
    const shown = code ?? withoutTrailingPunctuation(match[0]);
    if (match.index > end) parts.push({ kind: "text", text: text.slice(end, match.index) });
    parts.push({ kind: code === undefined ? "link" : "code", text: shown });
    end = match.index + (code === undefined ? shown.length : match[0].length);
  }
  if (end < text.length) parts.push({ kind: "text", text: text.slice(end) });
  return parts;
}

function markMentions(part: Part, names: string[]): (Part | ReferencePart)[] {
  if (part.kind !== "text") return [part];
  const parts: (Part | ReferencePart)[] = [];
  let at = 0;
  const found = [...findMentions(part.text, names), ...findReferences(part.text)].sort((a, b) => a.start - b.start);
  for (const mention of found) {
    const { start, end } = mention;
    if (start < at) continue;
    if (start > at) parts.push({ kind: "text", text: part.text.slice(at, start) });
    const text = part.text.slice(start, end);
    parts.push("id" in mention ? { kind: "reference", text, to: mention } : { kind: "mention", text });
    at = end;
  }
  if (at < part.text.length) parts.push({ kind: "text", text: part.text.slice(at) });
  return parts;
}

function withoutTrailingPunctuation(link: string): string {
  const trimmed = link.replace(/[.,;:!?'*]+$/, "");
  const hasStrayBracket = trimmed.endsWith(")") && !trimmed.includes("(");
  return hasStrayBracket ? withoutTrailingPunctuation(trimmed.slice(0, -1)) : trimmed;
}
