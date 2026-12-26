import { expect, test } from "vitest";
import { branchHistory, changedFields, groupByRepo } from "../app/_lib/history.ts";
import { formatAge } from "../app/_lib/time.ts";
import type { Handoff, HandoffState } from "../src/handoff.ts";

function handoff(id: string, state: HandoffState, repo = "example/compiler"): Handoff {
  return {
    id,
    state,
    repo,
    branch: "main",
    commit: "a".repeat(40),
    pushed: true,
    done: "",
    inProgress: "",
    next: "Add codegen.",
    blockers: "",
    gotchas: "",
    author: "Alice",
    agent: null,
    revision: 1,
    createdAt: "",
    updatedAt: "",
    publishedAt: null,
  };
}

const current = handoff("current", "current");
const older = handoff("older", "replaced");
const oldest = handoff("oldest", "replaced");
const draft = handoff("draft", "draft");
const branch = [current, draft, older, oldest];

test("a handoff shows only the ones published before it", () => {
  expect(branchHistory(current, branch)).toEqual({ current, earlier: [older, oldest] });
  expect(branchHistory(older, branch)).toEqual({ current, earlier: [oldest] });
  expect(branchHistory(oldest, branch)).toEqual({ current, earlier: [] });
});

test("a draft shows the handoff it would replace apart from the earlier ones", () => {
  expect(branchHistory(draft, branch)).toEqual({ current, earlier: [older, oldest] });
  expect(branchHistory(draft, [draft])).toEqual({ current: null, earlier: [] });
});

test("handoffs are grouped by repo in the order they arrive, ignoring case", () => {
  const other = handoff("other", "current", "example/docs");
  const sameRepo = handoff("same", "current", "Example/Compiler");
  expect(groupByRepo([current, other, sameRepo])).toEqual([
    { repo: "example/compiler", handoffs: [current, sameRepo] },
    { repo: "example/docs", handoffs: [other] },
  ]);
});

test("the fields an agent changed are listed, but not details such as the time it was saved", () => {
  const edited = { ...draft, next: "Something else.", pushed: false, revision: 2, updatedAt: "later" };
  expect(changedFields(draft, edited)).toEqual(["pushed", "next"]);
  expect(changedFields(draft, { ...edited, next: draft.next, pushed: draft.pushed })).toEqual([]);
});

const now = new Date(2026, 5, 15, 9, 30);

test.each([
  [new Date(2026, 5, 15, 9, 29, 45), "just now"],
  [new Date(2026, 5, 15, 9, 31), "just now"],
  [new Date(2026, 5, 15, 9, 18), "12 minutes ago"],
  [new Date(2026, 5, 15, 7, 0), "2 hours ago"],
  [new Date(2026, 5, 14, 23, 50), "yesterday"],
  [new Date(2026, 5, 14, 9, 0), "yesterday"],
  [new Date(2026, 5, 12, 22, 0), "3 days ago"],
  [new Date(2026, 5, 8, 9, 0), "Jun 8, 2026"],
])("%s is shown as %s", (then, expected) => {
  expect(formatAge(then.toISOString(), now, "en-US")).toBe(expected);
});
