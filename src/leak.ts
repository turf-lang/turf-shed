import type { Topic } from "./signal.ts";

/** Takes the place of a leaked key. The database looks for the same word. */
export const REMOVED = "[removed]";
/** A shorter text could match ordinary words. */
export const KEY_MIN_LENGTH = 8;

/** Who last removed a leaked key from something, and when. Both are null when nobody has. */
export type Redaction = { redactedAt: string | null; redactedBy: string | null };

/** Where a leaked key was found. `count` is how often it is there. No text here holds the key. */
export type LeakPlace = { count: number } & (
  | {
      kind: "handoff";
      id: string;
      /** Null for a draft of the viewer's own. */
      number: number | null;
      repo: string;
      branch: string;
      fields: string[];
    }
  | { kind: "decision" | "known-issue" | "update"; id: number; title: string; fields: string[] }
  | { kind: "message"; id: number; channel: string; threadId: number | null; author: string; agent: string | null }
);

/** The kind of signal that makes a page show each kind of place again. */
export const LEAK_TOPICS: Record<LeakPlace["kind"], Topic> = {
  handoff: "handoffs",
  decision: "decisions",
  "known-issue": "known-issues",
  update: "updates",
  message: "messages",
};
