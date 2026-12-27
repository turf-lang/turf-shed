import type { Reference } from "../../src/mentions.ts";
import type { Message } from "../../src/message.ts";

export type Target = Pick<Reference, "kind" | "id">;

/** One row to choose from. `note` is the state, when it is not the usual one. */
export type Choice = Target & { title: string; note: string | null };

const MOST_SHOWN = 6;

const PATHS: Record<Target["kind"], string> = { decision: "decisions", issue: "known-issues", handoff: "handoffs" };

export function targetOf({ mentionedDecision, mentionedKnownIssue, mentionedHandoff }: Message): Target | null {
  if (mentionedDecision) return { kind: "decision", id: mentionedDecision.id };
  if (mentionedKnownIssue) return { kind: "issue", id: mentionedKnownIssue.id };
  return mentionedHandoff && { kind: "handoff", id: mentionedHandoff.number };
}

export function targetPath({ kind, id }: Target): string {
  return `/${PATHS[kind]}/${id}`;
}

/** Splits `issue:7` or `issue:lexer` once the colon is typed. */
export function referenceTyped(typed: string): { kind: Target["kind"]; rest: string } | null {
  const [, kind, rest] = /^(decision|issue|handoff):(.*)$/i.exec(typed) ?? [];
  return kind === undefined ? null : { kind: kind.toLowerCase() as Target["kind"], rest: rest! };
}

/** Keeps the order it is given, but puts the one with exactly this number first. */
export function narrowChoices(choices: Choice[], typed: string): Choice[] {
  const word = typed.toLowerCase();
  return choices
    .filter(({ id, title }) => `${id}`.startsWith(word) || title.toLowerCase().includes(word))
    .sort((a, b) => Number(`${b.id}` === word) - Number(`${a.id}` === word))
    .slice(0, MOST_SHOWN);
}
