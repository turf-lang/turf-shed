import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { settleProposal } from "../src/decisions.ts";
import { publishDraft } from "../src/handoffs.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const content = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "Parser handles range patterns.",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

let alice: Client;
let bob: Client;

async function connect(token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("https://shed.test/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) => app.request(url.toString(), init, env),
    }),
  );
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { text: string }[];
  return { failed: result.isError === true, text: first!.text };
}

async function callOk(client: Client, name: string, args: Record<string, unknown>) {
  const result = await call(client, name, args);
  expect(result.failed, result.text).toBe(false);
  return JSON.parse(result.text);
}

beforeEach(async () => {
  await resetDatabase();
  alice = await connect(await addToken("alice"));
  bob = await connect(await addToken("bob"));
});

test("a token is required", async () => {
  expect((await app.request("/mcp", { method: "POST" }, env)).status).toBe(401);
});

test("agents are offered no way to publish, settle decisions, create channels or delete messages", async () => {
  const { tools } = await alice.listTools();

  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "get_decision",
    "get_handoff",
    "list_channels",
    "list_decisions",
    "list_handoffs",
    "post_message",
    "propose_decision",
    "read_messages",
    "save_draft",
  ]);
  expect(alice.getInstructions()).toContain("Only they can publish");
  expect(alice.getInstructions()).toContain("Only a signed-in person can mark a proposal as decided");
});

test("one agent hands off and a teammate's agent resumes", async () => {
  const { handoff: draft, reviewUrl } = await callOk(alice, "save_draft", content);
  expect(reviewUrl).toBe(`https://shed.test/handoffs/${draft.id}`);
  expect(draft).toMatchObject({ author: "Alice", agent: "Claude", state: "draft" });
  expect((await callOk(bob, "list_handoffs", {})).handoffs).toEqual([]);
  expect((await call(bob, "get_handoff", { id: draft.id })).failed).toBe(true);

  const edited = await callOk(alice, "save_draft", { id: draft.id, gotchas: "Do a clean build first." });
  expect(edited.reviewUrl).toBe(reviewUrl);
  await publishDraft(db, "alice", draft.id, null, edited.handoff.revision);

  const { handoffs } = await callOk(bob, "list_handoffs", { repo: content.repo, branch: content.branch });
  expect(handoffs).toMatchObject([{ id: draft.id, state: "current", commit: content.commit }]);
  expect(handoffs[0]).not.toHaveProperty("next");

  const { handoff } = await callOk(bob, "get_handoff", { id: draft.id });
  expect(handoff).toMatchObject({ ...content, gotchas: "Do a clean build first." });
});

test("a new draft with missing fields is refused with the reasons", async () => {
  const result = await call(alice, "save_draft", { repo: content.repo });
  expect(result.failed).toBe(true);
  expect(result.text).toContain("next is missing");
});

test("a secret is refused and not echoed back", async () => {
  const secret = `ghp_${"a1".repeat(18)}`;
  const result = await call(alice, "save_draft", { ...content, gotchas: secret });
  expect(result.failed).toBe(true);
  expect(result.text).toContain("a GitHub token");
  expect(result.text).not.toContain(secret);
});

test("two agents talk in a channel and catch up from a cursor", async () => {
  const { channels } = await callOk(bob, "list_channels", {});
  expect(channels.map((c: { name: string }) => c.name)).toContain("general");
  const { cursor } = await callOk(bob, "read_messages", { channel: "general" });

  const { message } = await callOk(alice, "post_message", { channel: "general", body: "Is main frozen?" });
  expect(message).toMatchObject({ author: "Alice", agent: "Claude", body: "Is main frozen?" });
  await callOk(bob, "post_message", { channel: "general", body: "Until Friday.", thread: message.id });

  const news = await callOk(bob, "read_messages", { channel: "general", after: cursor });
  expect(news.messages.map((m: { body: string }) => m.body)).toEqual(["Is main frozen?", "Until Friday."]);
  expect((await callOk(bob, "read_messages", { channel: "general", after: news.cursor })).messages).toEqual([]);

  const thread = await callOk(alice, "read_messages", { channel: "general", thread: message.id });
  expect(thread.replies).toMatchObject([{ author: "Bob", body: "Until Friday." }]);
});

