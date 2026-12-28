import { beforeEach, describe, expect, test } from "vitest";
import type { Decision } from "../src/decision.ts";
import {
  changeProposal,
  countProposals,
  getDecision,
  listDecisions,
  proposeDecision,
  recordDecision,
  settleProposal,
} from "../src/decisions.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import {
  AGENT_HOURLY_LIMIT,
  deleteMessage,
  editMessage,
  listChanges,
  listChannels,
  listMessages,
  postMessage,
  readThread,
  searchMessages,
} from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };
const content = { outcome: "Error codes are never reused", reason: "People search for them." };

const agentOf = async (member: string) => (await authenticate(db, await addToken(member)))!;
const all = () => listDecisions(db, ["proposed", "decided", "dropped", "replaced"]);
const posts = async (channel = "decisions") => (await listMessages(db, channel))!.messages;
const cursorOf = async (channel = "decisions") => (await listMessages(db, channel))!.cursor;
const changedSince = async (cursor: number, channel = "decisions") =>
  (await listChanges(db, channel, cursor))!.messages.map(({ id }) => id);

async function propose(input: object = {}, actor: Actor = alice, channel = "decisions"): Promise<Decision> {
  const result = await proposeDecision(db, actor, channel, { ...content, ...input });
  if (result.outcome !== "saved") throw new Error(result.outcome);
  return result.decision;
}

async function record(input: object = {}): Promise<Decision> {
  const result = await recordDecision(db, "alice", "decisions", { ...content, ...input });
  if (result.outcome !== "saved") throw new Error(result.outcome);
  return result.decision;
}

const settle = ({ id, revision }: Decision, state: "decided" | "dropped" = "decided", member = "bob") =>
  settleProposal(db, member, id, state, revision);

async function startThread(channel = "general"): Promise<number> {
  const result = await postMessage(db, bob, channel, { body: "Can we reuse error codes?" });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message.id;
}

beforeEach(resetDatabase);

describe("proposing", () => {
  test("a person or an agent can, and the owner is their member unless they name one", async () => {
    expect(await propose()).toMatchObject({ ...content, state: "proposed", author: "Alice", agent: null, owner: "Alice" });
    expect(await propose({ owner: "bob" }, await agentOf("alice"))).toMatchObject({
      author: "Alice",
      agent: "Claude",
      owner: "Bob",
      settledBy: null,
    });
  });

  test("starts a thread when there is none", async () => {
    const { threadId, channel } = await propose();
    expect(channel).toBe("decisions");
    expect(await posts()).toMatchObject([{ id: threadId, threadId: null, body: "Proposed a decision", author: "Alice" }]);
  });

  test("replies in the thread it came from, and shows that thread as changed", async () => {
    const thread = await startThread();
    const cursor = await cursorOf("general");
    expect(await propose({ thread }, alice, "general")).toMatchObject({ threadId: thread, channel: "general" });

    const { replies } = (await readThread(db, "general", thread))!;
    expect(replies).toMatchObject([{ body: "Proposed a decision", author: "Alice" }]);
    expect(await changedSince(cursor, "general")).toEqual([replies[0]!.id, thread]);
  });

  test("a thread can lead to several decisions", async () => {
    const thread = await startThread();
    const [first, second] = [await propose({ thread }, alice, "general"), await propose({ thread }, bob, "general")];
    expect([first.threadId, second.threadId]).toEqual([thread, thread]);
    expect(second.id).toBe(first.id + 1);
  });

  test("refuses a channel or thread that is not there, and saves nothing", async () => {
    const thread = await startThread();
    const reply = await postMessage(db, alice, "general", { body: "No", thread });
    const replyId = reply.outcome === "posted" ? reply.message.id : 0;

    expect(await proposeDecision(db, alice, "nowhere", content)).toEqual({ outcome: "channel_not_found" });
    for (const [channel, id] of [["decisions", thread], ["general", replyId], ["general", 999_999]] as const) {
      expect(await proposeDecision(db, alice, channel, { ...content, thread: id })).toEqual({ outcome: "thread_not_found" });
    }
    expect(await all()).toEqual([]);
    expect(await posts()).toEqual([]);
  });

  test("counts towards an agent's posts, and saves nothing past the limit", async () => {
    const agent = await agentOf("alice");
    for (let i = 1; i < AGENT_HOURLY_LIMIT; i++) await postMessage(db, agent, "general", { body: "Hello" });
    await propose({}, agent);
    expect(await proposeDecision(db, agent, "decisions", content)).toEqual({ outcome: "too_many" });
    expect(await all()).toHaveLength(1);
    expect(await posts()).toHaveLength(1);
  });

  test("proposals sent at the same moment each get their own number and thread", async () => {
    const saved = await Promise.all([propose(), propose({}, bob), propose()]);
    expect(new Set(saved.map(({ id }) => id)).size).toBe(3);
    expect(new Set(saved.map(({ threadId }) => threadId)).size).toBe(3);
  });

  test("puts the outcome on one line", async () => {
    expect((await propose({ outcome: " Error codes\n are  kept " })).outcome).toBe("Error codes are kept");
  });

  test.each([
    { outcome: "" },
    { outcome: "\n" },
    { outcome: "a".repeat(201) },
    { reason: " " },
    { reason: undefined },
    { reason: "a".repeat(10_001) },
    { owner: "nobody" },
    { owner: null },
    { replaces: "1" },
    { replaces: 999 },
    { thread: "1" },
    { state: "decided" },
    { reason: `Use ghp_${"a".repeat(36)}` },
    { outcome: `Use ghp_${"a".repeat(36)}` },
  ])("refuses %j", async (input) => {
    await expect(proposeDecision(db, alice, "decisions", { ...content, ...input })).rejects.toThrow(InputError);
    expect(await posts()).toEqual([]);
  });
});

