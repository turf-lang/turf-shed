import type { Handoff } from "./handoff.ts";

export const MESSAGE_PAGE = 50;
/** Per channel, so the list stays short enough to read. */
export const PIN_LIMIT = 50;

export type Channel = {
  name: string;
  /** The channel's latest change. Pass it as `after` to read only what changes later. */
  cursor: number;
  unread: boolean;
  /** 0 when the viewer has never read the channel. */
  lastReadId: number;
};

/** What a message shows of the handoff it announces. */
export type AnnouncedHandoff = Pick<Handoff, "id" | "repo" | "branch" | "next">;

export type Message = {
  id: number;
  channel: string;
  threadId: number | null;
  author: string;
  agent: string | null;
  /** Empty once the message is deleted. */
  body: string;
  handoff: AnnouncedHandoff | null;
  /** For a reply, the count and time are those of the thread it belongs to. */
  replyCount: number;
  lastReplyAt: string | null;
  createdAt: string;
  editedAt: string | null;
  pinnedAt: string | null;
  pinnedBy: string | null;
  deletedAt: string | null;
};
