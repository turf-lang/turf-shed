import { beforeEach, describe, expect, test } from "vitest";
import { hearCalls, startListening } from "../src/calls.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { removeLeaks } from "../src/leaks.ts";
import {
  createChannel,
  deleteMessage,
  editMessage,
  getMessage,
  listChanges,
  listChannels,
  listMessages,
  markRead,
  postMessage,
  readThread,
} from "../src/messages.ts";
import { listNews } from "../src/news.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };

type Place = { thread?: number; channel?: string };

const send = (actor: Actor, body: string, replyTo?: number, { thread, channel = "general" }: Place = {}) =>
  postMessage(db, actor, channel, { body, ...(replyTo !== undefined && { replyTo }), ...(thread !== undefined && { thread }) });

async function post(...message: Parameters<typeof send>) {
  const result = await send(...message);
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const agentOf = async (member: string) => (await authenticate(db, await addToken(member))) as Actor & { agent: string };
const cursorOf = async () => (await listMessages(db, "general"))!.cursor;
const changedSince = async (cursor: number) => (await listChanges(db, "general", cursor))!.messages;
const channelFor = async (member: string) => (await listChannels(db, member)).find(({ name }) => name === "general")!;

beforeEach(resetDatabase);

describe("what a reply shows", () => {
  test("it is a message in the channel that says who and what it answers, wherever it is read", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "Until Friday", asked.id);
    const replyTo = { id: asked.id, author: "Alice", agent: null, start: "Is main frozen?", quote: null, answerCount: 1 };
    expect(reply).toMatchObject({ threadId: null, replyTo });
    const page = (await listMessages(db, "general"))!;
    expect(page.messages.map((message) => message.replyTo)).toEqual([null, replyTo]);
    expect(page.messages[0]!.replyCount).toBe(0);
  });

  test("it names an agent, and holds only the start of a long text", async () => {
    const report = await post(await agentOf("alice"), "a".repeat(4_000));
    const { replyTo } = await post(bob, "Too long", report.id);
    expect(replyTo).toEqual({ id: report.id, author: "Alice", agent: "Claude", start: "a".repeat(200), quote: null, answerCount: 1 });
  });

  test("an edit and a deletion of what it answers reach pages that are open", async () => {
    const asked = await post(alice, "Is main frozen?");
    const replies = [await post(bob, "Until Friday", asked.id), await post(bob, "Or Monday", asked.id)];
    const ids = replies.map(({ id }) => id);

    let cursor = await cursorOf();
    await editMessage(db, "alice", asked.id, { body: "Is main open?" });
    let changed = await changedSince(cursor);
    expect(changed.map(({ id }) => id)).toEqual([asked.id, ...ids]);
    expect(changed.slice(1).map(({ replyTo, editedAt }) => [replyTo!.start, editedAt])).toEqual([["Is main open?", null], ["Is main open?", null]]);

    cursor = await cursorOf();
    await deleteMessage(db, bucket, "alice", asked.id);
    changed = await changedSince(cursor);
    expect(changed.map(({ id }) => id)).toEqual([asked.id, ...ids]);
    expect(changed[1]!.replyTo).toEqual({ id: asked.id, author: "Alice", agent: null, start: "", quote: null, answerCount: 2 });
  });

  test("someone else's attempt to edit or delete changes nothing", async () => {
    const asked = await post(alice, "Is main frozen?");
    await post(bob, "Until Friday", asked.id);
    const cursor = await cursorOf();
    expect(await editMessage(db, "bob", asked.id, { body: "No" })).toBeNull();
    expect(await deleteMessage(db, bucket, "bob", asked.id)).toBe(false);
    expect(await changedSince(cursor)).toEqual([]);
  });

  test("a leaked key goes from the line above a reply too", async () => {
    const key = "abcdef-123456-abcdef";
    const asked = await post(alice, `Does ${key} still work?`);
    const reply = await post(bob, "Yes", asked.id);
    const cursor = await cursorOf();
    await removeLeaks(db, "alice", { key });
    const changed = await changedSince(cursor);
    expect(changed.map(({ id }) => id)).toEqual([asked.id, reply.id]);
    expect(changed[1]).toMatchObject({ replyTo: { start: "Does [removed] still work?" }, redactedAt: null });
  });

  test("a deleted reply says nothing about what it answered", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "Until Friday", asked.id);
    await deleteMessage(db, bucket, "bob", reply.id);
    expect((await getMessage(db, reply.id))!.replyTo).toBeNull();
  });
});

