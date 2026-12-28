import { beforeEach, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { addKnownIssue, closeKnownIssue } from "../src/known-issues.ts";
import { deleteMessage, listChannels, markRead, postMessage } from "../src/messages.ts";
import { listNews, NEWS_LIMIT } from "../src/news.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };

async function post(actor: Actor, body: string, thread?: number, channel = "general") {
  const result = await postMessage(db, actor, channel, thread === undefined ? { body } : { body, thread });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const newsOf = async (member: string) =>
  (await listNews(db, member)).map(({ message, start, newCount }) => [message.id, start?.id ?? null, newCount]);

const countOf = async (member: string) =>
  (await listChannels(db, member)).reduce((sum, { newsCount }) => sum + newsCount, 0);

async function readAll(member: string, channel = "general") {
  const { cursor } = (await listChannels(db, member)).find(({ name }) => name === channel)!;
  await markRead(db, member, channel, cursor);
}

beforeEach(resetDatabase);

test("a mention is news to the one it names, and to nobody else", async () => {
  const { id } = await post(alice, "@Bob look");
  expect(await newsOf("bob")).toEqual([[id, null, 1]]);
  expect(await newsOf("alice")).toEqual([]);
  expect([await countOf("bob"), await countOf("alice")]).toEqual([1, 0]);
});

test("replies are news to everyone who wrote in the thread before, as one line", async () => {
  const start = await post(alice, "Which parser?");
  await post(bob, "The new one", start.id);
  const last = await post(bob, "It is faster", start.id);
  expect(await newsOf("alice")).toEqual([[last.id, start.id, 2]]);
  expect(await newsOf("bob")).toEqual([]);

  const answer = await post(alice, "Agreed", start.id);
  expect(await newsOf("bob")).toEqual([[answer.id, start.id, 1]]);
  expect(await countOf("bob")).toBe(1);
});

test("a reply that also mentions someone is listed once", async () => {
  const start = await post(alice, "Which parser?");
  const { id } = await post(bob, "@Alice the new one", start.id);
  expect(await newsOf("alice")).toEqual([[id, null, 1]]);
  expect(await countOf("alice")).toBe(1);
});

test("what a member's own agent says is news to them, and a thread that only their agent wrote in is not", async () => {
  const claude = (await authenticate(db, await addToken("alice")))!;
  const asked = await post(alice, "Why is it slow?");
  const answer = await post(claude, "The linker", asked.id);
  const other = await post(claude, "Tests are green");
  await post(bob, "Nice", other.id);
  expect(await newsOf("alice")).toEqual([[answer.id, asked.id, 1]]);
});

test("news stays in the list once its channel is read, and counts as new no more", async () => {
  const mention = await post(alice, "@Bob look");
  const elsewhere = await post(alice, "@Bob here too", undefined, "decisions");
  await readAll("bob");
  expect(await newsOf("bob")).toEqual([[elsewhere.id, null, 1], [mention.id, null, 0]]);
  expect(await countOf("bob")).toBe(1);
});

test("deleted messages leave the news, and the reply before takes their place", async () => {
  const start = await post(alice, "Which parser?");
  const first = await post(bob, "The new one", start.id);
  const second = await post(bob, "No, wait", start.id);
  await deleteMessage(db, bucket, "bob", second.id);
  expect(await newsOf("alice")).toEqual([[first.id, start.id, 1]]);
  await deleteMessage(db, bucket, "bob", first.id);
  expect(await newsOf("alice")).toEqual([]);
  expect(await countOf("alice")).toBe(0);
});

test("a reply that only tells what happened to a known issue comes with its problem", async () => {
  const issue = { repo: "example/compiler", problem: "The linker runs out of memory" };
  const added = await addKnownIssue(db, alice, "general", issue);
  if (added.outcome !== "saved") throw new Error(added.outcome);
  await closeKnownIssue(db, "bob", added.knownIssue.id, { ending: "Fixed in 2.5.1" });
  expect(await listNews(db, "alice")).toMatchObject([{ subject: issue.problem, start: { knownIssueId: added.knownIssue.id } }]);
});

test("only the latest are listed", async () => {
  for (let i = 0; i < NEWS_LIMIT + 1; i++) await post(alice, `@Bob ${i}`);
  const news = await listNews(db, "bob");
  expect(news).toHaveLength(NEWS_LIMIT);
  expect(news[0]!.message.body).toBe(`@Bob ${NEWS_LIMIT}`);
});
