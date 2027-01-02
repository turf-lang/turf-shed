import { asObject, assertValid, findTextProblems, InputError, isBlank, isRepo, isText } from "./input.ts";
import { parseSearch } from "./search.ts";
import { LINK_LIMIT, readGithubLink, SUMMARY_LIMIT, TITLE_LIMIT, UPDATE_KINDS, type UpdateKind } from "./update.ts";

const REPO_LIMIT = 200;

export type UpdateContent = { kind: UpdateKind; title: string; summary: string; repo: string; links?: string[] };

const REQUIRED = ["kind", "title", "summary", "repo"];
const CONTENT = [...REQUIRED, "links"];

const RULES: Record<string, (value: unknown) => string[]> = {
  kind: (value) =>
    UPDATE_KINDS.includes(value as UpdateKind) ? [] : [`kind must be one of: ${UPDATE_KINDS.join(", ")}`],
  title: (value) => findProblems("title", value, TITLE_LIMIT),
  summary: (value) => findProblems("summary", value, SUMMARY_LIMIT),
  repo: (value) => (isRepo(value) ? findTextProblems("repo", value, REPO_LIMIT) : ["repo must look like owner/name"]),
  links: (value) => {
    if (!Array.isArray(value) || !value.every((link) => isText(link) && readGithubLink(link))) {
      return ["links must be a list of links to GitHub issues or pull requests"];
    }
    if (value.length > LINK_LIMIT) return [`links can hold at most ${LINK_LIMIT}`];
    return findTextProblems("links", value.join(" "), Infinity);
  },
  revision: (value) => (Number.isSafeInteger(value) ? [] : ["revision must be the revision of the update you read"]),
};

export function parseUpdate(input: unknown): UpdateContent {
  return parse(input, REQUIRED, CONTENT) as UpdateContent;
}

export function parseUpdateChanges(input: unknown): Partial<UpdateContent> & { revision: number } {
  const changes = parse(input, ["revision"], ["revision", ...CONTENT]);
  if (!CONTENT.some((name) => name in changes)) throw new InputError(["send at least one field to change"]);
  return changes as ReturnType<typeof parseUpdateChanges>;
}

export type UpdateFilter = { repo?: string; words?: string[] };

export function parseUpdateFilter({ repo, q }: { repo?: unknown; q?: unknown }): UpdateFilter {
  if (repo !== undefined) assertValid(RULES.repo!(repo));
  return { repo: repo as string | undefined, words: q === undefined ? [] : parseSearch(q) };
}

function parse(input: unknown, required: string[], allowed: string[]): Record<string, unknown> {
  const fields = Object.fromEntries(
    Object.entries(asObject(input))
      .filter(([, value]) => value !== undefined)
      // Both are one paragraph, so a line break counts as a space.
      .map(([name, value]) => [name, isText(value) ? value.trim().replace(/\s+/g, " ") : value]),
  );
  const given = Object.keys(fields);
  assertValid([
    ...required.filter((name) => !given.includes(name)).map((name) => `${name} is missing`),
    ...(given.some((name) => !allowed.includes(name)) ? [`there is an unknown field; allowed: ${allowed.join(", ")}`] : []),
    ...given.filter((name) => allowed.includes(name)).flatMap((name) => RULES[name]!(fields[name])),
  ]);
  if (fields.links) fields.links = [...new Set((fields.links as string[]).map((link) => readGithubLink(link)!.url))];
  return fields;
}

function findProblems(name: string, value: unknown, maxLength: number): string[] {
  return isText(value) && !isBlank(value) ? findTextProblems(name, value, maxLength) : [`${name} must be text and not empty`];
}
