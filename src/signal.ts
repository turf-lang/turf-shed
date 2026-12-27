/** The kind of thing that changed. Every change can also show in chat. */
export type Topic = "messages" | "decisions" | "known-issues" | "handoffs";

/** What an open page receives. It says nothing of what was written, because a connection can outlive a login. */
export type Signal = { changed: Topic };

/** What a page sends to keep its connection open, and the answer, which does not wake the server. */
export const PING = "ping";
export const PONG = "pong";
