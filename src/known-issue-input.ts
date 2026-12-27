import { asObject, assertValid, findTextProblems, InputError, isBlank, isRepo, isText } from "./input.ts";
import { DETAILS_LIMIT, ENDING_LIMIT, type KnownIssueState, PROBLEM_LIMIT, shortenGithubLink } from "./known-issue.ts";
import { parseSearch } from "./search.ts";

const NAME_LIMIT = 200;

export type KnownIssueContent = {
  repo: string;
  problem: string;
  symptoms?: string;
  workaround?: string;
  github?: string | null;
};

/** `separate` adds it although another known issue names the same GitHub issue. */
type Options = { separate?: boolean };

const CONTENT = ["repo", "problem", "symptoms", "workaround", "github"];

const RULES: Record<string, (value: unknown) => string[]> = {
  repo: (value) => (isRepo(value) ? findTextProblems("repo", value, NAME_LIMIT) : ["repo must look like owner/name"]),
  problem: (value) => findProblems("problem", value, PROBLEM_LIMIT),
  symptoms: (value) => (value === "" ? [] : findProblems("symptoms", value, DETAILS_LIMIT)),
  workaround: (value) => (value === "" ? [] : findProblems("workaround", value, DETAILS_LIMIT)),
  github: (value) => {
    if (value === null) return [];
    const isIssue = isText(value) && /^[\w.-]+\/[\w.-]+#[1-9]\d{0,9}$/.test(value);
    return isIssue
      ? findTextProblems("github", value, NAME_LIMIT)
      : ["github must be the link of a GitHub issue, or look like owner/name#123"];
  },
  ending: (value) => findProblems("ending", value, ENDING_LIMIT),
  thread: (value) => (Number.isSafeInteger(value) ? [] : ["thread must be the id of a message"]),
  separate: (value) => (typeof value === "boolean" ? [] : ["separate must be true or false"]),
  revision: (value) => (Number.isSafeInteger(value) ? [] : ["revision must be the revision of the known issue you read"]),
};

export function parseKnownIssue(input: unknown): KnownIssueContent & Options & { thread?: number } {
  return parse(input, ["repo", "problem"], [...CONTENT, "thread", "separate"]) as ReturnType<typeof parseKnownIssue>;
}

export function parseKnownIssueChanges(input: unknown): Partial<KnownIssueContent> & Options & { revision: number } {
  const changes = parse(input, ["revision"], [...CONTENT, "separate"]);
  if (!CONTENT.some((name) => name in changes)) throw new InputError(["send at least one field to change"]);
  return changes as ReturnType<typeof parseKnownIssueChanges>;
}

export function parseEnding(input: unknown): string {
  return parse(input, ["ending"], []).ending as string;
}

export const KNOWN_ISSUE_STATES: readonly KnownIssueState[] = ["open", "closed"];

export type KnownIssueFilter = { states: readonly KnownIssueState[]; repo?: string; words?: string[] };

/** Takes one state, or both with a comma between them. Without a state, a search covers every known issue, and a plain list only the open ones. */
export function parseKnownIssueFilter({ state, repo, q }: { state?: unknown; repo?: unknown; q?: unknown }): KnownIssueFilter {
  const given = state === undefined ? undefined : (String(state).split(",") as KnownIssueState[]);
  const isKnown = given?.every((one) => KNOWN_ISSUE_STATES.includes(one)) ?? true;
  assertValid([
    ...(isKnown ? [] : [`state must be one of: ${KNOWN_ISSUE_STATES.join(", ")}`]),
    ...(repo === undefined ? [] : RULES.repo!(repo)),
  ]);
  const words = q === undefined ? [] : parseSearch(q);
  const states = given ?? (words.length > 0 ? KNOWN_ISSUE_STATES : (["open"] as const));
  return { states, repo: repo as string | undefined, words };
}

function parse(input: unknown, required: string[], optional: string[]): Record<string, unknown> {
  const allowed = [...new Set([...required, ...optional])];
  const fields = Object.fromEntries(
    Object.entries(asObject(input))
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => [name, isText(value) ? tidy(name, value) : value]),
  );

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

function tidy(name: string, value: string): string {
  const text = value.trim();
  // A line break would split the headline, so it counts as a space.
  if (name === "problem" || name === "ending") return text.replace(/\s+/g, " ");
  return name === "github" ? shortenGithubLink(text) : text;
}

function findProblems(name: string, value: unknown, maxLength: number): string[] {
  return isText(value) && !isBlank(value) ? findTextProblems(name, value, maxLength) : [`${name} must be text and not empty`];
}