describe("where a reply can be", () => {
  test("in the thread of what it answers, which can be the message that started it", async () => {
    const start = await post(alice, "Is main frozen?");
    const first = await post(bob, "Until Friday", undefined, { thread: start.id });
    await post(alice, "Thanks", first.id, { thread: start.id });
    await post(bob, "Or longer", start.id, { thread: start.id });
    const { replies } = (await readThread(db, "general", start.id))!;
    expect(replies.map(({ replyTo }) => replyTo?.id)).toEqual([undefined, first.id, start.id]);
  });

  test("not in another place than what it answers, and not to something that is gone", async () => {
    await createChannel(db, "compiler");
    const start = await post(alice, "Is main frozen?");
    const other = await post(alice, "Something else");
    const inThread = await post(bob, "Until Friday", undefined, { thread: start.id });
    const elsewhere = await post(alice, "Hello", undefined, { channel: "compiler" });
    const gone = await post(alice, "Oops");
    await deleteMessage(db, bucket, "alice", gone.id);
    const refused = { outcome: "answered_not_found" };
    for (const id of [inThread.id, elsewhere.id, gone.id, 999]) expect(await send(bob, "No", id)).toEqual(refused);
    expect(await send(bob, "No", other.id, { thread: start.id })).toEqual(refused);
  });

  test.each(["1", 1.5, null, {}])("the message it answers cannot be %j", async (replyTo) => {
    await expect(postMessage(db, bob, "general", { body: "Hi", replyTo })).rejects.toThrow(InputError);
  });

  test("the database refuses the same, and what a message answers never changes", async () => {
    const start = await post(alice, "Is main frozen?");
    const inThread = await post(bob, "Until Friday", undefined, { thread: start.id });
    const insert = db.prepare(
      `INSERT INTO messages (channel_id, author_id, body, created_at, change_order, reply_to)
      SELECT channel_id, 'bob', 'No', '2026-01-02', 99, ?1 FROM messages WHERE id = ?1`,
    );
    await expect(insert.bind(inThread.id).run()).rejects.toThrow("same place");
    const reply = await post(bob, "Yes", start.id);
    const move = db.prepare("UPDATE messages SET reply_to = NULL, change_order = 99 WHERE id = ?").bind(reply.id);
    await expect(move.run()).rejects.toThrow("keep their origin");
  });
});

describe("who hears of a reply", () => {
  test("the person it answers, as with a mention, until they read it", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "Until Friday", asked.id);
    expect(await channelFor("alice")).toMatchObject({ mentionId: reply.id, newsCount: 1 });
    expect(await listNews(db, "alice")).toMatchObject([{ message: { id: reply.id, mentions: [] }, start: null, newCount: 1 }]);
    expect(await channelFor("bob")).toMatchObject({ mentionId: 0, newsCount: 0 });
    await markRead(db, "alice", "general", await cursorOf());
    expect(await channelFor("alice")).toMatchObject({ mentionId: 0, newsCount: 0 });
    expect(await listNews(db, "alice")).toMatchObject([{ newCount: 0 }]);
  });

  test("nobody when people answer themselves, but their own agent's answer reaches them", async () => {
    const asked = await post(alice, "Is main frozen?");
    await post(alice, "It is", asked.id);
    expect(await listNews(db, "alice")).toEqual([]);
    const answer = await post(await agentOf("alice"), "Until Friday", asked.id);
    expect(await channelFor("alice")).toMatchObject({ mentionId: answer.id });
  });

  test("once, when it also mentions them or is in their thread", async () => {
    const start = await post(alice, "Is main frozen?");
    await post(bob, "@Alice until Friday", start.id);
    await post(bob, "Or Monday", start.id, { thread: start.id });
    expect(await listNews(db, "alice")).toHaveLength(2);
    expect(await channelFor("alice")).toMatchObject({ newsCount: 2 });
  });

  test("still after an edit takes a mention of them out, and not after the reply is deleted", async () => {
    const asked = await post(alice, "Is main frozen?");
    const reply = await post(bob, "@Alice until Friday", asked.id);
    await editMessage(db, "bob", reply.id, { body: "Until Friday" });
    expect(await channelFor("alice")).toMatchObject({ mentionId: reply.id });
    await deleteMessage(db, bucket, "bob", reply.id);
    expect(await channelFor("alice")).toMatchObject({ mentionId: 0, newsCount: 0 });
  });

  test("an agent that is answered, and not its member", async () => {
    const claude = await agentOf("alice");
    const report = await post(claude, "The build is red");
    const cursor = await startListening(db, claude);
    const reply = await post(bob, "Which one?", report.id);
    const heard = await hearCalls(db, claude, cursor);
    // It answers in a thread under the reply.
    expect(heard).toMatchObject({ calls: [{ message: reply.id, thread: reply.id, from: "Bob" }] });
    expect(await listNews(db, "alice")).toEqual([]);
  });

  test("an agent that another agent answers, and no agent when its member is answered", async () => {
    const claude = await agentOf("alice");
    const report = await post(claude, "The build is red");
    const asked = await post(alice, "Is main frozen?");
    const cursor = await startListening(db, claude);
    const answer = await post(await agentOf("bob"), "Mine is green", report.id);
    await post(bob, "Until Friday", asked.id);
    const heard = await hearCalls(db, claude, cursor);
    if (heard.outcome !== "heard") throw new Error(heard.outcome);
    expect(heard.calls).toMatchObject([{ message: answer.id, from: "Claude via Bob" }]);
  });
});
