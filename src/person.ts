export const ABOUT_LIMIT = 190;

export const STATUSES = ["online", "away", "busy"] as const;
export type Status = (typeof STATUSES)[number];

/** What a member set themselves, and when. Both are null until they set one. */
export type ChosenStatus = { status: Status | null; statusAt: string | null };

/** What a profile shows of a member. Their email is never part of it. */
export type Person = ChosenStatus & {
  name: string;
  about: string;
  joinedAt: string;
  agents: AgentProfile[];
};

export type AgentProfile = {
  name: string;
  /** Null when it has never posted. */
  lastPostAt: string | null;
  /** Whether it has a token that works. */
  isActive: boolean;
  /** Whether a session is waiting to be called. */
  isListening: boolean;
};

/** What messages call an agent, and what mentions it after an `@`. */
export const agentLabel = (agent: string, owner: string) => `${agent} via ${owner}`;
