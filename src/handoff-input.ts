import type { HandoffContent, HandoffState } from "./handoff.ts";
import { asObject, assertValid, findTextProblems, InputError, isText } from "./input.ts";

const MAX_LENGTH = 10_000;

const RULES: Record<keyof HandoffContent, (value: unknown) => string | null> = {
  repo: (value) => (isText(value) && /^[^\s/]+\/[^\s/]+$/.test(value) ? null : "must look like owner/name"),
  branch: (value) => (isText(value) && value.trim() ? null : "must not be empty"),
  commit: (value) =>
    isText(value) && /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(value) ? null : "must be a full lowercase commit hash",
  pushed: (value) => (typeof value === "boolean" ? null : "must be true or false"),
  done: mustBeText,
  inProgress: mustBeText,
  next: (value) => (isText(value) && value.trim() ? null : "must not be empty"),
  blockers: mustBeText,
  gotchas: mustBeText,
};

export function parseHandoff(input: unknown): HandoffContent {
  const fields = asObject(input);
  const missing = Object.keys(RULES).filter((name) => !(name in fields));
  assertValid([...missing.map((name) => `${name} is missing`), ...findProblems(fields)]);
  return fields as HandoffContent;
}

export function parseHandoffChanges(input: unknown): Partial<HandoffContent> {
  const fields = asObject(input);
  assertValid(Object.keys(fields).length === 0 ? ["send at least one field to change"] : findProblems(fields));
  return fields as Partial<HandoffContent>;
}

const STATES: readonly string[] = ["draft", "current", "replaced"] satisfies HandoffState[];

export function parseState(value: string | undefined): HandoffState | undefined {
  if (value === undefined || STATES.includes(value)) return value as HandoffState | undefined;
  throw new InputError([`state must be one of: ${STATES.join(", ")}`]);
}

function findProblems(fields: Record<string, unknown>): string[] {
  return Object.entries(fields).flatMap(([name, value]) => {
    if (!Object.hasOwn(RULES, name)) return ["there is an unknown field; allowed: " + Object.keys(RULES).join(", ")];

    const problem = RULES[name as keyof HandoffContent](value);
    if (problem) return [`${name} ${problem}`];
    return isText(value) ? findTextProblems(name, value, MAX_LENGTH) : [];
  });
}

function mustBeText(value: unknown): string | null {
  return isText(value) ? null : "must be text";
}
