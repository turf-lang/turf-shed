import { type Part, splitText } from "./chat.ts";

export type NotePart = Part | { kind: "strong"; parts: Part[] } | { kind: "named-link"; text: string; href: string };

export type NoteBlock =
  | { kind: "text" | "heading"; parts: NotePart[] }
  | { kind: "code"; text: string }
  | { kind: "list"; start: number | null; items: NoteBlock[][] };

const FENCE = /^ {0,3}```/;
const HEADING = /^#{1,6} +(.+)$/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)]) +(\S.*)$/;

/** Reads the Markdown that agents write most: headings, lists, fenced code, bold and links. The rest stays as typed. */
export function parseNotes(text: string): NoteBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: NoteBlock[] = [];
  let paragraph: string[] = [];

  function endParagraph() {
    if (paragraph.length > 0) blocks.push({ kind: "text", parts: splitNote(paragraph.join("\n")) });
    paragraph = [];
  }

  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    const fenceEnd = FENCE.test(line) ? lines.findIndex((other, i) => i > at && /^ {0,3}```\s*$/.test(other)) : -1;
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (fenceEnd > at) {
      endParagraph();
      blocks.push({ kind: "code", text: lines.slice(at + 1, fenceEnd).join("\n") });
      at = fenceEnd;
    } else if (heading) {
      endParagraph();
      blocks.push({ kind: "heading", parts: splitNote(heading[1]!) });
    } else if (item) {
      endParagraph();
      const [, indent, marker, first] = item;
      const end = endOfItem(lines, at + 1, indent!.length + 2);
      const inner = lines.slice(at + 1, end).map((other) => dedent(other, indent!.length + marker!.length + 1));
      addItem(blocks, /^\d/.test(marker!) ? parseInt(marker!, 10) : null, parseNotes([first, ...inner].join("\n")));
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
  const ofPart = (part: NotePart) => (part.kind === "strong" ? part.parts.map((inner) => inner.text).join("") : part.text);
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

// The marks around bold must touch its words from outside, so that paths such as `src/**/*.ts` stay whole.
const MARKS =
  /`[^`\n]+`|(?<![\w/*])\*\*(?=[^\s*/])([^\n]+?)(?<=[^\s*/])\*\*(?![\w/*])|\[([^\]\n]+)\]\((https?:\/\/[^\s()<>]+)\)/g;

function splitNote(text: string): NotePart[] {
  const parts: NotePart[] = [];
  let end = 0;
  for (const match of text.matchAll(MARKS)) {
    const [whole, strong, name, href] = match;
    if (strong === undefined && name === undefined) continue;
    parts.push(...splitText(text.slice(end, match.index)));
    if (strong !== undefined) parts.push({ kind: "strong", parts: splitText(strong) });
    else parts.push({ kind: "named-link", text: name!, href: href! });
    end = match.index + whole.length;
  }
  return [...parts, ...splitText(text.slice(end))];
}