describe("changing a proposal", () => {
  test("any person can, and it says who did it last", async () => {
    const { id, revision } = await propose();
    const result = await changeProposal(db, bob, id, { revision, outcome: "Error codes can be reused", owner: "Bob" });
    expect(result).toMatchObject({
      outcome: "saved",
      decision: {
        outcome: "Error codes can be reused",
        reason: content.reason,
        owner: "Bob",
        author: "Alice",
        editedBy: "Bob",
        editedAgent: null,
        revision: revision + 1,
      },
    });
  });

  test("an agent can change its own member's, and nobody else's", async () => {
    const { id, revision } = await propose();
    expect(await changeProposal(db, await agentOf("bob"), id, { revision, reason: "Because" })).toEqual({
      outcome: "not_found",
    });
    expect(await getDecision(db, id)).toMatchObject({ reason: content.reason, revision });
    expect(await changeProposal(db, await agentOf("alice"), id, { revision, reason: "Because" })).toMatchObject({
      outcome: "saved",
      decision: { reason: "Because", editedBy: "Alice", editedAgent: "Claude" },
    });
  });

  test("never overwrites a change that was not read", async () => {
    const { id, revision } = await propose();
    await changeProposal(db, bob, id, { revision, reason: "First" });
    expect(await changeProposal(db, alice, id, { revision, reason: "Second" })).toMatchObject({
      outcome: "changed",
      decision: { reason: "First" },
    });
  });

  test("shows its thread as changed only when something was saved", async () => {
    const { id, revision, threadId } = await propose();
    const cursor = await cursorOf();
    await changeProposal(db, alice, id, { revision: revision + 1, reason: "Refused" });
    expect(await changedSince(cursor)).toEqual([]);
    await changeProposal(db, alice, id, { revision, reason: "Saved" });
    expect(await changedSince(cursor)).toEqual([threadId]);
  });

  test("can add and remove the decision it replaces", async () => {
    const older = await record();
    const { id, revision } = await propose();
    expect(await changeProposal(db, alice, id, { revision, replaces: older.id })).toMatchObject({
      decision: { replaces: { id: older.id, outcome: older.outcome } },
    });
    expect(await changeProposal(db, alice, id, { revision: revision + 1, reason: "Same" })).toMatchObject({
      decision: { replaces: { id: older.id } },
    });
    expect(await changeProposal(db, alice, id, { revision: revision + 2, replaces: null })).toMatchObject({
      decision: { replaces: null },
    });
  });

  test("refuses an empty change, a missing revision and a decision that is not there", async () => {
    const { id, revision } = await propose();
    for (const input of [{ revision }, { reason: "No revision" }, { revision, thread: 1 }, { revision, replaces: id }]) {
      await expect(changeProposal(db, alice, id, input)).rejects.toThrow(InputError);
    }
    expect(await changeProposal(db, alice, 999, { revision, reason: "Why" })).toEqual({ outcome: "not_found" });
  });
});

