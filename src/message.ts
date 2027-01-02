import type { ThreadDecision } from "./decision.ts";
import type { Handoff } from "./handoff.ts";
import type { MessageImage } from "./image.ts";
import type { ThreadKnownIssue } from "./known-issue.ts";
import type { Redaction } from "./leak.ts";

export const MESSAGE_PAGE = 50;
/** Per channel, so the list stays short enough to read. */
export const PIN_LIMIT = 50;
export const QUOTE_LIMIT = 300;

/** In the order they are shown. The database allows the same ones. */
export const REACTIONS = ["like", "dislike", "love", "funny"] as const;
export type ReactionKind = (typeof REACTIONS)[number];

/** Everyone who reacted to a message in the same way, the earliest first. */
export type Reaction = { kind: ReactionKind; by: string[] };

export type Channel = {
  name: string;
  /** They still lead to it. */
  earlierNames: string[];
  /** The channel's latest change. Pass it as `after` to read only what changes later. */
  cursor: number;
  unread: boolean;
  /** 0 when the viewer has never read the channel. */
  lastReadId: number;
  /** The newest unread message that mentions the viewer or answers them, or 0. */
  mentionId: number;
  /** How many lines of the viewer's news are new here. It stops counting at 100 of each kind. */
  newsCount: number;
};

/** What a message shows of a published handoff. */
export type MessageHandoff = Pick<Handoff, "id" | "repo" | "branch" | "next" | "state"> & { number: number };

/** What a reply shows of the message it answers, as that message is now. */
export type Answered = {
  id: number;
  author: string;
  agent: string | null;
  /** How its text begins. Empty once it is deleted. */
  start: string;
  /** The words of it that the reply is about, as they are now. */
  quote: string | null;
};

export type Message = Redaction & {
  id: number;
  channel: string;
  threadId: number | null;
  /** The message it answers, which is in the same thread, or in the channel too. */
  replyTo: (Answered & Pick<Message, "answerCount">) | null;
  author: string;
  agent: string | null;
  /** Empty once the message is deleted. */
  body: string;
  /** In the order they were added. */
  images: MessageImage[];
  /** Whether nobody typed the body. It then only names the images, for places that show text. */
  isOnlyImages: boolean;
  /** The handoff it announces. */
  handoff: MessageHandoff | null;
  /** The decision this post is about, when it only says what happened to one. */
  decisionId: number | null;
  /** For the message that started a thread, the decisions that came out of it, oldest first. */
  decisions: ThreadDecision[];
  /** The known issue this post is about, when it only says what happened to one. */
  knownIssueId: number | null;
  /** For the message that started a thread, the known issues that came out of it, oldest first. */
  knownIssues: ThreadKnownIssue[];
  /** The names of the members it mentions. */
  mentions: string[];
  /** The agents it mentions, as `@Claude via alice`. */
  mentionedAgents: { name: string; owner: string }[];
  /** The decision it points to with `@decision:12`. A message points to one decision, known issue or handoff at
   * most. */
  mentionedDecision: ThreadDecision | null;
  /** The known issue it points to with `@issue:7`. */
  mentionedKnownIssue: ThreadKnownIssue | null;
  /** The handoff it points to with `@handoff:12`. */
  mentionedHandoff: MessageHandoff | null;
  /** Only the kinds that someone chose, in the order of `REACTIONS`. A person has one on a message at most. */
  reactions: Reaction[];
  /** For a reply, the count and time are those of the thread it belongs to. */
  replyCount: number;
  lastReplyAt: string | null;
  /** How many messages answer this one in the same place. Those in the thread it started are not among them. */
  answerCount: number;
  createdAt: string;
  editedAt: string | null;
  pinnedAt: string | null;
  pinnedBy: string | null;
  deletedAt: string | null;
};

/** Something that was said to the viewer. */
export type News = {
  /** The message that mentions them or answers one of theirs, or the latest reply in a thread they wrote in. */
  message: Message;
  /** What a decision or a known issue says, when the message only tells what happened to it. */
  subject: string | null;
  /** For replies in a thread, the message that started it. */
  start: Message | null;
  /** For a mention or an answer, 1 or 0. */
  newCount: number;
};
