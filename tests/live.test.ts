import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createDraft } from "../src/handoffs.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";
const TEXT = "the words of a private message";

const handoff = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

const asAlice = { ...env, LOCAL_LOGIN_EMAIL: "alice@example.com" };
const asBob = { ...env, LOCAL_LOGIN_EMAIL: "bob@example.com" };
const withoutLive = { ...asAlice, LIVE: { getByName: () => { throw new Error("over the daily limit"); } } } as unknown as Env;

let token: string;
let open: WebSocket[];

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
  token = await addToken("alice");
  open = [];
});

afterEach(() => {
  for (const socket of open) socket.close();
  vi.restoreAllMocks();
});

const openIn = (state: DurableObjectState) =>
  state.getWebSockets().filter(({ readyState }) => readyState !== WebSocket.CLOSED).length;

const askToConnect = (headers: Record<string, string>, bindings: Env = asAlice) =>
  app.request(`${ORIGIN}/api/live`, { headers }, bindings);

async function connect(bindings = asAlice, headers = {}) {
  const response = await askToConnect({ Upgrade: "websocket", Origin: ORIGIN, ...headers }, bindings);
  expect(response.status).toBe(101);
  const socket = response.webSocket!;
  const received: string[] = [];
  socket.addEventListener("message", ({ data }) => void received.push(data as string));
  socket.accept();
  open.push(socket);
  return { socket, received };
}

/** Sent through the same object, so everything announced before it has arrived when it does. */
async function settle({ received }: { received: string[] }) {
  await env.LIVE.getByName("team").announce("messages");
  await vi.waitFor(() => expect(received.length).toBeGreaterThan(0));
  await new Promise((resolve) => setTimeout(resolve, 20));
  return received.splice(0).slice(0, -1).map((signal) => JSON.parse(signal));
}

async function send(method: string, path: string, body?: unknown, bindings: Env = asAlice) {
  const response = await app.request(
    ORIGIN + path,
    {
      method,
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    bindings,
  );
  return { status: response.status, body: response.status === 204 ? null : await response.json<any>() };
}

async function callTool(name: string, args: object) {
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
  const response = await app.request(
    `${ORIGIN}/mcp`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify(call),
    },
    asAlice,
  );
  return response.text();
}

test("only a signed-in member can connect", async () => {
  const headers = { Upgrade: "websocket", Origin: ORIGIN };
  expect((await askToConnect(headers, { ...env, LOCAL_LOGIN_EMAIL: "" })).status).toBe(401);
  expect((await askToConnect(headers, { ...env, LOCAL_LOGIN_EMAIL: "stranger@example.com" })).status).toBe(403);
});

test("another website cannot connect with a member's login", async () => {
  expect((await askToConnect({ Upgrade: "websocket", Origin: "https://evil.example" })).status).toBe(403);
  expect((await askToConnect({ Upgrade: "websocket" })).status).toBe(403);
});

test("an ordinary request is told to open a WebSocket", async () => {
  expect((await askToConnect({})).status).toBe(426);
});

test("every open page learns that something was posted, and not what", async () => {
  const [one, two] = [await connect(), await connect()];
  await send("POST", "/api/channels/general/messages", { body: TEXT });
  for (const { received } of [one, two]) {
    await vi.waitFor(() => expect(received).toEqual([JSON.stringify({ changed: "messages" })]));
  }
});