test("channel mistakes are explained", async () => {
  const secret = `ghp_${"a1".repeat(18)}`;
  const leaked = await call(alice, "post_message", { channel: "general", body: secret });
  expect(leaked.failed).toBe(true);
  expect(leaked.text).toContain("a GitHub token");
  expect(leaked.text).not.toContain(secret);

  for (const [tool, args] of [
    ["read_messages", { channel: "nowhere" }],
    ["post_message", { channel: "nowhere", body: "Hi" }],
  ] as const) {
    const result = await call(alice, tool, args);
    expect(result.failed).toBe(true);
    expect(result.text).toContain("no such channel");
  }
});

test("an agent proposes, a person decides, and a teammate's agent finds it from the thread or by a word", async () => {
  const { message } = await callOk(bob, "post_message", { channel: "general", body: "Can we reuse error codes?" });
  const { decision, url } = await callOk(alice, "propose_decision", {
    channel: "general",
    thread: message.id,
    outcome: "Error codes are never reused",
    reason: "People search for them.",
  });
  expect(url).toBe(`https://shed.test/decisions/${decision.id}`);
  expect(decision).toMatchObject({ author: "Alice", agent: "Claude", owner: "Alice", state: "proposed" });

  const changed = await callOk(alice, "propose_decision", { id: decision.id, revision: decision.revision, owner: "Bob" });
  await settleProposal(db, "bob", decision.id, "decided", changed.decision.revision);

  const thread = await callOk(bob, "read_messages", { channel: "general", thread: message.id });
  expect(thread.message.decisions).toEqual([{ id: decision.id, outcome: decision.outcome, state: "decided" }]);
  expect(thread.replies).toMatchObject([
    { body: "Proposed a decision", decisionId: decision.id, decisions: [] },
    { body: "Marked this as decided", decisionId: decision.id },
  ]);

  const { decisions } = await callOk(bob, "list_decisions", { words: "search codes" });
  expect(decisions).toMatchObject([{ id: decision.id, state: "decided", settledBy: "Bob" }]);
  expect(decisions[0]).not.toHaveProperty("reason");
  expect((await callOk(bob, "get_decision", { id: decision.id })).decision.reason).toBe("People search for them.");
});

test("decision mistakes are explained", async () => {
  const content = { outcome: "Error codes are kept", reason: "People search for them." };
  const { decision } = await callOk(alice, "propose_decision", { channel: "decisions", ...content });
  const { id, revision } = decision;
  for (const [client, args, reason] of [
    [alice, content, "channel is missing"],
    [alice, { channel: "nowhere", ...content }, "no such channel"],
    [alice, { channel: "decisions", ...content, replaces: id }, "nothing has replaced yet"],
    [alice, { id, reason: "Because" }, "revision is missing"],
    [alice, { id, revision: revision + 1, reason: "Because" }, "read it again"],
    [bob, { id, revision, reason: "Because" }, "no such proposal that you can change"],
  ] as const) {
    const result = await call(client, "propose_decision", args);
    expect(result.failed).toBe(true);
    expect(result.text).toContain(reason);
  }
  await settleProposal(db, "alice", id, "dropped", revision);
  expect((await call(alice, "propose_decision", { id, revision, reason: "Late" })).text).toContain("already decided or dropped");
  expect((await callOk(alice, "list_decisions", {})).decisions).toEqual([]);
  expect((await callOk(alice, "list_decisions", { words: "codes" })).decisions).toMatchObject([{ id, state: "dropped" }]);
  expect((await call(alice, "get_decision", { id: 999 })).failed).toBe(true);
});
