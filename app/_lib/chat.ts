import { findMentions } from "../../src/mentions.ts";
import type { Message } from "../../src/message.ts";

const GROUP_MS = 5 * 60 * 1000;

export type Messages = ReadonlyMap<number, Message>;

export type Entry = {
  message: Message;
  /** The day to announce above the message, when it is the first of that day. */
  startsDay: boolean;
  startsNew: boolean;
  /** Whether the message follows closely enough on the same writer's last one to share its name. */
  isGrouped: boolean;
};

/** Later news wins, except that a slow answer never brings back a deleted message or an older text. */
export function mergeMessages(known: Messages, incoming: Message[]): Messages {
  const merged = new Map(known);
  for (const message of incoming) {
    const before = merged.get(message.id);
    const isOutdated = before?.deletedAt || (before?.editedAt ?? "") > (message.editedAt ?? "");
    if (isOutdated && !message.deletedAt) continue;
    merged.set(message.id, message);

    const start = message.threadId === null ? undefined : merged.get(message.threadId);
    if (start) merged.set(start.id, { ...start, replyCount: message.replyCount, lastReplyAt: message.lastReplyAt });
  }
  return merged;
}

/** The viewer's newest message that they typed themselves, which is the only kind they can edit. */
export function lastEditable(messages: Message[], viewer: string): Message | undefined {
  return messages.findLast((message) => canEdit(message, viewer));
}

export function canEdit({ author, agent, handoff, deletedAt }: Message, viewer: string): boolean {
  return author === viewer && agent === null && handoff === null && !deletedAt;
}

/** The channel's own messages when `thread` is null, or one thread's replies, from `oldestId` on. */
export function selectMessages(messages: Messages, thread: number | null, oldestId: number): Message[] {
  return [...messages.values()]
    .filter((message) => message.threadId === thread && message.id >= oldestId)
    .sort((a, b) => a.id - b.id);
}

export function newestId(messages: Messages): number {
  return Math.max(0, ...messages.keys());
}

/** `readThrough` is the last message the viewer had seen, or 0 to mark nothing as new. */
export function arrange(messages: Message[], viewer: string, readThrough: number): Entry[] {
  const isNews = (message: Message) =>
    readThrough > 0 && message.id > readThrough && !message.deletedAt && !(message.author === viewer && !message.agent);
  const firstNew = messages.find(isNews);

  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const startsDay = !previous || !isSameDay(previous.createdAt, message.createdAt);
    const startsNew = message === firstNew;
    const isGrouped =
      !startsDay &&
      !startsNew &&
      previous.author === message.author &&
      previous.agent === message.agent &&
      Date.parse(message.createdAt) - Date.parse(previous.createdAt) < GROUP_MS;
    return { message, startsDay, startsNew, isGrouped };
  });
}

/** Arranges the replies only. A line already separates them from `start`, so the first one always shows its name. */
export function arrangeThread(start: Message, replies: Message[], viewer: string, readThrough: number): Entry[] {
  return arrange([start, ...replies], viewer, readThrough)
    .slice(1)
    .map((entry, index) => (index === 0 ? { ...entry, isGrouped: false } : entry));
}

export type Part = { kind: "text" | "code" | "link" | "mention"; text: string };
export type Block = { kind: "code"; text: string } | { kind: "text"; parts: Part[] };

/** Finds fenced code, inline code, links and mentions of `names`. Everything else stays as it was typed. */
export function parseBody(body: string, names: string[] = []): Block[] {
  const blocks: Block[] = [];
  const addText = (text: string) => text.trim() && blocks.push({ kind: "text", parts: splitText(text).flatMap((part) => markMentions(part, names)) });
  let end = 0;
  for (const match of body.matchAll(/^```[^`\n]*\n([\s\S]*?)\n?```[ \t]*$/gm)) {
    addText(body.slice(end, match.index).replace(/\n$/, ""));
    blocks.push({ kind: "code", text: match[1]! });
    end = match.index + match[0].length;
  }
  const rest = body.slice(end);
  addText(end > 0 ? rest.replace(/^\n/, "") : rest);
  return blocks;
}

export function splitText(text: string): Part[] {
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

function markMentions(part: Part, names: string[]): Part[] {
  if (part.kind !== "text") return [part];
  const parts: Part[] = [];
  let at = 0;
  for (const { start, end } of findMentions(part.text, names)) {
    if (start > at) parts.push({ kind: "text", text: part.text.slice(at, start) });
    parts.push({ kind: "mention", text: part.text.slice(start, end) });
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

function isSameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}
