/** The kind of thing that changed. Every change can also show in chat, except to "people", which are the profiles. */
export type Topic = "messages" | "decisions" | "known-issues" | "handoffs" | "updates" | "people";

/** Where someone types. `thread` is null in the channel itself. */
export type Typing = { channel: string; thread: number | null; isTyping: boolean };

/** What a page tells the server: who types, which it passes on under the name of the login, or whether someone is using it. */
export type Notice = { typing: Typing } | { isInUse: boolean };

/** A page that is still being used says so again before this has passed. */
export const IN_USE_MS = 90_000;

/** What an open page receives. It never holds what was written, because a connection can outlive a login. */
export type Signal = { changed: Topic } | { typing: Typing & { name: string } };

/** What a page sends to keep its connection open, and the answer, which does not wake the server. */
export const PING = "ping";
export const PONG = "pong";
