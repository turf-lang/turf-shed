import type { Redaction } from "./leak.ts";

export const KNOWN_ISSUE_LIST_LIMIT = 50;
export const PROBLEM_LIMIT = 200;
export const ENDING_LIMIT = 500;
export const DETAILS_LIMIT = 10_000;

export type KnownIssueState = "open" | "closed";

/** Reads the link of a GitHub issue as `owner/name`, a hash sign and its number. Any other text comes back as it was. */
export function shortenGithubLink(text: string): string {
  const link = /^https:\/\/(?:www\.)?github\.com\/([^/?#]+\/[^/?#]+)\/issues\/(\d+)\/?(?:[?#].*)?$/i.exec(text.trim());
  return link ? `${link[1]}#${link[2]}` : text.trim();
}

/** What a thread shows of the known issues it led to. */
export type ThreadKnownIssue = Pick<KnownIssue, "id" | "problem" | "state"> & { hasWorkaround: boolean };

export type KnownIssue = Redaction & {
  id: number;
  /** The repo that has the problem, which can differ from the one that tracks it. */
  repo: string;
  /** The GitHub issue that tracks it: `owner/name`, a hash sign and its number. */
  github: string | null;
  /** What goes wrong, in one sentence. */
  problem: string;
  /** How to recognise it. May be empty. */
  symptoms: string;
  /** Empty when there is none. */
  workaround: string;
  state: KnownIssueState;
  /** How it ended, while it is closed. */
  ending: string | null;
  author: string;
  /** The agent that added it, for the author. */
  agent: string | null;
  channel: string;
  threadId: number;
  revision: number;
  createdAt: string;
  editedAt: string | null;
  editedBy: string | null;
  editedAgent: string | null;
  /** When it was last closed or reopened, and by whom. */
  stateAt: string | null;
  stateBy: string | null;
};
