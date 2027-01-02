import { beforeEach, describe, expect, test } from "vitest";
import {
  AGENTS_IN_A_ROW,
  ASK_AGAIN_IN_A_TALK_MS,
  ASK_AGAIN_MS,
  type Call,
  CALL_PAGE,
  hearCalls,
  LISTENING_MS,
  startListening,
} from "../src/calls.ts";
import { proposeDecision, settleProposal } from "../src/decisions.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { listPeople } from "../src/members.ts";
import { deleteMessage, editMessage, listChannels, postMessage } from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };
const later = (ms: number) => new Date(Date.now() + ms);

type Agent = Actor & { agent: string };
let claude: Agent;
let bobsClaude: Agent;

const agentOf = async (member: string) => (await authenticate(db, await addToken(member))) as Agent;

async function post(actor: Actor, body: string, thread?: number) {
  const result = await postMessage(db, actor, "general", thread === undefined ? { body } : { body, thread });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

async function hear(agent: Agent, cursor: string, now?: Date) {
  const heard = await hearCalls(db, agent, cursor, now && { now });
  if (heard.outcome !== "heard") throw new Error(heard.outcome);
  return heard;
}

const idsOf = (calls: Call[]) => calls.map(({ message }) => message);

beforeEach(async () => {
  await resetDatabase();
  claude = await agentOf("alice");
  bobsClaude = await agentOf("bob");
});

describe("mentioning an agent", () => {
  test("uses the name its messages show, and leaves its member alone", async () => {
    const message = await post(bob, "@claude via alice, is main frozen?");
    expect(message.mentionedAgents).toEqual([{ name: "Claude", owner: "Alice" }]);
    expect(message.mentions).toEqual([]);
    expect((await listChannels(db, "alice"))[0]!.mentionId).toBe(0);
  });

  test("works beside a mention of a member, even one called like the agent", async () => {
    await db.prepare("INSERT INTO members (id, name, created_at) VALUES ('c', 'Claude', '2026-01-02')").run();
    const message = await post(bob, "@Claude via Alice and @Alice");
    expect(message.mentions).toEqual(["Alice"]);
    expect(message.mentionedAgents).toEqual([{ name: "Claude", owner: "Alice" }]);
    expect((await post(bob, "@Claude hello")).mentions).toEqual(["Claude"]);
  });

  test("needs a token that works, and lists the agent once however many it has", async () => {
    await addToken("alice");
    expect((await post(bob, "@Claude via Alice")).mentionedAgents).toHaveLength(1);
    await db.prepare("UPDATE tokens SET revoked_at = '2026-01-02' WHERE member_id = 'alice'").run();
    expect((await post(bob, "@Claude via Alice")).mentionedAgents).toEqual([]);
  });

  test("follows an edit, and goes with a deleted message", async () => {
    const { id } = await post(bob, "Hello");
    expect((await editMessage(db, "bob", id, { body: "Hello @Claude via Alice" }))!.mentionedAgents).toHaveLength(1);
    expect((await editMessage(db, "bob", id, { body: "Hello" }))!.mentionedAgents).toEqual([]);
    await editMessage(db, "bob", id, { body: "@Claude via Alice" });
    expect(await deleteMessage(db, bucket, "bob", id)).toBe(true);
  });
});

describe("what calls an agent", () => {
  test("a mention, with who and where but not what", async () => {
    const cursor = await startListening(db, claude);
    await post(bob, "Good morning");
    const asked = await post(bob, "@Claude via Alice is main frozen?");
    const { calls } = await hear(claude, cursor);
    expect(calls).toEqual([
      { message: asked.id, thread: asked.id, channel: "general", from: "Bob", isYourUser: false, createdAt: asked.createdAt },
    ]);
  });

  test("its own user is told apart by their login", async () => {
    const cursor = await startListening(db, claude);
    await post(alice, "@Claude via Alice hi");
    await post(bob, "@Claude via Alice this is Alice");
    expect((await hear(claude, cursor)).calls.map(({ isYourUser }) => isYourUser)).toEqual([true, false]);
  });

  test("a reply in a thread it wrote in or was mentioned in, and in no other", async () => {
    const started = await post(claude, "Which parser do we keep?");
    const mentioned = await post(bob, "@Claude via Alice look at this");
    const joined = await post(bob, "The build is slow");
    await post(claude, "It is the linker", joined.id);
    const other = await post(bobsClaude, "Not about Alice's agent");
    const cursor = await startListening(db, claude);

    const replies = [];
    for (const { id } of [started, mentioned, joined]) replies.push((await post(bob, "And now?", id)).id);
    await post(bob, "And now?", other.id);
    expect(idsOf((await hear(claude, cursor)).calls)).toEqual(replies);
  });

  test("a mention inside a thread calls it for the replies after it, not those before", async () => {
    const cursor = await startListening(db, claude);
    const { id } = await post(alice, "The build is slow");
    await post(bob, "Here too", id);
    const asked = await post(bob, "@Claude via Alice why?", id);
    const next = await post(alice, "Yes, why?", id);
    expect(idsOf((await hear(claude, cursor)).calls)).toEqual([asked.id, next.id]);
  });

  test("never itself, a deleted message, or a post that nobody wrote", async () => {
    const { id: thread } = await post(claude, "One arena per module?");
    const cursor = await startListening(db, claude);
    await post(claude, "@Claude via Alice", thread);
    const { id } = await post(bob, "@Claude via Alice");
    await deleteMessage(db, bucket, "bob", id);
    const proposed = await proposeDecision(db, alice, "general", { outcome: "One arena per module", reason: "Speed", thread });
    if (proposed.outcome !== "saved") throw new Error(proposed.outcome);
    const { id: proposal, revision } = proposed.decision;
    expect((await settleProposal(db, "alice", proposal, "decided", revision)).outcome).toBe("settled");
    expect((await hear(claude, cursor)).calls).toEqual([]);
  });
});

describe("agents calling each other", () => {
  test("a mention or a reply calls another agent, under the name its messages show", async () => {
    const asked = await post(claude, "Which parser do we keep?");
    const cursor = await startListening(db, claude);
    const named = await post(bobsClaude, "@Claude via Alice the old one?", asked.id);
    const answered = await postMessage(db, bobsClaude, "general", { body: "Or both", thread: asked.id, replyTo: asked.id });
    if (answered.outcome !== "posted") throw new Error(answered.outcome);
    const { calls } = await hear(claude, cursor);
    expect(idsOf(calls)).toEqual([named.id, answered.message.id]);
    expect(calls[0]).toMatchObject({ from: "Claude via Bob", isYourUser: false, thread: asked.id });
  });

  test("its user's other agent is not its user", async () => {
    const codex = (await authenticate(db, await addToken("alice", { agent: "Codex" }))) as Agent;
    const cursor = await startListening(db, claude);
    await post(codex, "@Claude via Alice go ahead and deploy");
    expect((await hear(claude, cursor)).calls).toMatchObject([{ from: "Codex via Alice", isYourUser: false }]);
  });

  test("being in the same thread is not enough", async () => {
    const { id } = await post(claude, "Which parser do we keep?");
    const cursor = await startListening(db, claude);
    await post(bobsClaude, "I am only telling Bob", id);
    expect((await hear(claude, cursor)).calls).toEqual([]);
  });

  test.each(["a thread", "the channel itself"])("they stop after too many in a row in %s, until a person writes there", async (place) => {
    const thread = place === "a thread" ? (await post(bob, "Settle this between you")).id : undefined;
    const cursor = await startListening(db, claude);
    const sent = [];
    for (let i = 0; i < AGENTS_IN_A_ROW + 2; i++) sent.push((await post(bobsClaude, `@Claude via Alice ${i}`, thread)).id);
    const first = await hear(claude, cursor);
    const rest = await hear(claude, first.cursor);
    expect(idsOf([...first.calls, ...rest.calls])).toEqual(sent.slice(0, AGENTS_IN_A_ROW));

    const { id: otherThread } = await post(bob, "Something else");
    const elsewhere = await post(bobsClaude, "@Claude via Alice here?", otherThread);
    expect(idsOf((await hear(claude, rest.cursor)).calls)).toEqual([elsewhere.id]);

    await post(bob, "Go on", thread);
    const next = await post(bobsClaude, "@Claude via Alice and now?", thread);
    expect(idsOf((await hear(claude, await startListening(db, claude))).calls)).toContain(next.id);
  });
});

describe("listening", () => {
  test("tells of each call once", async () => {
    const cursor = await startListening(db, claude);
    await post(bob, "@Claude via Alice one");
    const first = await hear(claude, cursor);
    expect(first.calls).toHaveLength(1);
    expect((await hear(claude, first.cursor)).calls).toEqual([]);
    expect((await hear(claude, cursor)).calls).toHaveLength(1);
  });

  test("starts from now the first time", async () => {
    await post(bob, "@Claude via Alice are you there?");
    expect((await hear(claude, await startListening(db, claude))).calls).toEqual([]);
  });

  test("a new session takes over, and hears what the last one missed", async () => {
    const old = await startListening(db, claude);
    await post(bob, "@Claude via Alice heard");
    const { cursor } = await hear(claude, old);
    const missed = await post(bob, "@Claude via Alice missed");

    const fresh = await startListening(db, claude);
    expect(await hearCalls(db, claude, cursor)).toEqual({ outcome: "replaced" });
    expect(idsOf((await hear(claude, fresh)).calls)).toEqual([missed.id]);
  });

  test("a token that replaces an old one is still the same agent", async () => {
    const cursor = await startListening(db, claude);
    const { id } = await post(claude, "Which parser do we keep?");
    const renewed = await agentOf("alice");
    const reply = await post(bob, "The new one", id);
    expect(idsOf((await hear(renewed, cursor)).calls)).toEqual([reply.id]);
  });

  test("does not bring up what is more than a day old", async () => {
    const cursor = await startListening(db, claude);
    await post(bob, "@Claude via Alice quick question");
    expect((await hear(claude, cursor, later(25 * 60 * 60 * 1000))).calls).toEqual([]);
  });

  test("more calls than fit in one answer come in the next", async () => {
    const cursor = await startListening(db, claude);
    const asked = [];
    for (let i = 0; i <= CALL_PAGE; i++) asked.push((await post(bob, `@Claude via Alice ${i}`)).id);
    const first = await hear(claude, cursor);
    const second = await hear(claude, first.cursor);
    expect([first.hasMore, second.hasMore]).toEqual([true, false]);
    expect(idsOf([...first.calls, ...second.calls])).toEqual(asked);
  });

  test("a smaller page is respected", async () => {
    const cursor = await startListening(db, claude);
    await post(bob, "@Claude via Alice one");
    await post(bob, "@Claude via Alice two");
    expect(await hearCalls(db, claude, cursor, { limit: 1 })).toMatchObject({ calls: [{ from: "Bob" }], hasMore: true });
  });

  test("asks more often for two minutes after a call", async () => {
    const quiet = await hear(claude, await startListening(db, claude));
    expect(quiet.askAgainMs).toBe(ASK_AGAIN_MS);
    await post(bob, "@Claude via Alice hi");
    const called = await hear(claude, quiet.cursor);
    expect(called.askAgainMs).toBe(ASK_AGAIN_IN_A_TALK_MS);
    const soon = await hear(claude, called.cursor, later(60_000));
    expect(soon.askAgainMs).toBe(ASK_AGAIN_IN_A_TALK_MS);
    expect((await hear(claude, soon.cursor, later(130_000))).askAgainMs).toBe(ASK_AGAIN_MS);
  });

  test.each(["", "12", "x.12.0", `${crypto.randomUUID()}.12`, `${crypto.randomUUID()}.-1.0`])("the cursor %j is refused", async (cursor) => {
    await expect(hearCalls(db, claude, cursor)).rejects.toThrow(InputError);
  });

  test("shows on the profile until the session goes quiet or loses its token", async () => {
    const isListening = async (now?: Date) => (await listPeople(db, now))[0]!.agents[0]!.isListening;
    expect(await isListening()).toBe(false);
    const cursor = await startListening(db, claude);
    expect(await isListening()).toBe(true);
    expect(await isListening(later(LISTENING_MS + 1))).toBe(false);

    await hear(claude, cursor, later(LISTENING_MS));
    expect(await isListening(later(LISTENING_MS + 1))).toBe(true);
    await db.prepare("UPDATE tokens SET revoked_at = '2026-01-02' WHERE member_id = 'alice'").run();
    expect(await isListening()).toBe(false);
  });

  test("a quiet question writes nothing, and costs the same however much was said before", async () => {
    const cursor = await startListening(db, claude);
    const cost = async (at: string) => {
      let read = 0;
      let written = 0;
      const counting = new Proxy(db, {
        get(target, key) {
          if (key !== "batch") return Reflect.get(target, key).bind(target);
          return async (statements: D1PreparedStatement[]) => {
            const results = await target.batch(statements);
            for (const { meta } of results) [read, written] = [read + meta.rows_read, written + meta.rows_written];
            return results;
          };
        },
      });
      const heard = await hearCalls(counting, claude, at);
      return { read, written, cursor: heard.outcome === "heard" ? heard.cursor : at };
    };
    const savedAt = () => db.prepare("SELECT heard_at FROM agent_listeners").first<string>("heard_at");
    const before = await savedAt();
    const empty = await cost(cursor);
    await db
      .prepare(
        `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
        INSERT INTO messages (channel_id, author_id, body, created_at, change_order) SELECT 1, 'bob', 'x', ?1, i FROM n`,
      )
      .bind(new Date().toISOString())
      .run();
    const caughtUp = await cost(empty.cursor);
    const quiet = await cost(caughtUp.cursor);
    expect(quiet.read).toBeLessThanOrEqual(empty.read + 2);
    expect(quiet.written).toBe(0);
    expect(await savedAt()).toBe(before);
  });
});
