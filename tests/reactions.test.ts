import { beforeEach, describe, expect, test } from "vitest";
import { hearCalls, startListening } from "../src/calls.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { removeLeaks } from "../src/leaks.ts";
import {
  deleteMessage,
  editMessage,
  listChanges,
  listChannels,
  listMessages,
  markRead,
  postMessage,
  react,
  readThread,
  setPinned,
  takeReactionBack,
} from "../src/messages.ts";
import { listNews } from "../src/news.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };

const agentOf = async (member: string) => (await authenticate(db, await addToken(member)))!;

async function post(actor: Actor, body: string, thread?: number) {
  const result = await postMessage(db, actor, "general", thread === undefined ? { body } : { body, thread });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const like = (member: string, id: number) => react(db, member, id, { kind: "like" });
const cursorOf = async () => (await listMessages(db, "general"))!.cursor;
const countStored = () => db.prepare("SELECT COUNT(*) AS count FROM reactions").first<number>("count");

beforeEach(resetDatabase);

describe("reacting", () => {
  test("shows who chose each kind, always in the same order", async () => {
    const { id, reactions } = await post(alice, "It ships tonight");
    expect(reactions).toEqual([]);
    await react(db, "bob", id, { kind: "funny" });
    expect((await like("alice", id))?.reactions).toEqual([{ kind: "like", by: ["Alice"] }, { kind: "funny", by: ["Bob"] }]);
    await like("bob", id);
    expect((await listMessages(db, "general"))!.messages[0]!.reactions).toEqual([{ kind: "like", by: ["Alice", "Bob"] }]);
  });

  test("is open to anyone on any message, replies and an agent's posts included", async () => {
    const start = await post(await agentOf("alice"), "Tests pass");
    const reply = await post(alice, "Good", start.id);
    await like("alice", start.id);
    await react(db, "bob", reply.id, { kind: "love" });
    const thread = (await readThread(db, "general", start.id))!;
    expect(thread.message.reactions).toEqual([{ kind: "like", by: ["Alice"] }]);
    expect(thread.replies[0]!.reactions).toEqual([{ kind: "love", by: ["Bob"] }]);
  });

  test("again with another kind replaces the first, and leaves other people's alone", async () => {
    const { id } = await post(alice, "Drop the old config?");
    await like("alice", id);
    await like("bob", id);
    expect((await react(db, "bob", id, { kind: "dislike" }))?.reactions).toEqual([
      { kind: "like", by: ["Alice"] },
      { kind: "dislike", by: ["Bob"] },
    ]);
    expect(await countStored()).toBe(2);
  });

  test("twice at the same moment leaves one", async () => {
    const { id } = await post(alice, "Hi");
    await Promise.all(["like", "love", "funny", "dislike"].map((kind) => react(db, "bob", id, { kind })));
    expect(await countStored()).toBe(1);
  });

  test("can be taken back, by the person themselves", async () => {
    const { id } = await post(alice, "Hi");
    await like("alice", id);
    await like("bob", id);
    expect((await takeReactionBack(db, "bob", id))?.reactions).toEqual([{ kind: "like", by: ["Alice"] }]);
    expect((await takeReactionBack(db, "alice", id))?.reactions).toEqual([]);
  });

  test.each([undefined, null, "like", {}, { kind: "angry" }, { kind: "Like" }, { kind: ["like"] }, { kind: "like", member: "alice" }])(
    "refuses %j",
    async (input) => {
      const { id } = await post(alice, "Hi");
      await expect(react(db, "bob", id, input)).rejects.toThrow(InputError);
      expect(await countStored()).toBe(0);
    },
  );
});

describe("readers", () => {
  test("see each change once, and nothing when it changes nothing", async () => {
    const { id } = await post(alice, "Hi");
    const changesOf = async (change: () => Promise<unknown>) => {
      const cursor = await cursorOf();
      await change();
      return (await listChanges(db, "general", cursor))!.messages.map((message) => message.reactions);
    };
    expect(await changesOf(() => takeReactionBack(db, "bob", id))).toEqual([]);
    expect(await changesOf(() => like("bob", id))).toEqual([[{ kind: "like", by: ["Bob"] }]]);
    expect(await changesOf(() => like("bob", id))).toEqual([]);
    expect(await changesOf(() => react(db, "bob", id, { kind: "love" }))).toEqual([[{ kind: "love", by: ["Bob"] }]]);
    expect(await changesOf(() => takeReactionBack(db, "bob", id))).toEqual([[]]);
  });

  test("are not interrupted: nothing unread, no news, and no agent is called", async () => {
    const claude = await agentOf("alice");
    const { id } = await post(bob, "@Alice and @Claude via Alice, hi");
    await post(claude, "Here", id);
    for (const member of ["alice", "bob"]) await markRead(db, member, "general", await cursorOf());
    const state = async () => ({
      channels: (await listChannels(db, "alice")).map(({ cursor, ...channel }) => channel),
      news: (await listNews(db, "alice")).map((news) => [news.message.id, news.newCount]),
    });
    const before = await state();
    expect(before.news).toHaveLength(1);
    const cursor = await startListening(db, claude);

    await like("bob", id);
    expect(await state()).toEqual(before);
    expect(await hearCalls(db, claude, cursor)).toMatchObject({ outcome: "heard", calls: [] });
  });
});

describe("a message", () => {
  test("loses its reactions when it is deleted, and takes no more", async () => {
    const { id } = await post(alice, "Regret");
    await like("bob", id);
    await deleteMessage(db, bucket, "alice", id);
    expect(await countStored()).toBe(0);
    expect((await listMessages(db, "general"))!.messages[0]!.reactions).toEqual([]);

    const cursor = await cursorOf();
    expect(await like("bob", id)).toBeNull();
    expect(await takeReactionBack(db, "bob", id)).toBeNull();
    expect(await cursorOf()).toBe(cursor);
    const insert = db.prepare("INSERT INTO reactions (message_id, member_id, kind, created_at) VALUES (?1, 'bob', 'like', 'now')");
    await expect(insert.bind(id).run()).rejects.toThrow("a deleted message takes no reactions");
  });

  test("that does not exist takes none", async () => {
    expect(await like("bob", 999_999)).toBeNull();
    expect(await takeReactionBack(db, "bob", 999_999)).toBeNull();
    expect(await like("bob", Number.NaN)).toBeNull();
  });

  test("keeps them when it is edited, pinned or loses a leaked key", async () => {
    const { id } = await post(alice, "Use hunter2-9f2c-71ab");
    await like("bob", id);
    await editMessage(db, "alice", id, { body: "Please use hunter2-9f2c-71ab" });
    await setPinned(db, "bob", id, true);
    await removeLeaks(db, "bob", { key: "hunter2-9f2c-71ab" });
    expect((await listMessages(db, "general"))!.messages[0]).toMatchObject({
      body: "Please use [removed]",
      reactions: [{ kind: "like", by: ["Bob"] }],
    });
  });
});
