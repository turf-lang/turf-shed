import type { Redaction } from "./leak.ts";

export const DECISION_LIST_LIMIT = 50;
export const OUTCOME_LIMIT = 200;
export const REASON_LIMIT = 10_000;

export type DecisionState = "proposed" | "decided" | "dropped" | "replaced";

export type DecisionLink = Pick<Decision, "id" | "outcome" | "owner" | "settledAt">;

/** What a thread shows of the decisions it led to. */
export type ThreadDecision = Pick<Decision, "id" | "outcome" | "state">;

export type Decision = Redaction & {
  id: number;
  /** One sentence that makes sense without the thread. */
  outcome: string;
  reason: string;
  owner: string;
  author: string;
  /** The agent that proposed it, for the author. */
  agent: string | null;
  state: DecisionState;
  /** The decision this one takes over from once it is decided. */
  replaces: DecisionLink | null;
  replacedBy: DecisionLink | null;
  channel: string;
  threadId: number;
  revision: number;
  createdAt: string;
  editedAt: string | null;
  editedBy: string | null;
  editedAgent: string | null;
  /** When it was decided or dropped, and by whom. */
  settledAt: string | null;
  settledBy: string | null;
};
