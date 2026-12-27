import { expect, test } from "vitest";
import { nameThem, reactionOf, withReaction } from "../app/_lib/reactions.ts";
import type { Reaction } from "../src/message.ts";

const reactions: Reaction[] = [
  { kind: "like", by: ["alice", "bob"] },
  { kind: "funny", by: ["carol"] },
];

test("a choice shows before it is saved, in place of the person's earlier one", () => {
  expect(withReaction(reactions, "bob", "funny")).toEqual([
    { kind: "like", by: ["alice"] },
    { kind: "funny", by: ["carol", "bob"] },
  ]);
  expect(withReaction(reactions, "dave", "love").map(({ kind }) => kind)).toEqual(["like", "love", "funny"]);
  expect(withReaction(reactions, "carol", null)).toEqual([reactions[0]]);
  expect(withReaction(reactions, "bob", "like")).toBe(reactions);
});

test("a person's own reaction is found, and named last as you", () => {
  expect([reactionOf(reactions, "bob"), reactionOf(reactions, "dave")]).toEqual(["like", null]);
  expect(nameThem(["bob", "alice", "carol"], "bob", [])).toBe("alice, carol and you");
  expect(nameThem(["bob"], "bob", [])).toBe("you");
  expect(nameThem(["alice"], "bob", [])).toBe("alice");
});
