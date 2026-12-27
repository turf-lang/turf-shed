import type { KnownIssue } from "../../src/known-issue.ts";

const MOST_SIMILAR = 3;

/** Those that share at least two words, and half of all the words typed. The closest comes first. */
export function findSimilar(typed: string, knownIssues: KnownIssue[]): KnownIssue[] {
  const words = tellingWords(typed);
  const enough = Math.max(2, words.size / 2);
  return knownIssues
    .map((knownIssue) => {
      const { problem, symptoms, repo } = knownIssue;
      const known = tellingWords(`${problem} ${symptoms} ${repo}`);
      return { knownIssue, shared: [...words].filter((word) => known.has(word)).length };
    })
    .filter(({ shared }) => shared >= enough)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, MOST_SIMILAR)
    .map(({ knownIssue }) => knownIssue);
}

/** Short words such as "a" and "is" appear in nearly every sentence. */
function tellingWords(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu));
}

/** A repo or a GitHub issue without the owner, which is nearly always the same. */
export function withoutOwner(name: string): string {
  return name.slice(name.indexOf("/") + 1);
}

export function githubUrl(github: string): string {
  return `https://github.com/${github.replace("#", "/issues/")}`;
}
