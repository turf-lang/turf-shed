import type { Decision } from "../../src/decision.ts";
import type { Handoff } from "../../src/handoff.ts";
import type { KnownIssue } from "../../src/known-issue.ts";
import type { Message } from "../../src/message.ts";
import { SEARCH_LIMIT } from "../../src/search.ts";
import type { Update } from "../../src/update.ts";

export type Found = {
  messages: Message[];
  handoffs: Handoff[];
  decisions: Decision[];
  knownIssues: KnownIssue[];
  updates: Update[];
};

/** `words` are those that were searched for, and `path` is where. */
export type Answer = { path: string; words: string[]; found: Partial<Found> };

export function wordsIn(typed: string): string[] {
  return [...new Set(typed.trim().split(/\s+/))].filter(Boolean);
}

/** The server refuses anything shorter, because one letter matches nearly everything. */
export function isSearchable(words: string[]): boolean {
  return words.join("").length >= 2 && words.length <= 10;
}

function holdsEvery(text: string, words: string[]): boolean {
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word.toLowerCase()));
}

/** Whether the answer already holds everything a search for `words` would find, so that nobody has to ask again. */
export function isAnswered(answer: Answer | null, path: string, words: string[]): answer is Answer {
  if (answer?.path !== path) return false;
  if (answer.words.join(" ") === words.join(" ")) return true;
  const isCut = Object.values(answer.found).some((results) => results.length >= SEARCH_LIMIT);
  return !isCut && answer.words.every((old) => words.some((word) => word.toLowerCase().includes(old.toLowerCase())));
}

export function narrow(found: Partial<Found>, words: string[]): Found {
  const { messages = [], handoffs = [], decisions = [], knownIssues = [], updates = [] } = found;
  return {
    messages: messages.filter(({ body }) => holdsEvery(body, words)),
    handoffs: handoffs.filter(({ repo, branch, next, inProgress, blockers, gotchas, done }) =>
      holdsEvery([repo, branch, next, inProgress, blockers, gotchas, done].join(" "), words),
    ),
    decisions: decisions.filter(({ id, outcome, reason }) => holdsEvery(`decision ${id} ${outcome} ${reason}`, words)),
    knownIssues: knownIssues.filter(({ id, repo, github, problem, symptoms, workaround, ending }) =>
      holdsEvery(["known issue", id, repo, github, problem, symptoms, workaround, ending].join(" "), words),
    ),
    updates: updates.filter(({ id, kind, repo, title, summary, links }) =>
      holdsEvery(["update", id, kind, repo, title, summary, ...links].join(" "), words),
    ),
  };
}

/** The messages a person wrote among those already loaded, newest first, as the server would find them. */
export function searchLoaded(messages: Iterable<Message>, words: string[]): Message[] {
  return [...messages]
    .filter(({ handoff, decisionId, knownIssueId }) => !handoff && decisionId === null && knownIssueId === null)
    .filter(({ body, deletedAt }) => !deletedAt && holdsEvery(body, words))
    .sort((a, b) => b.id - a.id)
    .slice(0, SEARCH_LIMIT);
}
