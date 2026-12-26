export const MESSAGE_PAGE = 50;

export type Channel = {
  name: string;
  /** The channel's latest change. Pass it as `after` to read only what changes later. */
  cursor: number;
  unread: boolean;
};

export type Message = {
  id: number;
  channel: string;
  threadId: number | null;
  author: string;
  agent: string | null;
  /** Empty once the message is deleted. */
  body: string;
  replyCount: number;
  createdAt: string;
  deletedAt: string | null;
};
