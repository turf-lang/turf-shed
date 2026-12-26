import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import app from "../src/index.ts";
import { addToken, resetDatabase } from "./database.ts";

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

test("agents are offered four tools, and only publishing is marked as irreversible", async () => {
  const { tools } = await alice.listTools();

  expect(tools.map((tool) => tool.name).sort()).toEqual(["get_handoff", "list_handoffs", "publish_handoff", "save_draft"]);
  expect(tools.filter((tool) => tool.annotations?.destructiveHint).map((tool) => tool.name)).toEqual(["publish_handoff"]);
  expect(alice.getInstructions()).toContain("only after your user approves");
});

test("one agent hands off and a teammate's agent resumes", async () => {
  const { handoff: draft } = await callOk(alice, "save_draft", content);
  expect(draft).toMatchObject({ author: "Alice", agent: "Claude", state: "draft" });
  expect((await callOk(bob, "list_handoffs", {})).handoffs).toEqual([]);
  expect((await call(bob, "get_handoff", { id: draft.id })).failed).toBe(true);

  await callOk(alice, "save_draft", { id: draft.id, gotchas: "Do a clean build first." });
  await callOk(alice, "publish_handoff", { id: draft.id, replaces: null });

  const { handoffs } = await callOk(bob, "list_handoffs", { repo: content.repo, branch: content.branch });
  expect(handoffs).toMatchObject([{ id: draft.id, state: "current", commit: content.commit }]);
  expect(handoffs[0]).not.toHaveProperty("next");

  const { handoff } = await callOk(bob, "get_handoff", { id: draft.id });
  expect(handoff).toMatchObject({ ...content, gotchas: "Do a clean build first." });
});

test("publishing over an unseen handoff fails and shows the current one", async () => {
  const { handoff: first } = await callOk(alice, "save_draft", content);
  const { handoff: second } = await callOk(bob, "save_draft", content);
  await callOk(alice, "publish_handoff", { id: first.id, replaces: null });

  const conflict = await call(bob, "publish_handoff", { id: second.id, replaces: null });
  expect(conflict.failed).toBe(true);
  expect(JSON.parse(conflict.text).current.id).toBe(first.id);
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
