import type { Decision } from "../../src/decision.ts";
import type { Handoff } from "../../src/handoff.ts";
import type { KnownIssue } from "../../src/known-issue.ts";
import { getJson } from "./api.ts";
import { plainText } from "./notes.ts";
import type { Choice, Target } from "./references.ts";

const KEEP_MS = 60_000;

const LOADERS: Record<Target["kind"], () => Promise<Choice[]>> = {
  decision: loadDecisionChoices,
  issue: loadIssueChoices,
  handoff: loadHandoffChoices,
};

const loaded = new Map<Target["kind"], { at: number; choices: Promise<Choice[]> }>();

/** Asks at most once a minute, so typing costs no requests. */
export function loadChoices(kind: Target["kind"]): Promise<Choice[]> {
  const before = loaded.get(kind);
  if (before && Date.now() - before.at < KEEP_MS) return before.choices;
  const choices = LOADERS[kind]();
  loaded.set(kind, { at: Date.now(), choices });
  choices.catch(() => loaded.delete(kind));
  return choices;
}

async function loadDecisionChoices(): Promise<Choice[]> {
  const { decisions } = await getJson<{ decisions: Decision[] }>("/decisions");
  return decisions.map(({ id, outcome, state }) => ({
    kind: "decision",
    id,
    title: outcome,
    note: state === "decided" ? null : state,
  }));
}

async function loadIssueChoices(): Promise<Choice[]> {
  const { knownIssues } = await getJson<{ knownIssues: KnownIssue[] }>("/known-issues?state=open,closed");
  return knownIssues.map(({ id, problem, state }) => ({
    kind: "issue",
    id,
    title: problem,
    note: state === "open" ? null : state,
  }));
}

/** Leaves out drafts, which have no number. */
async function loadHandoffChoices(): Promise<Choice[]> {
  const { handoffs } = await getJson<{ handoffs: Handoff[] }>("/handoffs");
  return handoffs.flatMap(({ number, next, state }) =>
    number === null
      ? []
      : [{ kind: "handoff", id: number, title: plainText(next).split("\n")[0]!, note: state === "current" ? null : state }],
  );
}
