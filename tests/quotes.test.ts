import { beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { removeLeaks } from "../src/leaks.ts";
import { QUOTE_LIMIT } from "../src/message.ts";
import {
  AGENT_HOURLY_LIMIT,
  deleteMessage,
  editMessage,
  getMessage,
  listAnswers,
  listChanges,
  listMessages,
  postMessage,
} from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };

type Place = { replyTo?: number; quote?: unknown; thread?: number };

async function post(actor: Actor, body: string, place: Place = {}) {
  const result = await postMessage(db, actor, "general", { body, ...place });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const quoteOf = async (id: number) => (await getMessage(db, id))!.replyTo!.quote;
const cursorOf = async () => (await listMessages(db, "general"))!.cursor;
const changedSince = async (cursor: number) => (await listChanges(db, "general", cursor))!.messages;
const countQuotes = () => db.prepare("SELECT COUNT(*) AS count FROM quotes").first<number>("count");

beforeEach(resetDatabase);

describe("a quote", () => {
  test("is a part of the message it answers, whatever characters come before it", async () => {
    const asked = await post(alice, "👍🏽 Ship it 🚀\nor wait for the macOS fix?");
    const reply = await post(bob, "Wait", { replyTo: asked.id, quote: "🚀\nor wait" });
    expect(reply.replyTo).toMatchObject({ id: asked.id, quote: "🚀\nor wait" });
  });

  test("can hold no words that its author did not write there", async () => {
    const asked = await post(alice, "Is main frozen?");
    for (const quote of ["main is frozen", "is main frozen?", "Is  main"]) {
      await expect(post(bob, "No", { replyTo: asked.id, quote })).rejects.toThrow("exactly as it is written");
    }
    expect((await listMessages(db, "general"))!.messages).toHaveLength(1);
  });

  test.each([" ", 7, null, "a".repeat(QUOTE_LIMIT + 1)])("cannot be %j", async (quote) => {
    const asked = await post(alice, "a".repeat(400));
    await expect(post(bob, "No", { replyTo: asked.id, quote })).rejects.toThrow(InputError);
  });

  test("needs a message that it comes from", async () => {
    await expect(post(bob, "No", { quote: "main" })).rejects.toThrow("quote needs replyTo");
  });

  test("mentions nobody", async () => {
    const asked = await post(alice, "@Bob is main frozen?");
    const reply = await post(bob, "Yes", { replyTo: asked.id, quote: "@Bob is main" });
    expect(reply.mentions).toEqual([]);
  });

  test("is not saved when the agent's limit refuses its message", async () => {
    const claude = (await authenticate(db, await addToken("alice")))!;
    const asked = await post(bob, "Is main frozen?");
    for (let sent = 0; sent < AGENT_HOURLY_LIMIT; sent++) await post(claude, "Yes", { replyTo: asked.id });
    await expect(post(claude, "Yes", { replyTo: asked.id, quote: "main" })).rejects.toThrow("too_many");
    expect(await countQuotes()).toBe(0);
  });
});

describe("when the quoted message changes", () => {
  test("the quote stays with its words, and open pages read it again", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "Yes", { replyTo: asked.id, quote: "main frozen" });
    const cursor = await cursorOf();
    await editMessage(db, "alice", asked.id, { body: "Good morning! Is main frozen today?" });
    expect((await changedSince(cursor)).map(({ id, replyTo }) => [id, replyTo?.quote])).toEqual([
      [asked.id, undefined],
      [reply.id, "main frozen"],
    ]);
  });

  test("an edit that takes the words out takes the quote, for good", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "Yes", { replyTo: asked.id, quote: "main frozen" });
    await editMessage(db, "alice", asked.id, { body: "Is main open?" });
    expect((await getMessage(db, reply.id))!.replyTo).toMatchObject({ quote: null, start: "Is main open?" });
    await editMessage(db, "alice", asked.id, { body: "Is main frozen?" });
    expect(await quoteOf(reply.id)).toBeNull();
  });

  test("a deletion of either message leaves no quote behind", async () => {
    const asked = await post(alice, "Is main frozen?");
    const first = await post(bob, "Yes", { replyTo: asked.id, quote: "main" });
    await deleteMessage(db, bucket, "bob", first.id);
    expect(await countQuotes()).toBe(0);
    const second = await post(bob, "Yes", { replyTo: asked.id, quote: "main" });
    await deleteMessage(db, bucket, "alice", asked.id);
    expect(await quoteOf(second.id)).toBeNull();
    expect(await countQuotes()).toBe(0);
  });

  test("a leaked key goes from it too, and other quotes of the same message stay", async () => {
    const key = "abcdef-123456-abcdef";
    const asked = await post(alice, `Does ${key} still work on the runner?`);
    const withKey = await post(bob, "Yes", { replyTo: asked.id, quote: `${key} still` });
    const other = await post(bob, "All of them", { replyTo: asked.id, quote: "on the runner" });
    await removeLeaks(db, "alice", { key });
    expect([await quoteOf(withKey.id), await quoteOf(other.id)]).toEqual([null, "on the runner"]);
  });
});

test("the database refuses a quote from outside the answered message", async () => {
  const asked = await post(alice, "Is main frozen?");
  const reply = await post(bob, "Yes", { replyTo: asked.id });
  const insert = db.prepare("INSERT INTO quotes (message_id, start, length) VALUES (?1, ?2, 5)");
  await expect(insert.bind(reply.id, 14).run()).rejects.toThrow("part of the answered message");
  await expect(insert.bind(asked.id, 1).run()).rejects.toThrow("part of the answered message");
});

describe("the answers to a message", () => {
  test("are counted and listed where the message is, and those in its thread are left out", async () => {
    const asked = await post(alice, "Is main frozen?");
    const first = await post(bob, "Yes", { replyTo: asked.id });
    await post(bob, "Here too", { replyTo: asked.id, thread: asked.id });
    const second = await post(alice, "Thanks", { replyTo: asked.id });
    await post(alice, "Until when?", { replyTo: first.id });
    expect(await getMessage(db, asked.id)).toMatchObject({ answerCount: 2, replyCount: 1 });
    expect(second.replyTo!.answerCount).toBe(2);
    expect((await listAnswers(db, asked.id))!.map(({ id }) => id)).toEqual([first.id, second.id]);
  });

  test("include those to one message inside a thread", async () => {
    const start = await post(alice, "Is main frozen?");
    const inThread = await post(bob, "Yes", { thread: start.id });
    const answer = await post(alice, "Since when?", { thread: start.id, replyTo: inThread.id });
    expect((await listAnswers(db, inThread.id))!.map(({ id }) => id)).toEqual([answer.id]);
    expect((await getMessage(db, inThread.id))!.answerCount).toBe(1);
  });

  test("lose a deleted one, and open pages count again", async () => {
    const asked = await post(alice, "Is main frozen?");
    const answer = await post(bob, "Yes", { replyTo: asked.id });
    const cursor = await cursorOf();
    await deleteMessage(db, bucket, "bob", answer.id);
    expect((await changedSince(cursor)).map(({ id, answerCount }) => [id, answerCount])).toEqual([[answer.id, 0], [asked.id, 0]]);
    expect(await listAnswers(db, asked.id)).toEqual([]);
    expect(await listAnswers(db, 999)).toBeNull();
  });
});
