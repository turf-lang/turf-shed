import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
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

test("agents are offered no way to publish, create channels or delete messages", async () => {
  const { tools } = await alice.listTools();

  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "get_handoff",
    "list_channels",
    "list_handoffs",
    "post_message",
    "read_messages",
    "save_draft",
  ]);
  expect(alice.getInstructions()).toContain("Only they can publish");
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
