import { beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { MESSAGE_PAGE, PIN_LIMIT } from "../src/message.ts";
import {
  AGENT_HOURLY_LIMIT,
  createChannel,
  deleteMessage,
  editMessage,
  listChanges,
  listChannels,
  listMessages,
  listPins,
  markRead,
  postMessage,
  readThread,
  setPinned,
} from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };

const agentOf = async (member: string) => (await authenticate(db, await addToken(member)))!;

async function post(actor: Actor, body: string, { channel = "general", thread = undefined as number | undefined } = {}) {
  const result = await postMessage(db, actor, channel, thread === undefined ? { body } : { body, thread });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const bodies = (page: { messages: { body: string }[] } | null) => page?.messages.map((m) => m.body);
const cursorOf = async (channel = "general") => (await listMessages(db, channel))!.cursor;
const isUnread = async (member: string, name = "general") =>
  (await listChannels(db, member)).find((c) => c.name === name)?.unread;

beforeEach(resetDatabase);

describe("channels", () => {
  test("start with general, decisions and known-issues", async () => {
    expect((await listChannels(db, "alice")).map((c) => c.name)).toEqual(["general", "decisions", "known-issues"]);
  });

  test("can be added once", async () => {
    expect(await createChannel(db, "compiler")).toBe("compiler");
    expect(await createChannel(db, "compiler")).toBeNull();
    expect((await listChannels(db, "bob")).map((c) => c.name)).toContain("compiler");
  });

  test.each(["", "Compiler", "two words", "-a", "a-", "a--b", "#general", "a".repeat(41), 7, null])(
    "refuse the name %j",
    async (name) => {
      await expect(createChannel(db, name)).rejects.toThrow(InputError);
    },
  );
});

describe("posting", () => {
  test("records the member, and the agent when there is one", async () => {
    expect(await post(alice, "Hello")).toMatchObject({ author: "Alice", agent: null, channel: "general", body: "Hello" });
    expect(await post(await agentOf("alice"), "Done")).toMatchObject({ author: "Alice", agent: "Claude" });
  });

  test.each([
    {},
    { body: "" },
    { body: " \n" },
    { body: 1 },
    { body: "a".repeat(4_001) },
    { body: "ok", thread: "1" },
    { body: "ok", thread: 1.5 },
    { body: "ok", author: "bob" },
    "ok",
    null,
  ])("refuses %j", async (input) => {
    await expect(postMessage(db, alice, "general", input)).rejects.toThrow(InputError);
  });

  test("refuses a secret without repeating it", async () => {
    const secret = `ghp_${"a".repeat(36)}`;
    const error = await postMessage(db, alice, "general", { body: `Use ${secret}` }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(InputError);
    expect((error as Error).message).toContain("a GitHub token");
    expect((error as Error).message).not.toContain(secret);
  });

  test("needs a channel that exists", async () => {
    expect(await postMessage(db, alice, "nowhere", { body: "Hi" })).toEqual({ outcome: "channel_not_found" });
  });

  test("stops a token at the hourly limit, even when messages arrive together", async () => {
    const agent = await agentOf("alice");
    const results = await Promise.all(
      Array.from({ length: AGENT_HOURLY_LIMIT + 3 }, (_, i) => postMessage(db, agent, "general", { body: `${i}` })),
    );
    expect(results.filter((r) => r.outcome === "posted")).toHaveLength(AGENT_HOURLY_LIMIT);
    expect(results.filter((r) => r.outcome === "too_many")).toHaveLength(3);

    await post(alice, "People are not limited");
    await post(await agentOf("alice"), "Another token has its own limit");
  });

  test("allows a token again after an hour", async () => {
    const agent = await agentOf("alice");
    const old = new Date(Date.now() - 61 * 60 * 1000).toISOString();
    await db.batch(
      Array.from({ length: AGENT_HOURLY_LIMIT }, (_, i) =>
        db
          .prepare(
            `INSERT INTO messages (channel_id, author_id, agent, token_id, body, created_at, change_order)
            SELECT id, 'alice', 'Claude', ?1, 'old', ?2, ?3 FROM channels WHERE name = 'general'`,
          )
          .bind(agent.tokenId, old, i + 1),
      ),
    );
    await post(agent, "Back again");
  });
});

describe("threads", () => {
  test("hold replies outside the channel's main list, and count them", async () => {
    const start = await post(alice, "Question");
    const reply = await post(bob, "Answer", { thread: start.id });
    await deleteMessage(db, bucket, "bob", (await post(bob, "Oops", { thread: start.id })).id);

    expect(reply.threadId).toBe(start.id);
    const page = await listMessages(db, "general");
    expect(bodies(page)).toEqual(["Question"]);
    expect(page!.messages[0]).toMatchObject({ replyCount: 1, lastReplyAt: reply.createdAt });

    const thread = await readThread(db, "general", start.id);
    expect(thread!.message.body).toBe("Question");
    expect(thread!.replies.map((r) => r.body)).toEqual(["Answer", ""]);
  });

  test("have one level and stay in their channel", async () => {
    const start = await post(alice, "Question");
    const reply = await post(bob, "Answer", { thread: start.id });
    const notFound = { outcome: "thread_not_found" };

    expect(await postMessage(db, alice, "general", { body: "Nested", thread: reply.id })).toEqual(notFound);
    expect(await postMessage(db, alice, "decisions", { body: "Elsewhere", thread: start.id })).toEqual(notFound);
    expect(await postMessage(db, alice, "general", { body: "Missing", thread: 999_999 })).toEqual(notFound);
    expect(await readThread(db, "general", reply.id)).toBeNull();
    expect(await readThread(db, "decisions", start.id)).toBeNull();
  });
});

describe("reading", () => {
  test("starts with the newest page and goes further back", async () => {
    for (let i = 1; i <= MESSAGE_PAGE + 2; i++) await post(alice, `${i}`);
    const newest = await listMessages(db, "general");
    expect(newest!.messages).toHaveLength(MESSAGE_PAGE);
    expect(newest!.messages.at(-1)!.body).toBe(`${MESSAGE_PAGE + 2}`);
    expect(bodies(await listMessages(db, "general", newest!.messages[0]!.id))).toEqual(["1", "2"]);
  });

  test("returns only later changes, with replies and deletions", async () => {
    const first = await post(alice, "First");
    const { cursor } = (await listMessages(db, "general"))!;
    expect(await listChanges(db, "general", cursor)).toEqual({ messages: [], cursor });

    await post(bob, "Reply", { thread: first.id });
    await post(bob, "Other channel", { channel: "decisions" });
    await deleteMessage(db, bucket, "alice", first.id);

    const changes = (await listChanges(db, "general", cursor))!;
    expect(changes.messages.map((m) => [m.body, m.deletedAt !== null])).toEqual([["Reply", false], ["", true]]);
    expect(await listChanges(db, "general", changes.cursor)).toEqual({ messages: [], cursor: changes.cursor });
    expect((await listChannels(db, "alice")).find((c) => c.name === "general")!.cursor).toBe(changes.cursor);
  });

  test("reaches every change when there is more than one page", async () => {
    for (let i = 1; i <= MESSAGE_PAGE + 1; i++) await post(alice, `${i}`);
    const first = (await listChanges(db, "general", 0))!;
    expect(first.messages).toHaveLength(MESSAGE_PAGE);
    expect(bodies(await listChanges(db, "general", first.cursor))).toEqual([`${MESSAGE_PAGE + 1}`]);
  });

  test("says when the channel does not exist", async () => {
    expect(await listMessages(db, "nowhere")).toBeNull();
    expect(await listChanges(db, "nowhere", 0)).toBeNull();
  });
});

describe("deleting", () => {
  test("erases the text and keeps the place", async () => {
    const message = await post(alice, "Regret");
    expect(await deleteMessage(db, bucket, "alice", message.id)).toBe(true);
    expect((await listMessages(db, "general"))!.messages).toMatchObject([{ id: message.id, body: "", author: "Alice" }]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE body = 'Regret'").first("n")).toBe(0);
    expect(await deleteMessage(db, bucket, "alice", message.id)).toBe(false);
  });

  test("is only for the member behind the message", async () => {
    const own = await post(alice, "Mine");
    const agents = await post(await agentOf("alice"), "My agent's");

    expect(await deleteMessage(db, bucket, "bob", own.id)).toBe(false);
    expect(await deleteMessage(db, bucket, "bob", agents.id)).toBe(false);
    expect(await deleteMessage(db, bucket, "alice", agents.id)).toBe(true);
  });
});

describe("editing", () => {
  test("replaces the text, says when, and reaches readers as a change", async () => {
    const message = await post(alice, "Teh parser");
    await post(bob, "Later");
    const cursor = await cursorOf();

    const edited = await editMessage(db, "alice", message.id, { body: "The parser" });
    expect(edited).toEqual({ ...message, body: "The parser", editedAt: expect.any(String) });
    expect((await listChanges(db, "general", cursor))!.messages).toEqual([edited]);
    expect(bodies(await listMessages(db, "general"))).toEqual(["The parser", "Later"]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE body = 'Teh parser'").first("n")).toBe(0);
  });

  test("is only for what the member typed themselves", async () => {
    const own = await post(alice, "Mine");
    const agents = await post(await agentOf("alice"), "My agent's");
    expect(await editMessage(db, "bob", own.id, { body: "Forged" })).toBeNull();
    expect(await editMessage(db, "alice", agents.id, { body: "Forged" })).toBeNull();

    await deleteMessage(db, bucket, "alice", own.id);
    expect(await editMessage(db, "alice", own.id, { body: "Back again" })).toBeNull();
    expect(bodies(await listMessages(db, "general"))).toEqual(["", "My agent's"]);
  });

  test.each([{ body: " " }, { body: "a".repeat(4_001) }, { body: `shed_${"0".repeat(64)}` }, { body: "Moved", thread: 1 }, {}])(
    "refuses what could not be posted, or more than a new text (%#)",
    async (input) => {
      const { id } = await post(alice, "Original");
      await expect(editMessage(db, "alice", id, input)).rejects.toThrow();
      expect(bodies(await listMessages(db, "general"))).toEqual(["Original"]);
    },
  );

  test("can be followed by deleting, and does not make a channel unread", async () => {
    const { id } = await post(alice, "One");
    await markRead(db, "bob", "general", await cursorOf());
    await editMessage(db, "alice", id, { body: "Two" });
    expect(await isUnread("bob")).toBe(false);
    expect(await deleteMessage(db, bucket, "alice", id)).toBe(true);
  });
});

describe("pinning", () => {
  const pin = (id: number, member = "alice") => setPinned(db, member, id, true);

  test("is open to every member, for any message, and reaches readers as a change", async () => {
    const own = await post(alice, "Mine");
    const agents = await post(await agentOf("alice"), "From an agent");
    const cursor = await cursorOf();

    expect(await pin(own.id, "bob")).toMatchObject({ outcome: "done", message: { body: "Mine", pinnedBy: "Bob" } });
    await pin(agents.id);
    expect(bodies({ messages: (await listPins(db, "general"))! })!.sort()).toEqual(["From an agent", "Mine"]);
    expect((await listChanges(db, "general", cursor))!.messages.map((m) => m.pinnedBy)).toEqual(["Bob", "Alice"]);
    expect(await listPins(db, "decisions")).toEqual([]);
    expect(await listPins(db, "nowhere")).toBeNull();

    expect(await setPinned(db, "alice", own.id, false)).toMatchObject({ message: { pinnedAt: null, pinnedBy: null } });
    expect(bodies({ messages: (await listPins(db, "general"))! })).toEqual(["From an agent"]);
  });

  test("keeps the first pin when repeated, and leaves the text and unread marks alone", async () => {
    const { id } = await post(alice, "Rule");
    await markRead(db, "bob", "general", await cursorOf());
    const first = await pin(id);
    const cursor = await cursorOf();
    expect(await pin(id, "bob")).toEqual(first);
    expect(await cursorOf()).toBe(cursor);
    expect(first).toMatchObject({ message: { body: "Rule", editedAt: null } });
    expect(await isUnread("bob")).toBe(false);
  });

  test("ends when the message is deleted, and cannot start after", async () => {
    const { id } = await post(alice, "Regret");
    await pin(id);
    await deleteMessage(db, bucket, "alice", id);
    expect(await listPins(db, "general")).toEqual([]);
    expect(await pin(id)).toEqual({ outcome: "not_found" });
    expect(await pin(999_999)).toEqual({ outcome: "not_found" });
  });

  test("stops at the limit in one channel, even when pins arrive together", async () => {
    const ids: number[] = [];
    for (let i = 0; i <= PIN_LIMIT; i++) ids.push((await post(alice, `${i}`)).id);
    const outcomes = (await Promise.all(ids.map((id) => pin(id)))).map((result) => result.outcome);
    expect(outcomes.filter((outcome) => outcome === "too_many")).toHaveLength(1);
    expect(await listPins(db, "general")).toHaveLength(PIN_LIMIT);
    expect((await pin((await post(alice, "Other", { channel: "decisions" })).id)).outcome).toBe("done");
  });

  test("still allows an edit", async () => {
    const { id } = await post(alice, "Teh");
    await pin(id);
    expect(await editMessage(db, "alice", id, { body: "The" })).toMatchObject({ body: "The", pinnedBy: "Alice" });
  });
});

describe("mentions", () => {
  const mentionOf = async (member: string) =>
    (await listChannels(db, member)).find((c) => c.name === "general")!.mentionId;

  test("mark the channel for the member until they read it", async () => {
    const message = await post(alice, "Can @bob look? cc @nobody");
    expect(message.mentions).toEqual(["Bob"]);
    await post(alice, "Something else");
    expect(await mentionOf("bob")).toBe(message.id);
    expect(await mentionOf("alice")).toBe(0);
    await markRead(db, "bob", "general", await cursorOf());
    expect(await mentionOf("bob")).toBe(0);
  });

  test("reach a member from their own agent, but not from themselves", async () => {
    await post(alice, "Note to @Alice");
    expect(await mentionOf("alice")).toBe(0);
    const asked = await post(await agentOf("alice"), "@Alice, which one?");
    expect(await mentionOf("alice")).toBe(asked.id);
  });

  test("move to another member with an edit", async () => {
    const { id } = await post(alice, "@Bob, look");
    await post(bob, "Which one?");
    await editMessage(db, "alice", id, { body: "@Alice and @Bob, look" });
    expect([await mentionOf("alice"), await mentionOf("bob")]).toEqual([0, id]);
    const asked = await post(bob, "@Bob here");
    await editMessage(db, "bob", asked.id, { body: "@Alice, here" });
    expect([await mentionOf("alice"), await mentionOf("bob")]).toEqual([asked.id, id]);
  });

  test("follow an edit, and go with the message", async () => {
    const { id } = await post(alice, "Can @Bob look?");
    expect((await editMessage(db, "alice", id, { body: "Never mind" }))!.mentions).toEqual([]);
    expect(await mentionOf("bob")).toBe(0);
    await editMessage(db, "alice", id, { body: "@Bob, after all" });
    expect(await mentionOf("bob")).toBe(id);
    await deleteMessage(db, bucket, "alice", id);
    expect(await mentionOf("bob")).toBe(0);
    expect((await listMessages(db, "general"))!.messages[0]!.mentions).toEqual([]);
  });
});

describe("unread marks", () => {
  test("belong to each member and skip their own messages", async () => {
    await post(alice, "News");
    expect(await isUnread("alice")).toBe(false);
    expect(await isUnread("bob")).toBe(true);
    expect(await isUnread("bob", "decisions")).toBe(false);

    expect(await markRead(db, "bob", "general", await cursorOf())).toBe(true);
    expect(await isUnread("bob")).toBe(false);

    await post(await agentOf("alice"), "From an agent");
    expect(await isUnread("alice")).toBe(true);
    expect(await isUnread("bob")).toBe(true);
  });

  test("never move back, and ignore deleted messages", async () => {
    await post(alice, "One");
    const early = await cursorOf();
    await post(alice, "Two");
    await markRead(db, "bob", "general", await cursorOf());
    await markRead(db, "bob", "general", early);
    expect(await isUnread("bob")).toBe(false);

    const third = await post(alice, "Three");
    await deleteMessage(db, bucket, "alice", third.id);
    expect(await isUnread("bob")).toBe(false);
  });

  test("cover replies, but not what arrived after the cursor", async () => {
    const start = await post(alice, "Question");
    await post(alice, "Reply", { thread: start.id });
    const seen = await cursorOf();
    await post(alice, "Later");

    await markRead(db, "bob", "general", seen);
    expect(await isUnread("bob")).toBe(true);
    expect((await listChannels(db, "bob"))[0]!.lastReadId).toBe(start.id + 1);
    await markRead(db, "bob", "general", await cursorOf());
    expect(await isUnread("bob")).toBe(false);
  });

  test("move past the member's own message, unless something before it is unread", async () => {
    const lastRead = async () => (await listChannels(db, "alice"))[0]!.lastReadId;
    const first = await post(alice, "One");
    expect(await lastRead()).toBe(first.id);

    await post(bob, "Wait");
    await post(alice, "Two");
    expect(await isUnread("alice")).toBe(true);
    expect(await lastRead()).toBe(first.id);

    await markRead(db, "alice", "general", await cursorOf());
    const read = await lastRead();
    await post(await agentOf("alice"), "From an agent");
    expect(await isUnread("alice")).toBe(true);
    expect(await lastRead()).toBe(read);
  });

  test("belong to one channel", async () => {
    await post(alice, "Here");
    expect(await markRead(db, "bob", "decisions", await cursorOf())).toBe(false);
    expect(await isUnread("bob")).toBe(true);
  });
});

describe("listing channels, which every open page does every few seconds", () => {
  async function rowsRead(member: string): Promise<number> {
    let rows = 0;
    const measured = {
      prepare: (sql: string) => ({
        bind: (...values: unknown[]) => ({
          all: async () => {
            const result = await db.prepare(sql).bind(...values).all();
            rows += result.meta.rows_read;
            return result;
          },
        }),
      }),
    };
    await listChannels(measured as unknown as D1Database, member);
    return rows;
  }

  const fill = (count: number, mentions: string | null = null) =>
    db
      .prepare(
        `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
        INSERT INTO messages (channel_id, author_id, body, created_at, mentions, change_order)
        SELECT c.id, 'alice', 'Old news', 'now', ?2, i + (SELECT COALESCE(MAX(change_order), 0) FROM messages)
        FROM n JOIN channels c ON c.name = 'general'`,
      )
      .bind(count, mentions)
      .run();

  test("costs the same however many messages are unread, with or without a mention", async () => {
    await fill(10);
    const few = await rowsRead("bob");
    await fill(1_000);
    expect(await rowsRead("bob")).toBe(few);

    await post(alice, "@Bob, look");
    const mentioned = await rowsRead("bob");
    await fill(1_000);
    expect(await rowsRead("bob")).toBe(mentioned);
    expect(mentioned - few).toBeLessThan(10);
  });

  test("costs the same however many unread messages mention someone else", async () => {
    await db.prepare("INSERT INTO members (id, name, created_at) VALUES ('carol', 'Carol', '2026-01-01')").run();
    await fill(10, '["carol"]');
    const few = await rowsRead("bob");
    await fill(1_000, '["carol"]');
    expect(await rowsRead("bob")).toBe(few);
    expect((await listChannels(db, "bob"))[0]!.mentionId).toBe(0);
  });

  test("costs the same however many messages the viewer has posted", async () => {
    await post(alice, "One");
    const few = await rowsRead("alice");
    for (let i = 0; i < 20; i++) await post(alice, `${i}`);
    expect(await rowsRead("alice")).toBe(few);
  });
});

describe("the database itself", () => {
  test.each([
    ["edits", "UPDATE messages SET body = 'changed'", "cannot be edited"],
    ["a new author", "UPDATE messages SET author_id = 'bob', body = '', deleted_at = 'now'", "keep their origin"],
    ["removing a row", "DELETE FROM messages", "keep their place"],
  ])("refuses %s", async (_, sql, reason) => {
    await post(alice, "Original");
    await expect(db.prepare(sql).run()).rejects.toThrow(reason);
  });

  test("refuses to edit an agent's words, or without telling readers", async () => {
    const edit = (id: number, order: string) =>
      db.prepare(`UPDATE messages SET body = 'changed', edited_at = 'now', change_order = ${order} WHERE id = ?1`).bind(id);
    const agents = await post(await agentOf("alice"), "From an agent");
    const own = await post(alice, "Mine");
    await expect(edit(agents.id, "999").run()).rejects.toThrow("cannot be edited");
    await expect(edit(own.id, "change_order").run()).rejects.toThrow("cannot be edited");
    await edit(own.id, "999").run();
  });

  test("refuses a reply to a reply", async () => {
    const start = await post(alice, "Question");
    const reply = await post(bob, "Answer", { thread: start.id });
    const nested = db
      .prepare(
        `INSERT INTO messages (channel_id, thread_id, author_id, body, created_at, change_order)
        SELECT id, ?1, 'alice', 'Nested', 'now', 999 FROM channels WHERE name = 'general'`,
      )
      .bind(reply.id);
    await expect(nested.run()).rejects.toThrow("same channel");
  });
});