describe("settling", () => {
  test.each([
    ["decided", "Marked this as decided"],
    ["dropped", "Dropped this proposal"],
  ] as const)("any person can mark a proposal %s, and its thread says so", async (state, body) => {
    const proposal = await propose({}, await agentOf("alice"));
    const cursor = await cursorOf();
    expect(await settle(proposal, state)).toMatchObject({ outcome: "settled", decision: { state, settledBy: "Bob" } });

    const { replies } = (await readThread(db, "decisions", proposal.threadId))!;
    expect(replies).toMatchObject([{ body, author: "Bob", agent: null }]);
    expect(await changedSince(cursor)).toEqual([replies[0]!.id, proposal.threadId]);
  });

  test("refuses wording that was not read", async () => {
    const proposal = await propose();
    await changeProposal(db, alice, proposal.id, { revision: proposal.revision, outcome: "Something else" });
    const cursor = await cursorOf();
    expect(await settle(proposal)).toMatchObject({ outcome: "changed", decision: { outcome: "Something else" } });
    expect(await changedSince(cursor)).toEqual([]);
  });

  test("happens once, even when two people do it at the same moment", async () => {
    const proposal = await propose();
    const results = await Promise.all([settle(proposal), settle(proposal, "dropped", "alice"), settle(proposal)]);
    expect(results.map(({ outcome }) => outcome).sort()).toEqual(["already_settled", "already_settled", "settled"]);
    expect((await readThread(db, "decisions", proposal.threadId))!.replies).toHaveLength(1);
  });

  test("a settled decision cannot change, whoever asks", async () => {
    for (const state of ["decided", "dropped"] as const) {
      const proposal = await propose();
      await settle(proposal, state);
      expect(await changeProposal(db, alice, proposal.id, { revision: proposal.revision, reason: "Late" })).toMatchObject({
        outcome: "already_settled",
      });
      for (const sql of ["UPDATE decisions SET owner_id = 'bob' WHERE id = ?", "DELETE FROM decisions WHERE id = ?"]) {
        await expect(db.prepare(sql).bind(proposal.id).run()).rejects.toThrow(/settled decisions|cannot be deleted/);
      }
    }
  });

  test("what is already agreed can be recorded in one step", async () => {
    const decision = await record({ owner: "Bob" });
    expect(decision).toMatchObject({ state: "decided", owner: "Bob", settledBy: "Alice" });
    expect(await posts()).toMatchObject([{ id: decision.threadId, body: "Recorded a decision" }]);
  });

  test("there is no such decision", async () => {
    expect(await settleProposal(db, "alice", 999, "decided", 1)).toEqual({ outcome: "not_found" });
  });
});

