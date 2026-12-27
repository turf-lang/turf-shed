/** The kind of thing that changed. Every change can also show in chat, except to "people", which are the statuses. */
export type Topic = "messages" | "decisions" | "known-issues" | "handoffs" | "people";

/** Where someone types. `thread` is null in the channel itself. */
export type Typing = { channel: string; thread: number | null; isTyping: boolean };

/** What a page tells the others. The server adds the name, so nobody can type as someone else. */
export type Notice = { typing: Typing };

/** What an open page receives. It never holds what was written, because a connection can outlive a login. */
export type Signal = { changed: Topic } | { typing: Typing & { name: string } };

/** What a page sends to keep its connection open, and the answer, which does not wake the server. */
export const PING = "ping";
export const PONG = "pong";
