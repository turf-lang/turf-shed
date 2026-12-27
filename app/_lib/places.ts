import type { Decision } from "../../src/decision.ts";
import type { Handoff } from "../../src/handoff.ts";
import type { KnownIssue } from "../../src/known-issue.ts";
import type { Channel } from "../../src/message.ts";
import type { Person } from "../../src/person.ts";
import { withoutOwner } from "./known-issues.ts";
import { plainText } from "./notes.ts";
import { shownName } from "./people.ts";

export type Place = {
  kind: "channel" | "handoff" | "decision" | "known-issue";
  href: string;
  label: string;
  detail: string;
  /** People say "decision 12", so typing the whole number finds that one first. */
  number?: number;
  /** The short name of the member in `detail`, which can show their real one. */
  member?: string;
};

export type Names = { handoffs: Handoff[]; decisions: Decision[]; knownIssues: KnownIssue[] };

/** Everywhere the switcher can go. Mentions come first, then other unread channels. */
export function listPlaces(channels: Channel[], { handoffs, decisions, knownIssues }: Names, people: Person[]): Place[] {
  const urgency = ({ unread, mentionId }: Channel) => (mentionId > 0 ? 2 : unread ? 1 : 0);
  const urgentFirst = [...channels].sort((a, b) => urgency(b) - urgency(a));
  return [
    ...urgentFirst.map(({ name, unread, mentionId }): Place => {
      const detail = mentionId > 0 ? "Mentioned you" : unread ? "Unread" : "";
      return { kind: "channel", href: `/channels/${name}`, label: name, detail };
    }),
    ...handoffs.map(({ id, next, repo, branch, author, state }): Place => {
      const detail = `${repo} on ${branch}, ${state === "draft" ? "your draft" : shownName(people, author)}`;
      return { kind: "handoff", href: `/handoffs/${id}`, label: plainText(next).split("\n")[0]!, detail, member: author };
    }),
    ...decisions.map(({ id, outcome, owner, state }): Place => {
      const detail = `Decision ${id}, ${shownName(people, owner)}${state === "proposed" ? ", proposed" : ""}`;
      return { kind: "decision", href: `/decisions/${id}`, label: outcome, detail, number: id, member: owner };
    }),
    ...knownIssues.map(({ id, problem, repo }): Place => {
      const detail = `Known issue ${id}, ${withoutOwner(repo)}`;
      return { kind: "known-issue", href: `/known-issues/${id}`, label: problem, detail, number: id };
    }),
  ];
}

/** Keeps the places that contain every word typed. A leading # leaves only channels. */
export function findPlaces(places: Place[], typed: string): Place[] {
  const query = typed.trim().toLowerCase();
  const words = query.replace(/^#/, "").split(/\s+/).filter(Boolean);
  const rank = ({ label, number }: Place) => {
    if (number !== undefined && words.includes(`${number}`)) return -1;
    const text = label.toLowerCase();
    if (words.length === 0 || text.startsWith(words[0]!)) return 0;
    return text.split(/[\s-]+/).some((word) => word.startsWith(words[0]!)) ? 1 : 2;
  };
  return places
    .filter(({ kind, label, detail, member = "" }) => {
      const text = `${label} ${detail} ${member}`.toLowerCase();
      return (kind === "channel" || !query.startsWith("#")) && words.every((word) => text.includes(word));
    })
    .sort((a, b) => rank(a) - rank(b));
}
