import type { HandoffContent, HandoffState } from "./handoff.ts";
import { findSecret } from "./secrets.ts";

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

export class InputError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join("; "));
    this.problems = problems;
  }
}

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
    if (!isText(value)) return [];
    if (value.length > MAX_LENGTH) return [`${name} must be at most ${MAX_LENGTH} characters`];

    const secret = findSecret(value);
    return secret ? [`${name} seems to contain ${secret}; remove it, and rotate it if it is real`] : [];
  });
}

function assertValid(problems: string[]) {
  if (problems.length > 0) throw new InputError(problems);
}

function asObject(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new InputError(["send a JSON object"]);
  }
  return input as Record<string, unknown>;
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function mustBeText(value: unknown): string | null {
  return isText(value) ? null : "must be text";
}