test("each change that others can see is announced once, by its kind", async () => {
  const page = await connect();
  const expectSignal = async (changed: string) => expect(await settle(page)).toEqual([{ changed }]);

  expect((await send("POST", "/api/channels", { name: "random" })).status).toBe(201);
  await expectSignal("messages");
  expect((await send("PATCH", "/api/channels/random", { name: "off-topic" })).status).toBe(200);
  await expectSignal("messages");

  const { message } = (await send("POST", "/api/channels/general/messages", { body: "Hi" })).body;
  await expectSignal("messages");
  await send("PATCH", `/api/messages/${message.id}`, { body: "Hello" });
  await expectSignal("messages");
  await send("PUT", `/api/messages/${message.id}/pin`);
  await expectSignal("messages");
  await send("DELETE", `/api/messages/${message.id}/pin`);
  await expectSignal("messages");
  await send("PUT", `/api/messages/${message.id}/reaction`, { kind: "like" });
  await expectSignal("messages");
  await send("DELETE", `/api/messages/${message.id}/reaction`);
  await expectSignal("messages");
  await send("DELETE", `/api/messages/${message.id}`);
  await expectSignal("messages");

  const proposal = { outcome: "Error codes are kept", reason: "People search for them." };
  const { decision } = (await send("POST", "/api/channels/general/decisions", proposal)).body;
  await expectSignal("decisions");
  const changed = await send("PATCH", `/api/decisions/${decision.id}`, { reason: "Links.", revision: decision.revision });
  await expectSignal("decisions");
  const { revision } = changed.body.decision;
  expect((await send("POST", `/api/decisions/${decision.id}/settle`, { state: "decided", revision })).status).toBe(200);
  await expectSignal("decisions");
  expect((await send("POST", "/api/channels/general/decisions/decided", proposal)).status).toBe(201);
  await expectSignal("decisions");

  const problem = { repo: "acme/compiler", problem: "Release builds stop" };
  const { knownIssue } = (await send("POST", "/api/channels/general/known-issues", problem)).body;
  await expectSignal("known-issues");
  await send("PATCH", `/api/known-issues/${knownIssue.id}`, { workaround: "Wait.", revision: knownIssue.revision });
  await expectSignal("known-issues");
  expect((await send("POST", `/api/known-issues/${knownIssue.id}/close`, { ending: "Fixed" })).status).toBe(200);
  await expectSignal("known-issues");
  expect((await send("POST", `/api/known-issues/${knownIssue.id}/reopen`, {})).status).toBe(200);
  await expectSignal("known-issues");

  const finished = { kind: "added", title: "Ranges work", summary: "In match arms.", repo: "acme/compiler" };
  const { update } = (await send("POST", "/api/updates", finished)).body;
  await expectSignal("updates");
  expect((await send("PATCH", `/api/updates/${update.id}`, { title: "Better", revision: update.revision })).status).toBe(200);
  await expectSignal("updates");
  expect((await send("DELETE", `/api/updates/${update.id}`)).status).toBe(204);
  await expectSignal("updates");

  expect((await send("PUT", "/api/me/status", { status: "away" })).status).toBe(200);
  await expectSignal("people");

  const draft = await createDraft(db, { memberId: "alice", agent: "Claude", tokenId: null }, handoff);
  const choice = { replaces: null, revision: draft.revision };
  expect((await send("POST", `/api/handoffs/${draft.id}/publish`, choice)).status).toBe(200);
  await expectSignal("handoffs");
});

test("what an agent posts, proposes or adds is announced too", async () => {
  const page = await connect();
  await send("POST", "/v1/channels/general/messages", { body: "Hi" });
  expect(await settle(page)).toEqual([{ changed: "messages" }]);

  await callTool("post_message", { channel: "general", body: "Hi" });
  await callTool("propose_decision", { channel: "general", outcome: "Codes are kept", reason: "Links." });
  await callTool("save_known_issue", { channel: "general", repo: "acme/compiler", problem: "Builds stop" });
  expect(await settle(page)).toEqual([{ changed: "messages" }, { changed: "decisions" }, { changed: "known-issues" }]);
});

test("removing a key announces each kind it was found in, and never a draft", async () => {
  const key = "hunter2-9f2c-71ab";
  await send("POST", "/v1/handoffs", { ...handoff, next: key });
  await send("POST", "/api/channels/general/messages", { body: key });
  await send("POST", "/api/channels/general/known-issues", { repo: "acme/compiler", problem: "Uploads stop", workaround: key });
  const page = await connect();
  await send("POST", "/api/leaks/find", { key });
  expect(await settle(page)).toEqual([]);
  expect((await send("POST", "/api/leaks/remove", { key })).body.places).toHaveLength(3);
  expect((await settle(page)).toSorted((a: any, b: any) => a.changed.localeCompare(b.changed))).toEqual([
    { changed: "known-issues" },
    { changed: "messages" },
  ]);
  await send("POST", "/api/leaks/remove", { key });
  expect(await settle(page)).toEqual([]);
});

test("a changed profile is announced, so that open pages show it", async () => {
  const page = await connect();
  await send("PATCH", "/api/me", { hue: 330 });
  await vi.waitFor(() => expect(page.received.join()).toContain("people"));
  page.received.length = 0;
  expect((await send("DELETE", "/api/me/picture")).status).toBe(204);
  await vi.waitFor(() => expect(page.received.join()).toContain("people"));
});

test("reading, private changes and refused changes are not announced", async () => {
  const page = await connect();
  await send("GET", "/api/channels");
  expect((await send("PATCH", "/api/me", { hue: 1 })).status).toBe(400);

  const { handoff: draft } = (await send("POST", "/v1/handoffs", handoff)).body;
  await send("PATCH", `/v1/handoffs/${draft.id}`, { next: "Test it." });
  await callTool("save_draft", { id: draft.id, next: "Ship it." });
  await callTool("list_channels", {});
  expect((await send("DELETE", `/api/handoffs/${draft.id}`)).status).toBe(204);

  expect((await send("POST", "/api/channels/nowhere/messages", { body: "Hi" })).status).toBe(404);
  expect((await send("POST", "/api/channels/general/messages", { body: "" })).status).toBe(400);
  expect(await callTool("post_message", { channel: "nowhere", body: "Hi" })).toContain("no such channel");
  expect(await settle(page)).toEqual([]);
});

