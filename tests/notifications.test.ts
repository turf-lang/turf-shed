import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { removeAccess } from "../scripts/admin-sql.ts";
import type { Notification } from "../src/push.ts";
import { app } from "./app.ts";
import { type Browser, makeBrowser } from "./browser.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";
const TEXT = "the words of a private message";
const MINUTE_MS = 60_000;

type Shown = Notification & { on: string };

let browsers: Map<string, Browser>;
let shown: Shown[];
let answers: Map<string, number>;
let open: WebSocket[];

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("INSERT INTO members (id, name, created_at) VALUES ('carol', 'Carol', '2026-01-02')").run();
  await db.prepare("UPDATE members SET email = id || '@example.com'").run();
  [browsers, shown, answers, open] = [new Map(), [], new Map(), []];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (address, request) => {
    const browser = browsers.get(String(address))!;
    const on = String(address).split("/").at(-1)!;
    const status = answers.get(on) ?? 201;
    if (status === 201) shown.push({ on, ...(await browser.open(request!.body!)) });
    return new Response(null, { status });
  });
});

afterEach(async () => {
  for (const socket of open) socket.close();
  await runInDurableObject(env.LIVE.getByName("team"), (_, state) => state.storage.deleteAlarm());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const as = (member: string, more: Partial<Env> = {}): Env => ({ ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com`, ...more }) as Env;

async function send(member: string, method: string, path: string, body?: unknown, bindings = as(member)) {
  const request = { method, headers: { Origin: ORIGIN }, body: body === undefined ? undefined : JSON.stringify(body) };
  const response = await app.request(`${ORIGIN}/api${path}`, request, bindings);
  return { status: response.status, body: response.status === 204 ? null : await response.json<any>() };
}

async function turnOn(member: string, name = `${member}-phone`) {
  const browser = await makeBrowser(name);
  browsers.set(browser.device.endpoint, browser);
  expect((await send(member, "PUT", "/me/devices", browser.device)).status).toBe(200);
  return browser.device;
}

const settle = () => env.LIVE.getByName("team").announce("messages");

/** What the devices showed since this was last asked. */
async function read(): Promise<Shown[]> {
  await settle();
  return shown.splice(0);
}

async function post(member: string, body: string, thread?: number, replyTo?: number): Promise<number> {
  const { status, body: answer } = await send(member, "POST", "/channels/general/messages", { body, thread, replyTo });
  expect(status).toBe(201);
  return answer.message.id;
}

async function postAsAgent(member: string, body: string, thread?: number) {
  const headers = { Authorization: `Bearer ${await addToken(member)}` };
  const request = { method: "POST", headers, body: JSON.stringify({ body, thread }) };
  expect((await app.request(`${ORIGIN}/v1/channels/general/messages`, request, env)).status).toBe(201);
}

async function use(member: string) {
  const response = await app.request(`${ORIGIN}/api/live`, { headers: { Upgrade: "websocket", Origin: ORIGIN } }, as(member));
  const socket = response.webSocket!;
  socket.accept();
  open.push(socket);
  const say = async (isInUse: boolean) => {
    socket.send(JSON.stringify({ isInUse }));
    await vi.waitFor(async () => {
      const usedAt = await runInDurableObject(env.LIVE.getByName("team"), (_, state) =>
        state.getWebSockets().map((connection) => connection.deserializeAttachment()).findLast(({ name }) => name.toLowerCase() === member).usedAt,
      );
      expect(usedAt !== null).toBe(isInUse);
    });
  };
  await say(true);
  return { say };
}

async function markRead(member: string, channel = "general") {
  const { cursor } = (await send(member, "GET", `/channels/${channel}/messages`)).body;
  await send(member, "POST", `/channels/${channel}/read`, { cursor });
}

describe("who is told", () => {
  test("a mention tells the person, says who and where, and never what", async () => {
    await turnOn("bob");
    await turnOn("carol");
    const id = await post("alice", `@Bob ${TEXT}`);
    const seen = await read();
    expect(seen).toEqual([
      { on: "bob-phone", title: "Alice mentioned you", body: "#general", navigate: `${ORIGIN}/channels/general?message=${id}`, tag: `thread-${id}` },
    ]);
    expect(JSON.stringify(seen)).not.toContain(TEXT);
  });

  test("a reply tells whoever wrote in the thread, and not its writer", async () => {
    for (const member of ["alice", "bob", "carol"]) await turnOn(member);
    const thread = await post("alice", TEXT);
    await post("bob", TEXT, thread);
    expect((await read()).map(({ on, title }) => [on, title])).toEqual([["alice-phone", "Bob replied in your thread"]]);
    await post("alice", TEXT, thread);
    expect((await read()).map(({ on, title }) => [on, title])).toEqual([["bob-phone", "Alice replied in a thread you’re in"]]);
  });

  test("a reply in the channel tells the person it answers, and leads to it there", async () => {
    await turnOn("bob");
    const asked = await post("bob", TEXT);
    const id = await post("alice", TEXT, undefined, asked);
    const seen = await read();
    const navigate = `${ORIGIN}/channels/general?message=${id}`;
    expect(seen).toEqual([{ on: "bob-phone", title: "Alice replied to you", body: "#general", navigate, tag: `thread-${id}` }]);
    expect(JSON.stringify(seen)).not.toContain(TEXT);
  });

  test("an answer to one message in a thread matters more than the number of replies", async () => {
    await turnOn("bob");
    const thread = await post("alice", TEXT);
    const own = await post("bob", TEXT, thread);
    await post("carol", TEXT, thread);
    const id = await post("alice", TEXT, thread, own);
    const navigate = `${ORIGIN}/channels/general/${thread}?message=${id}`;
    expect((await read()).at(-1)).toMatchObject({ title: "Alice replied to you", navigate, tag: `thread-${thread}` });
  });

  test("a message that is nobody's news tells nobody", async () => {
    for (const member of ["alice", "bob"]) await turnOn(member);
    await post("alice", TEXT);
    expect(await read()).toEqual([]);
  });

  test("your own agent's answer tells you, under its own name", async () => {
    await turnOn("alice");
    const thread = await post("alice", TEXT);
    await postAsAgent("alice", TEXT, thread);
    expect(await read()).toMatchObject([{ title: "Claude via Alice replied in your thread", body: "#general" }]);
  });

  test("a proposal tells the person it is for, and its end is told in general words", async () => {
    await turnOn("bob");
    const proposal = { outcome: TEXT, reason: TEXT, owner: "Bob" };
    const { decision } = (await send("alice", "POST", "/channels/decisions/decisions", proposal)).body;
    expect(await read()).toMatchObject([{ title: "Alice proposed a decision for you", body: "#decisions" }]);
    await send("alice", "POST", `/decisions/${decision.id}/settle`, { state: "decided", revision: decision.revision });
    expect(await read()).toMatchObject([{ title: "Alice marked a proposal as decided" }]);
  });

  test("closing a known issue does not show how it ended", async () => {
    await turnOn("bob");
    const thread = await post("bob", "Builds stop");
    const problem = { repo: "acme/compiler", problem: "Builds stop", thread };
    const { knownIssue } = (await send("alice", "POST", "/channels/general/known-issues", problem)).body;
    expect(await read()).toMatchObject([{ title: "Alice added a known issue" }]);
    await send("alice", "POST", `/known-issues/${knownIssue.id}/close`, { ending: TEXT });
    expect(await read()).toMatchObject([{ title: "2 new replies in your thread", body: "#general, the latest from Alice" }]);
    await send("alice", "POST", `/known-issues/${knownIssue.id}/reopen`, {});
    await read();
    await markRead("bob");
    await send("alice", "POST", `/known-issues/${knownIssue.id}/close`, { ending: TEXT });
    expect(await read()).toMatchObject([{ title: "Alice closed a known issue", body: "#general" }]);
  });
});

describe("how often", () => {
  test("each message is told once on each device, however often Shed looks", async () => {
    await turnOn("bob");
    await turnOn("bob", "bob-laptop");
    await post("alice", "@Bob hi");
    await Promise.all([settle(), settle(), settle()]);
    expect((await read()).map(({ on }) => on).toSorted()).toEqual(["bob-laptop", "bob-phone"]);
    await send("alice", "POST", "/channels", { name: "random" });
    expect(await read()).toEqual([]);
  });

  test("a thread keeps one notification that counts its unread replies", async () => {
    await turnOn("bob");
    const thread = await post("bob", TEXT);
    await post("alice", TEXT, thread);
    await post("alice", TEXT, thread);
    await post("carol", TEXT, thread);
    const seen = await read();
    expect(new Set(seen.map(({ tag }) => tag))).toEqual(new Set([`thread-${thread}`]));
    expect(seen.at(-1)).toMatchObject({ title: "3 new replies in your thread", body: "#general, the latest from Carol" });
  });

  test("being named in a thread matters more than the number of replies", async () => {
    await turnOn("bob");
    const thread = await post("bob", TEXT);
    await post("alice", TEXT, thread);
    await post("alice", "@Bob now", thread);
    expect((await read()).at(-1)).toMatchObject({ title: "Alice mentioned you", tag: `thread-${thread}` });
  });

  test("what was missed before turning them on is not told", async () => {
    await post("alice", "@Bob early");
    await turnOn("bob");
    expect(await read()).toEqual([]);
    await post("alice", "@Bob late");
    expect(await read()).toHaveLength(1);
  });

  test("a deleted message is not told", async () => {
    await turnOn("bob");
    const page = await use("bob");
    const id = await post("alice", "@Bob oops");
    await send("alice", "DELETE", `/messages/${id}`);
    await page.say(false);
    expect(await read()).toEqual([]);
  });
});

describe("someone who is using Shed", () => {
  const passAMinute = async () => {
    vi.useFakeTimers({ now: Date.now() + MINUTE_MS + 1, toFake: ["Date"] });
    return runDurableObjectAlarm(env.LIVE.getByName("team"));
  };

  test("is told a minute later about what they have still not read", async () => {
    await turnOn("bob");
    await use("bob");
    await post("alice", "@Bob hi");
    expect(await read()).toEqual([]);
    expect(await passAMinute()).toBe(true);
    expect(shown).toMatchObject([{ title: "Alice mentioned you" }]);
  });

  test("is not told about what they read in time", async () => {
    await turnOn("bob");
    await use("bob");
    await post("alice", "@Bob hi");
    await settle();
    await markRead("bob");
    await passAMinute();
    expect(await read()).toEqual([]);
  });

  test("is told at once after leaving the page, and others never wait for them", async () => {
    await turnOn("bob");
    await turnOn("carol");
    const page = await use("bob");
    await post("alice", "@Bob @Carol hi");
    expect((await read()).map(({ on }) => on)).toEqual(["carol-phone"]);
    await page.say(false);
    expect((await read()).map(({ on }) => on)).toEqual(["bob-phone"]);
  });

  test("counts as gone when their page stops saying that it is used", async () => {
    await turnOn("bob");
    await use("bob");
    vi.useFakeTimers({ now: Date.now() + 2 * MINUTE_MS, toFake: ["Date"] });
    await post("alice", "@Bob hi");
    expect(await read()).toHaveLength(1);
  });
});

describe("devices", () => {
  const find = async (member: string, endpoint: string | null) => (await send(member, "POST", "/me/devices/find", { endpoint })).body;

  test("each browser is turned on and off by itself", async () => {
    const phone = await turnOn("bob");
    const laptop = await turnOn("bob", "bob-laptop");
    expect(await find("bob", phone.endpoint)).toMatchObject({ isOn: true, others: 1 });
    expect(await find("bob", null)).toMatchObject({ isOn: false, others: 2 });
    expect((await send("bob", "POST", "/me/devices/remove", { endpoint: phone.endpoint })).status).toBe(204);
    expect(await find("bob", phone.endpoint)).toMatchObject({ isOn: false, others: 1 });
    await post("alice", "@Bob hi");
    expect((await read()).map(({ on }) => on)).toEqual(["bob-laptop"]);
    await turnOn("bob", "bob-tablet");
    await send("bob", "POST", "/me/devices/remove-others", { endpoint: laptop.endpoint });
    expect(await find("bob", laptop.endpoint)).toMatchObject({ isOn: true, others: 0 });
  });

  test("a lost phone can be turned off from a browser that has them off", async () => {
    await turnOn("bob");
    const { endpoint } = await turnOn("carol");
    expect((await send("bob", "POST", "/me/devices/remove-others", { endpoint: null })).status).toBe(204);
    expect(await find("bob", null)).toMatchObject({ others: 0 });
    expect(await find("carol", endpoint)).toMatchObject({ isOn: true });
  });

  test("nobody can see, test or turn off someone else's", async () => {
    const { endpoint } = await turnOn("bob");
    expect(await find("alice", endpoint)).toMatchObject({ isOn: false, others: 0 });
    expect((await send("alice", "POST", "/me/devices/test", { endpoint })).status).toBe(404);
    await send("alice", "POST", "/me/devices/remove", { endpoint });
    await send("alice", "POST", "/me/devices/remove-others", { endpoint: "https://push.example.net/other" });
    expect(await find("bob", endpoint)).toMatchObject({ isOn: true });
  });

  test("a browser that someone else signs in to belongs to them", async () => {
    const device = await turnOn("bob", "shared");
    expect((await send("alice", "PUT", "/me/devices", device)).status).toBe(200);
    await post("carol", "@Bob hi");
    expect(await read()).toEqual([]);
  });

  test("a sixth device replaces the one saved longest ago", async () => {
    const insert = db.prepare("INSERT INTO devices (endpoint, member_id, p256dh, auth, saved_at) VALUES (?, 'bob', 'key', 'auth', ?)");
    await db.batch([1, 2, 3, 4, 5].map((day) => insert.bind(`https://push.example.net/${day}`, `2026-01-0${day}`)));
    const { endpoint } = await turnOn("bob");
    const { results } = await db.prepare("SELECT endpoint FROM devices ORDER BY saved_at").all();
    expect(results.map((row) => row.endpoint)).toEqual([2, 3, 4, 5].map((day) => `https://push.example.net/${day}`).concat(endpoint));
  });

  test("the test goes to that device alone, and a device that is gone is forgotten", async () => {
    const { endpoint } = await turnOn("bob");
    await turnOn("bob", "bob-laptop");
    expect((await send("bob", "POST", "/me/devices/test", { endpoint })).body).toEqual({ result: "sent" });
    expect(shown.splice(0)).toMatchObject([{ on: "bob-phone", title: "Notifications work", navigate: `${ORIGIN}/for-you` }]);
    answers.set("bob-phone", 410);
    expect((await send("bob", "POST", "/me/devices/test", { endpoint })).body).toEqual({ result: "gone" });
    expect(await find("bob", endpoint)).toMatchObject({ isOn: false, others: 1 });
  });

  test("one device that is gone or fails does not keep the others from being told", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { endpoint: gone } = await turnOn("bob", "gone");
    const { endpoint: failing } = await turnOn("bob", "failing");
    await turnOn("bob");
    answers.set("gone", 404).set("failing", 500);
    await post("alice", "@Bob hi");
    expect((await read()).map(({ on }) => on)).toEqual(["bob-phone"]);
    expect(await find("bob", gone)).toMatchObject({ isOn: false });
    expect(await find("bob", failing)).toMatchObject({ isOn: true });
  });

  test("an address or a key that no browser would send is refused", async () => {
    const { device } = await makeBrowser("one");
    const wrong = [
      { endpoint: "http://push.example.net/one" }, { endpoint: "one" }, { endpoint: `https://push.example.net/${"a".repeat(1000)}` },
      { endpoint: 7 }, { p256dh: "" }, { p256dh: "BAAA" }, { p256dh: "%" }, { auth: "AAAA" }, { auth: "%" }, { auth: null },
    ];
    for (const part of wrong) expect((await send("bob", "PUT", "/me/devices", { ...device, ...part })).status).toBe(400);
    expect((await send("bob", "PUT", "/me/devices", null)).status).toBe(400);
  });

  test("without a signing key nobody can turn them on, and the page can say so", async () => {
    const bindings = as("bob", { PUSH_KEY: "" });
    const { device } = await makeBrowser("one");
    expect((await send("bob", "PUT", "/me/devices", device, bindings)).status).toBe(409);
    expect((await send("bob", "POST", "/me/devices/find", { endpoint: null }, bindings)).body.key).toBeNull();
    expect((await find("bob", null)).key).toMatch(/^B[\w-]{86}$/);
  });

  test("removing someone's access turns off their devices, and nobody else's", async () => {
    await turnOn("bob");
    const { endpoint } = await turnOn("carol");
    await db.batch(removeAccess("bob", new Date()).split(";").filter((sql) => sql.trim()).map((sql) => db.prepare(sql)));
    const { results } = await db.prepare("SELECT endpoint FROM devices").all();
    expect(results).toEqual([{ endpoint }]);
  });
});
