import type { Answered, Message } from "../../src/message.ts";

const GROUP_MS = 5 * 60 * 1000;

const POLL_MS = 5_000;
const QUIET_POLL_MS = 30_000;
/** Only the tab title's unread count needs a hidden page to keep asking. */
const HIDDEN_POLL_MS = 60_000;
const QUIET_AFTER_MS = 2 * 60 * 1000;
/** A signal can get lost, so a connected page still asks now and then. */
const CONNECTED_POLL_MS = 5 * 60 * 1000;
/** Lets a hidden page answer several signals with one request. */
const HIDDEN_NEWS_MS = 15_000;

/** Whether nobody has touched the page or written in its channel for a while. */
export function isQuiet(sinceActiveMs: number): boolean {
  return sinceActiveMs >= QUIET_AFTER_MS;
}

/** How long to wait before asking for changes again. Every request counts towards the free plan, even a cached one. */
export function pollDelay(isVisible: boolean, sinceActiveMs: number, isConnected: boolean): number {
  if (isConnected) return CONNECTED_POLL_MS;
  if (!isVisible) return HIDDEN_POLL_MS;
  return isQuiet(sinceActiveMs) ? QUIET_POLL_MS : POLL_MS;
}

/** How long to wait before asking for what a signal announced. */
export function newsDelay(isVisible: boolean): number {
  return isVisible ? 0 : HIDDEN_NEWS_MS;
}

export type Messages = ReadonlyMap<number, Message>;

export type Entry = {
  message: Message;
  /** The day to announce above the message, when it is the first of that day. */
  startsDay: boolean;
  startsNew: boolean;
  /** Whether the message follows closely enough on the same writer's last one to share its name. */
  isGrouped: boolean;
  /** Whether to say how many messages answer it. A single one right below speaks for itself. */
  showsAnswers: boolean;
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
    const answered = message.replyTo && merged.get(message.replyTo.id);
    if (answered) merged.set(answered.id, { ...answered, answerCount: message.replyTo!.answerCount });
  }
  return merged;
}

/** What to show of a message that is being answered. A quote that is not in it any more is left out. */
export function answeredBy({ id, author, agent, body }: Message, quote: string | null = null): Answered {
  return { id, author, agent, start: body, quote: quote !== null && body.includes(quote) ? quote : null };
}

/** Leads to the message itself, in its thread when it has one. */
export function messagePath({ id, channel, threadId }: Pick<Message, "id" | "channel" | "threadId">): string {
  return `/channels/${encodeURIComponent(channel)}${threadId === null ? "" : `/${threadId}`}?message=${id}`;
}

/** The viewer's newest message that they typed themselves, which is the only kind they can edit. */
export function lastEditable(messages: Message[], viewer: string): Message | undefined {
  return messages.findLast((message) => canEdit(message, viewer));
}

export function canEdit({ author, agent, handoff, decisionId, knownIssueId, deletedAt }: Message, viewer: string): boolean {
  const isTyped = agent === null && handoff === null && decisionId === null && knownIssueId === null;
  return author === viewer && isTyped && !deletedAt;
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
      !message.replyTo &&
      previous.author === message.author &&
      previous.agent === message.agent &&
      Date.parse(message.createdAt) - Date.parse(previous.createdAt) < GROUP_MS;
    const isAnsweredNext = messages[index + 1]?.replyTo?.id === message.id;
    const showsAnswers = message.answerCount > (isAnsweredNext ? 1 : 0);
    return { message, startsDay, startsNew, isGrouped, showsAnswers };
  });
}

/** Arranges the replies only. A line already separates them from `start`, so the first one always shows its name. */
export function arrangeThread(start: Message, replies: Message[], viewer: string, readThrough: number): Entry[] {
  return arrange([start, ...replies], viewer, readThrough)
    .slice(1)
    .map((entry, index) => (index === 0 ? { ...entry, isGrouped: false } : entry));
}

function isSameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/** What to tell an agent that is not listening, so that it reads a thread. */
export function threadPrompt(channel: string, thread: number): string {
  return `Read a thread on Shed: call read_messages with channel "${channel}" and thread ${thread}. Then tell me what is new and what you would do next.`;
}
