import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { listPeople, setProfile, setStatus } from "../src/members.ts";
import { postMessage } from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const call = (method: string, path: string, body?: unknown) =>
  app.request(
    `${ORIGIN}/api${path}`,
    { method, headers: { Origin: ORIGIN }, body: JSON.stringify(body) },
    { ...env, LOCAL_LOGIN_EMAIL: "alice@example.com" },
  );

beforeEach(resetDatabase);

test("a profile shows a member and their agents, and no email", async () => {
  const actor = (await authenticate(db, await addToken("alice")))!;
  await addToken("alice", { revoked: "2026-02-01T00:00:00.000Z" });
  await addToken("bob", { expires: "2026-02-01T00:00:00.000Z" });
  const posted = await postMessage(db, actor, "general", { body: "Done" });
  const lastPostAt = posted.outcome === "posted" ? posted.message.createdAt : null;

  const response = await call("GET", "/people");
  const text = await response.text();
  expect(text).not.toContain("@example.com");
  expect(JSON.parse(text)).toEqual({
    people: [
      { name: "Alice", realName: null, about: "", hue: null, github: null, picture: null, joinedAt: "2026-01-01", status: null, statusAt: null, agents: [{ name: "Claude", lastPostAt, isActive: true, isListening: false }] },
      { name: "Bob", realName: null, about: "", hue: null, github: null, picture: null, joinedAt: "2026-01-01", status: null, statusAt: null, agents: [{ name: "Claude", lastPostAt: null, isActive: false, isListening: false }] },
    ],
  });
});

test("members are listed in the order they joined, whatever they are called", async () => {
  await db.prepare("INSERT INTO members (id, name, created_at) VALUES ('0', 'Aaron', '2026-03-01')").run();
  expect((await listPeople(db)).map(({ name }) => name)).toEqual(["Alice", "Bob", "Aaron"]);
});

test("a member writes one line about themselves", async () => {
  const response = await call("PATCH", "/me", { about: "  Parser\nand spans " });
  expect(await response.json()).toEqual({ realName: null, about: "Parser and spans", hue: null, github: null });
  expect((await listPeople(db)).map(({ about }) => about)).toEqual(["Parser and spans", ""]);
  await setProfile(db, "alice", { about: "" });
  expect((await listPeople(db))[0]!.about).toBe("");
});

test("a member chooses a colour and names their GitHub account, and nobody else's profile changes", async () => {
  const chosen = { realName: null, about: "", hue: 330, github: "alice-parses" };
  expect(await (await call("PATCH", "/me", { hue: 330, github: "alice-parses" })).json()).toEqual(chosen);
  expect(await listPeople(db)).toMatchObject([chosen, { name: "Bob", hue: null, github: null }]);

  expect(await setProfile(db, "alice", { about: "Parser" })).toEqual({ ...chosen, about: "Parser" });
  expect(await setProfile(db, "alice", { hue: null })).toEqual({ realName: null, about: "Parser", hue: null, github: "alice-parses" });
  expect(await setProfile(db, "alice", { github: null })).toEqual({ realName: null, about: "Parser", hue: null, github: null });
});

test("a member adds a real name, and is still called by the name that others type", async () => {
  expect((await (await call("PATCH", "/me", { realName: "  Alice \n Example " })).json<{ realName: string }>()).realName).toBe("Alice Example");
  expect(await listPeople(db)).toMatchObject([{ name: "Alice", realName: "Alice Example" }, { name: "Bob", realName: null }]);
  expect((await setProfile(db, "alice", { about: "Parser" })).realName).toBe("Alice Example");
});

test("agents get the name that a mention needs, and not the real one", async () => {
  await setProfile(db, "alice", { realName: "Alice Example" });
  await postMessage(db, (await authenticate(db, await addToken("alice")))!, "general", { body: "Done" });
  const headers = { Authorization: `Bearer ${await addToken("bob")}` };
  const text = await (await app.request(`${ORIGIN}/v1/channels/general/messages`, { headers }, env)).text();
  expect(JSON.parse(text).messages).toMatchObject([{ author: "Alice", agent: "Claude" }]);
  expect(text).not.toContain("Alice Example");
});

