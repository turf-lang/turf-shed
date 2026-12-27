import { asObject, assertValid, findTextProblems, InputError, isText } from "./input.ts";

const MAX_OUTCOME_LENGTH = 200;
const MAX_REASON_LENGTH = 10_000;

/** `owner` is a member's name. `replaces` is the id of a decision, or null for none. */
export type DecisionContent = { outcome: string; reason: string; owner?: string; replaces?: number | null };

const RULES: Record<string, (value: unknown) => string[]> = {
  outcome: (value) => findProblems("outcome", value, MAX_OUTCOME_LENGTH),
  reason: (value) => findProblems("reason", value, MAX_REASON_LENGTH),
  owner: (value) => (isText(value) ? [] : ["owner must be the name of a member"]),
  replaces: (value) =>
    value === null || Number.isSafeInteger(value) ? [] : ["replaces must be the id of a decision, or null"],
  thread: (value) => (Number.isSafeInteger(value) ? [] : ["thread must be the id of a message"]),
  revision: (value) => (Number.isSafeInteger(value) ? [] : ["revision must be the revision of the proposal you read"]),
};

export function parseProposal(input: unknown): DecisionContent & { thread?: number } {
  return parse(input, ["outcome", "reason"], ["owner", "replaces", "thread"]) as DecisionContent & { thread?: number };
}

export function parseProposalChanges(input: unknown): Partial<DecisionContent> & { revision: number } {
  const changes = parse(input, ["revision"], ["outcome", "reason", "owner", "replaces"]);
  if (Object.keys(changes).length === 1) throw new InputError(["send at least one field to change"]);
  return changes as Partial<DecisionContent> & { revision: number };
}

function parse(input: unknown, required: string[], optional: string[]): Record<string, unknown> {
  const allowed = [...required, ...optional];
  const fields = Object.fromEntries(Object.entries(asObject(input)).filter(([, value]) => value !== undefined));
  // A line break would split the headline, so it counts as a space.
  if (isText(fields.outcome)) fields.outcome = fields.outcome.replace(/\s+/g, " ").trim();

  const given = Object.keys(fields);
  assertValid([
    ...required.filter((name) => !given.includes(name)).map((name) => `${name} is missing`),
    ...(given.some((name) => !allowed.includes(name))
      ? [`there is an unknown field; allowed: ${allowed.join(", ")}`]
      : []),
    ...given.filter((name) => allowed.includes(name)).flatMap((name) => RULES[name]!(fields[name])),
  ]);
  return fields;
}

function findProblems(name: string, value: unknown, maxLength: number): string[] {
  return isText(value) && value.trim() ? findTextProblems(name, value, maxLength) : [`${name} must be text and not empty`];
}
