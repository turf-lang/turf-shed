import type { Handoff, HandoffContent } from "../../src/handoff.ts";

const CONTENT_FIELDS = [
  "repo",
  "branch",
  "commit",
  "pushed",
  "done",
  "inProgress",
  "next",
  "blockers",
  "gotchas",
] as const satisfies (keyof HandoffContent)[];

export function groupByRepo(handoffs: Handoff[]): { repo: string; handoffs: Handoff[] }[] {
  const groups = new Map<string, { repo: string; handoffs: Handoff[] }>();
  for (const handoff of handoffs) {
    const key = handoff.repo.toLowerCase();
    const group = groups.get(key);
    if (group) group.handoffs.push(handoff);
    else groups.set(key, { repo: handoff.repo, handoffs: [handoff] });
  }
  return [...groups.values()];
}

/** Takes a branch's handoffs newest first, as the API lists them. */
export function branchHistory(handoff: Handoff, sameBranch: Handoff[]): { current: Handoff | null; earlier: Handoff[] } {
  const published = sameBranch.filter((other) => other.state !== "draft");
  const current = published.find((other) => other.state === "current") ?? null;
  if (handoff.state === "draft") return { current, earlier: published.filter((other) => other !== current) };

  const position = published.findIndex((other) => other.id === handoff.id);
  return { current, earlier: position === -1 ? [] : published.slice(position + 1) };
}

export function changedFields(before: HandoffContent, after: HandoffContent): (keyof HandoffContent)[] {
  return CONTENT_FIELDS.filter((field) => before[field] !== after[field]);
}
