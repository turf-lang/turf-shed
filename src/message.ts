export const MESSAGE_PAGE = 50;

export type Channel = {
  name: string;
  /** The channel's latest change. Pass it as `after` to read only what changes later. */
  cursor: number;
  unread: boolean;
  /** 0 when the viewer has never read the channel. */
  lastReadId: number;
};

export type Message = {
  id: number;
  channel: string;
  threadId: number | null;
  author: string;
  agent: string | null;
  /** Empty once the message is deleted. */
  body: string;
  /** For a reply, the count and time are those of the thread it belongs to. */
  replyCount: number;
  lastReplyAt: string | null;
  createdAt: string;
  deletedAt: string | null;
};
