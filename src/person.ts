export const ABOUT_LIMIT = 190;
export const REAL_NAME_LIMIT = 80;
export const PICTURE_BYTES = 40 * 1024;

/** The colours a member can choose from. There is no gold, because that marks the reader's own name. */
export const HUES = [22, 48, 125, 150, 175, 200, 230, 255, 280, 305, 330, 355] as const;

/** What members write and choose for their own profile. */
export type Profile = {
  /** Shown wherever they are named. To mention them, others type `name`. */
  realName: string | null;
  about: string;
  /** Null for the colour that follows from when they joined. */
  hue: number | null;
  /** The name of their GitHub account, as they typed it. Nobody checked that it is theirs. */
  github: string | null;
};

export const STATUSES = ["online", "away", "busy"] as const;
export type Status = (typeof STATUSES)[number];

/** What a member set themselves, and when. Both are null until they set one. */
export type ChosenStatus = { status: Status | null; statusAt: string | null };

/** The name alone, also when someone pastes the address of their profile or writes "@name". */
export function tidyGithub(text: string): string {
  return text.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\/|^@/i, "").replace(/\/$/, "");
}

/** What a profile shows of a member. Their email is never part of it. */
export type Person = ChosenStatus & Profile & {
  name: string;
  /** The id of their picture. */
  picture: string | null;
  joinedAt: string;
  /** In the order they were added, which decides their colours. */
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
