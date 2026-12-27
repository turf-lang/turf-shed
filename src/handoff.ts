import type { Redaction } from "./leak.ts";

export const LIST_LIMIT = 50;

export type HandoffContent = {
  repo: string;
  branch: string;
  commit: string;
  pushed: boolean;
  done: string;
  inProgress: string;
  next: string;
  blockers: string;
  gotchas: string;
};

export type HandoffState = "draft" | "current" | "replaced";

export type Handoff = HandoffContent & Redaction & {
  id: string;
  /** Counts up in the order of publishing, across all repos. A draft has none. */
  number: number | null;
  author: string;
  agent: string | null;
  state: HandoffState;
  revision: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};