test("marking a channel as read is not announced, or open pages would keep setting each other off", async () => {
  await send("POST", "/v1/channels/general/messages", { body: "Hi" });
  const { cursor } = (await send("GET", "/api/channels/general/messages")).body;
  const page = await connect();
  expect((await send("POST", "/api/channels/general/read", { cursor })).status).toBe(204);
  expect(await settle(page)).toEqual([]);
});

test("a page stays connected while the object sleeps, and its ping is answered", async () => {
  const page = await connect();
  await evictDurableObject(env.LIVE.getByName("team"));

  page.socket.send("ping");
  await vi.waitFor(() => expect(page.received).toEqual(["pong"]));
  page.received.length = 0;

  await send("POST", "/api/channels/general/messages", { body: "Hi" });
  expect(await settle(page)).toEqual([{ changed: "messages" }]);
});

test("a page that leaves is let go at once", async () => {
  const { socket } = await connect();
  const closed = new Promise<CloseEvent>((resolve) => socket.addEventListener("close", resolve));
  socket.close(1000);
  expect((await closed).wasClean).toBe(true);
  await vi.waitFor(async () => {
    const left = await runInDurableObject(env.LIVE.getByName("team"), (_, state) => openIn(state));
    expect(left).toBe(0);
  });
}, 3_000);

test("a post is saved when announcing it fails", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await send("POST", "/api/channels/general/messages", { body: TEXT }, withoutLive)).status).toBe(201);
  await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
  expect(String(logged.mock.calls[0])).not.toContain(TEXT);
  expect((await send("GET", "/api/channels/general/messages")).body.messages).toMatchObject([{ body: TEXT }]);
});

describe("typing", () => {
  const typing = { channel: "general", thread: null, isTyping: true };

  test("reaches everyone else under the name of the login, whatever the page claims", async () => {
    const [mine, myOther, theirs] = [await connect(asAlice, { "Shed-Member": "Bob" }), await connect(), await connect(asBob)];
    mine.socket.send(JSON.stringify({ typing: { ...typing, name: "Bob", text: TEXT } }));
    await vi.waitFor(() => expect(theirs.received).toHaveLength(1));
    expect(await settle(theirs)).toEqual([{ typing: { ...typing, name: "Alice" } }]);
    for (const { received } of [mine, myOther]) expect(received).toEqual([JSON.stringify({ changed: "messages" })]);
  });

  test("works after the object slept, and for a name with any letter", async () => {
    await db.prepare("UPDATE members SET name = 'Zoë 李' WHERE id = 'alice'").run();
    const [mine, theirs] = [await connect(), await connect(asBob)];
    await evictDurableObject(env.LIVE.getByName("team"));
    mine.socket.send(JSON.stringify({ typing: { ...typing, thread: 7, isTyping: false } }));
    await vi.waitFor(() => expect(theirs.received).toHaveLength(1));
    expect(JSON.parse(theirs.received[0]!)).toEqual({ typing: { channel: "general", thread: 7, isTyping: false, name: "Zoë 李" } });
  });

  test.each([
    "hello",
    "null",
    JSON.stringify({ changed: "messages" }),
    JSON.stringify({ typing: { ...typing, channel: 7 } }),
    JSON.stringify({ typing: { ...typing, thread: "7" } }),
    JSON.stringify({ typing: { ...typing, isTyping: "yes" } }),
    JSON.stringify({ typing: { ...typing, channel: "a".repeat(200) } }),
  ])("%s is passed on to nobody", async (message) => {
    const [mine, theirs] = [await connect(), await connect(asBob)];
    mine.socket.send(message);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(await settle(theirs)).toEqual([]);
  });

  test("a connection older than a day tells and hears nothing more, so that a page has to show its login again", async () => {
    const [mine, theirs] = [await connect(), await connect(asBob)];
    const closed = new Promise<CloseEvent>((resolve) => mine.socket.addEventListener("close", resolve));
    await runInDurableObject(env.LIVE.getByName("team"), (_, state) => {
      for (const connection of state.getWebSockets()) {
        const page = connection.deserializeAttachment();
        if (page.name === "Alice") connection.serializeAttachment({ ...page, since: Date.now() - 25 * 60 * 60 * 1000 });
      }
    });
    mine.socket.send(JSON.stringify({ typing }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(await settle(theirs)).toEqual([]);
    expect((await closed).code).toBe(1000);
    expect(mine.received).toEqual([]);
  });
});