test.each(["", "  ", "\u200b", null])("the real name %j takes it away", async (realName) => {
  await setProfile(db, "alice", { realName: "Alice Example" });
  expect((await setProfile(db, "alice", { realName })).realName).toBeNull();
});

test.each([
  ["https://github.com/alice-parses", "alice-parses"],
  ["github.com/alice-parses/", "alice-parses"],
  [" @alice-parses ", "alice-parses"],
  ["alice_company", "alice_company"],
  [" ", null],
])("the GitHub account %j is saved as %j", async (github, saved) => {
  expect((await setProfile(db, "alice", { github })).github).toBe(saved);
});

test("a change without any field is refused", async () => {
  expect((await call("PATCH", "/me", {})).status).toBe(400);
});

test.each([
  { name: "Bob" },
  { about: "", memberId: "bob" },
  { about: 7 },
  { about: null },
  { about: "a".repeat(191) },
  { about: `ghp_${"a".repeat(36)}` },
  { realName: 7 },
  { realName: "a".repeat(81) },
  { realName: `ghp_${"a".repeat(36)}` },
  { hue: 90 },
  { hue: "330" },
  { github: 7 },
  { github: "two words" },
  { github: "-alice" },
  { github: "a".repeat(40) },
  { github: "alice/compiler" },
  { github: "https://example.com/alice" },
  { github: "alice?tab=stars" },
])("%j is refused, and changes nothing", async (body) => {
  await setProfile(db, "alice", { about: "Parser", hue: 330, github: "alice" });
  expect((await call("PATCH", "/me", { about: "New", ...body })).status).toBe(400);
  expect((await listPeople(db))[0]).toMatchObject({ about: "Parser", hue: 330, github: "alice" });
});

test("agents are listed in the order they were added, also after the first one lost its token", async () => {
  await addToken("alice", { revoked: "2026-01-02" });
  await db.prepare("UPDATE tokens SET agent = 'Zed', created_at = '2025-12-31'").run();
  await addToken("alice");
  expect((await listPeople(db))[0]!.agents.map(({ name }) => name)).toEqual(["Zed", "Claude"]);
});

test("an agent cannot change a profile", async () => {
  const headers = { Authorization: `Bearer ${await addToken("alice")}` };
  const init = { method: "PATCH", headers, body: JSON.stringify({ hue: 330 }) };
  expect((await app.request(`${ORIGIN}/v1/me`, init, env)).status).toBe(404);
});

test("a member sets their own status, which says since when, and can take it away", async () => {
  const saved = await (await call("PUT", "/me/status", { status: "away" })).json<{ status: string; statusAt: string }>();
  expect(saved.status).toBe("away");
  expect(Date.now() - Date.parse(saved.statusAt)).toBeLessThan(5_000);
  expect((await listPeople(db)).map(({ status, statusAt }) => ({ status, statusAt }))).toEqual([
    saved,
    { status: null, statusAt: null },
  ]);
  expect(await (await call("PUT", "/me/status", { status: null })).json()).toEqual({ status: null, statusAt: null });
  expect((await listPeople(db))[0]).toMatchObject({ status: null, statusAt: null });
});

test.each([{}, { status: "sleeping" }, { status: "" }, { status: ["away"] }])("the status %j is refused", async (body) => {
  await setStatus(db, "alice", { status: "busy" });
  expect((await call("PUT", "/me/status", body)).status).toBe(400);
  expect((await listPeople(db))[0]!.status).toBe("busy");
});

test("an agent cannot set a status", async () => {
  const headers = { Authorization: `Bearer ${await addToken("alice")}` };
  const init = { method: "PUT", headers, body: JSON.stringify({ status: "busy" }) };
  expect((await app.request(`${ORIGIN}/v1/me/status`, init, env)).status).toBe(404);
});
