import { beforeEach, expect, test } from "vitest";
import { createDraft, publishDraft, searchHandoffs } from "../src/handoffs.ts";
import { deleteMessage, editMessage, postMessage, searchMessages } from "../src/messages.ts";
import { parseSearch, SEARCH_LIMIT } from "../src/search.ts";
import { bucket, db, resetDatabase } from "./database.ts";

const alice = { memberId: "alice", agent: null, tokenId: null };

const content = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "Moved the lexer.",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

async function post(body: string, channel = "general", thread?: number) {
  const result = await postMessage(db, alice, channel, thread === undefined ? { body } : { body, thread });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const find = async (query: string) => (await searchMessages(db, parseSearch(query))).map((message) => message.body);

beforeEach(resetDatabase);

test("messages are found in every channel and thread, newest first, by all the words", async () => {
  const start = await post("The Parser drops spans");
  await post("parser reply", "general", start.id);
  await post("Rename parse_expr", "decisions");
  expect(await find("PARSE")).toEqual(["Rename parse_expr", "parser reply", "The Parser drops spans"]);
  expect(await find("spans parser")).toEqual(["The Parser drops spans"]);
  expect(await find("parser codegen")).toEqual([]);
});

test("what someone types is only ever text to look for", async () => {
  await post("100% sure");
  await post("it's 'quoted' [a-z]*");
  expect(await find("0%")).toEqual(["100% sure"]);
  expect(await find("__")).toEqual([]);
  expect(await find("'quoted' [a-z]*")).toEqual(["it's 'quoted' [a-z]*"]);
});

test("deleted messages and earlier texts are gone from the results", async () => {
  const message = await post("secretive plan");
  await editMessage(db, "alice", message.id, { body: "public plan" });
  expect(await find("secretive")).toEqual([]);
  await deleteMessage(db, bucket, "alice", message.id);
  expect(await find("plan")).toEqual([]);
});

test("a draft is found only by its author until it is published", async () => {
  const { id, revision } = await createDraft(db, { ...alice, agent: "Claude" }, content);
  const ids = async (member: string, query: string) =>
    (await searchHandoffs(db, member, parseSearch(query))).map((handoff) => handoff.id);
  expect(await ids("alice", "codegen lexer")).toEqual([id]);
  expect(await ids("bob", "codegen lexer")).toEqual([]);
  await publishDraft(db, "alice", id, null, revision);
  expect(await ids("bob", "compiler LEXER")).toEqual([id]);
  expect(await ids("bob", "compiler nothing")).toEqual([]);
});

test("only the newest results are returned", async () => {
  for (let i = 0; i <= SEARCH_LIMIT; i++) await post(`note ${i}`);
  const found = await find("note");
  expect(found).toHaveLength(SEARCH_LIMIT);
  expect(found[0]).toBe(`note ${SEARCH_LIMIT}`);
});

test.each([undefined, "", " a ", "a".repeat(201), "a b c d e f g h i j k"])("%j is refused", (query) => {
  expect(() => parseSearch(query)).toThrow();
});
