import { expect, test } from "vitest";
import { countPlaces, lastChangedBy, leakRows } from "../app/_lib/leaks.ts";
import type { LeakPlace } from "../src/leak.ts";

const message = (id: number, channel: string, author: string, agent: string | null = null): LeakPlace => ({
  kind: "message", id, channel, threadId: null, author, agent, count: 1,
});

test("each entry has a row that says where the key is, and how often", () => {
  const rows = leakRows([
    { kind: "handoff", id: "a", number: 12, repo: "acme/compiler", branch: "main", fields: ["gotchas", "done"], count: 2 },
    { kind: "handoff", id: "b", number: null, repo: "acme/compiler", branch: "main", fields: ["next"], count: 1 },
    { kind: "decision", id: 4, title: "We ship nightly", fields: ["outcome", "reason"], count: 5 },
    { kind: "known-issue", id: 7, title: "Uploads fail", fields: ["ending"], count: 1 },
  ], []);
  expect(rows.map(({ name, about, where }) => [name, about, where])).toEqual([
    ["Handoff 12", "acme/compiler on main", "Twice, in Gotchas and Done"],
    ["Your draft", "acme/compiler on main", "Once, in Next"],
    ["Decision 4", "We ship nightly", "5 times, in the outcome and Why"],
    ["Known issue 7", "Uploads fail", "Once, in How it ended"],
  ]);
});

test("all messages share a row, which stays short", () => {
  expect(leakRows([message(1, "general", "Alice")], [])).toMatchObject([{ name: "1 message", about: "in #general", where: "By Alice" }]);
  const many = ["a", "b", "c", "d", "e"].map((name, id) => message(id, name, "Alice", "Claude"));
  expect(leakRows(many, [])).toMatchObject([{ name: "5 messages", about: "in #a, #b, #c and 2 more", where: "By Claude via Alice" }]);
  expect([countPlaces(1), countPlaces(2)]).toEqual(["1 place", "2 places"]);
});

test("the latest change is either an edit or a removed key", () => {
  const edited = { editedAt: "2026-02", editedBy: "Alice" };
  expect(lastChangedBy({ ...edited, redactedAt: null, redactedBy: null })).toBe("Alice");
  expect(lastChangedBy({ ...edited, redactedAt: "2026-03", redactedBy: "Bob" })).toBe("Bob");
  expect(lastChangedBy({ ...edited, redactedAt: "2026-01", redactedBy: "Bob" })).toBe("Alice");
  expect(lastChangedBy({ editedAt: null, editedBy: null, redactedAt: "2026-01", redactedBy: "Bob" })).toBe("Bob");
});