describe("replacing", () => {
  test("takes over once the newer one is decided, and both stay readable", async () => {
    const older = await record();
    const newer = await propose({ outcome: "Error codes can be reused", replaces: older.id });
    expect(await getDecision(db, older.id)).toMatchObject({ state: "decided", replacedBy: null });

    const cursor = await cursorOf();
    await settle(newer);
    expect(await getDecision(db, older.id)).toMatchObject({
      ...content,
      state: "replaced",
      replacedBy: { id: newer.id, outcome: newer.outcome },
    });
    expect(await getDecision(db, newer.id)).toMatchObject({ state: "decided", replaces: { id: older.id } });
    expect(await changedSince(cursor)).toEqual(expect.arrayContaining([older.threadId, newer.threadId]));
  });

  test("dropping the newer one leaves the older in force", async () => {
    const older = await record();
    await settle(await propose({ replaces: older.id }), "dropped");
    expect(await getDecision(db, older.id)).toMatchObject({ state: "decided", replacedBy: null });
  });

  test("only one can replace a decision, and the other learns which did", async () => {
    const older = await record();
    const [first, second] = [await propose({ replaces: older.id }), await propose({ replaces: older.id }, bob)];
    await settle(first);
    expect(await settle(second)).toMatchObject({ outcome: "conflict", current: { id: first.id } });
    expect(await getDecision(db, second.id)).toMatchObject({ state: "proposed" });
    expect((await settle(second, "dropped")).outcome).toBe("settled");
  });

  test("only a decision in force can be replaced", async () => {
    const [proposed, dropped, older] = [await propose(), await propose(), await record()];
    await settle(dropped, "dropped");
    await record({ replaces: older.id });
    const before = await posts();
    for (const { id } of [proposed, dropped, older]) {
      await expect(propose({ replaces: id })).rejects.toThrow(InputError);
      await expect(record({ replaces: id })).rejects.toThrow(InputError);
    }
    expect(await posts()).toEqual(before);
  });
});

describe("the posts about a decision", () => {
  test("mention the owner, unless the owner did it", async () => {
    const mentionOf = async (member: string) =>
      (await listChannels(db, member)).find(({ name }) => name === "decisions")!.mentionId;
    const proposal = await propose();
    expect(await mentionOf("alice")).toBe(0);
    await settle(proposal);
    expect(await mentionOf("alice")).toBeGreaterThan(proposal.threadId);
    expect(await mentionOf("bob")).toBe(0);
    await propose({ owner: "Bob" });
    expect(await mentionOf("bob")).toBeGreaterThan(0);
  });

  test("cannot be edited, and are not found by a search", async () => {
    const { threadId } = await propose();
    expect(await editMessage(db, "alice", threadId, { body: "Marked this as decided" })).toBeNull();
    expect(await searchMessages(db, ["decision"])).toEqual([]);
    await expect(
      db.prepare("UPDATE messages SET body = 'x', edited_at = 'now', change_order = 999 WHERE id = ?").bind(threadId).run(),
    ).rejects.toThrow("cannot be edited");
  });

  test("can be deleted, which leaves the decision as it was", async () => {
    const proposal = await propose();
    await deleteMessage(db, bucket, "alice", proposal.threadId);
    expect(await getDecision(db, proposal.id)).toEqual(proposal);
    expect((await settle(proposal)).outcome).toBe("settled");
  });
});

test("the list starts with proposals, then the latest settled, and keeps to the states asked for", async () => {
  const [older, dropped, open] = [await record(), await propose(), await propose()];
  await settle(dropped, "dropped");
  const newer = await record({ replaces: older.id });
  const ids = async (...states: Decision["state"][]) => (await listDecisions(db, states)).map(({ id }) => id);

  expect((await all())[0]!.id).toBe(open.id);
  expect(await ids("proposed", "decided")).toEqual([open.id, newer.id]);
  expect((await ids("dropped", "replaced")).sort()).toEqual([older.id, dropped.id]);
});

test("counting a member's open proposals costs the same however many decisions there are", async () => {
  async function count() {
    let rows = 0;
    const measured = {
      prepare: (sql: string) => ({
        bind: (...values: unknown[]) => ({
          first: async (column: string) => {
            const { results, meta } = await db.prepare(sql).bind(...values).all();
            rows = meta.rows_read;
            return results[0]![column];
          },
        }),
      }),
    };
    return { count: await countProposals(measured as unknown as D1Database, "bob"), rows };
  }
  await proposeDecision(db, alice, "decisions", { ...content, owner: "Bob" });
  const few = await count();
  expect(few.count).toBe(1);
  for (let i = 0; i < 10; i++) await recordDecision(db, "bob", "decisions", content);
  await proposeDecision(db, alice, "decisions", content);
  expect(await count()).toEqual(few);
});
