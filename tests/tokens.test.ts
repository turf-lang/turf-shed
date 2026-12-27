import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { listPeople } from "../src/members.ts";
import { TOKEN_DAYS, TOKEN_LIMIT, type AgentToken, type NewToken } from "../src/token.ts";
import { createToken, DAY_MS, listTokens, revokeToken } from "../src/tokens.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const callAs = (member: string, method: string, path: string, body?: unknown, headers: Record<string, string> = { Origin: ORIGIN }) =>
  app.request(
    `${ORIGIN}/api${path}`,
    { method, headers, body: JSON.stringify(body) },
    { ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com` },
  );

const create = async (member: string, name: string) =>
  (await callAs(member, "POST", "/me/tokens", { name })).json<NewToken>();

const useToken = async (token: string) =>
  (await app.request(`${ORIGIN}/v1/channels`, { headers: { Authorization: `Bearer ${token}` } }, env)).status;

const countTokens = () => db.prepare("SELECT COUNT(*) AS n FROM tokens").first<number>("n");

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
});

test("a member creates a token that works for their own agent, for a limited time", async () => {
  const response = await callAs("alice", "POST", "/me/tokens", { name: " T3  Code " });
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const made = await response.json<NewToken>();
  expect(made.agent).toBe("T3 Code");
  expect(Date.parse(made.expiresAt) - Date.parse(made.createdAt)).toBe(TOKEN_DAYS * DAY_MS);

  const posted = await app.request(
    `${ORIGIN}/v1/channels/general/messages`,
    { method: "POST", headers: { Authorization: `Bearer ${made.token}` }, body: JSON.stringify({ body: "Hello" }) },
    env,
  );
  expect(await posted.json()).toMatchObject({ message: { author: "Alice", agent: "T3 Code" } });
});

test("the token is in the first answer only, and is stored as a hash", async () => {
  const { token, ...rest } = await create("alice", "Codex");
  const listed = await (await callAs("alice", "GET", "/me/tokens")).text();
  expect(JSON.parse(listed)).toEqual({ tokens: [rest] });
  const { results } = await db.prepare("SELECT * FROM tokens").all();
  for (const text of [listed, JSON.stringify(results), JSON.stringify(await listPeople(db))]) expect(text).not.toContain(token);
});

test("nobody chooses whose agent it is", async () => {
  await callAs("alice", "POST", "/me/tokens", { name: "Codex", memberId: "bob", member: "Bob" });
  expect(await listTokens(db, "bob")).toEqual([]);
  expect(await listTokens(db, "alice")).toHaveLength(1);
});

test("a member sees and switches off only their own tokens", async () => {
  const mine = await create("alice", "Codex");
  const theirs = await create("bob", "Codex");
  const { tokens } = await (await callAs("alice", "GET", "/me/tokens")).json<{ tokens: AgentToken[] }>();
  expect(tokens.map(({ id }) => id)).toEqual([mine.id]);

  expect((await callAs("alice", "DELETE", `/me/tokens/${theirs.id}`)).status).toBe(404);
  expect(await useToken(theirs.token)).toBe(200);
  expect((await callAs("alice", "DELETE", `/me/tokens/${mine.id}`)).status).toBe(204);
  expect(await useToken(mine.token)).toBe(401);
  expect(await listTokens(db, "alice")).toEqual([]);
});

test("switching a token off again changes nothing", async () => {
  const { id } = await create("alice", "Codex");
  expect(await revokeToken(db, "alice", id, new Date("2026-06-01"))).toBe(true);
  expect(await revokeToken(db, "alice", id, new Date("2026-06-02"))).toBe(false);
  expect(await db.prepare("SELECT revoked_at FROM tokens").first("revoked_at")).toBe("2026-06-01T00:00:00.000Z");
});

test("tokens that ended are not listed, and the newest comes first", async () => {
  await addToken("alice", { revoked: "2026-02-01T00:00:00.000Z" });
  await addToken("alice", { expires: "2026-02-01T00:00:00.000Z" });
  await createToken(db, "alice", { name: "Older" }, new Date(Date.now() - DAY_MS));
  await createToken(db, "alice", { name: "Newer" });
  expect((await listTokens(db, "alice")).map(({ agent }) => agent)).toEqual(["Newer", "Older"]);
});

test("a member can have a limited number of tokens that work, even when they ask at the same moment", async () => {
  await addToken("alice", { revoked: "2026-02-01T00:00:00.000Z" });
  await addToken("alice", { expires: "2026-02-01T00:00:00.000Z" });
  const asked = Array.from({ length: TOKEN_LIMIT + 3 }, () => callAs("alice", "POST", "/me/tokens", { name: "Codex" }));
  const statuses = (await Promise.all(asked)).map(({ status }) => status);
  expect(statuses.filter((status) => status === 201)).toHaveLength(TOKEN_LIMIT);
  expect(statuses.filter((status) => status === 409)).toHaveLength(3);
  expect((await callAs("bob", "POST", "/me/tokens", { name: "Codex" })).status).toBe(201);

  await revokeToken(db, "alice", (await listTokens(db, "alice"))[0]!.id);
  expect((await callAs("alice", "POST", "/me/tokens", { name: "Codex" })).status).toBe(201);
});

test("a name that differs only in its capitals is the member's same agent", async () => {
  await create("alice", "T3 Code");
  expect((await create("alice", "t3 code")).agent).toBe("T3 Code");
  expect((await create("bob", "t3 code")).agent).toBe("t3 code");
});

test.each([
  undefined,
  7,
  "",
  "  ",
  "\u200b",
  "a".repeat(41),
  "@Claude",
  "Claude`",
  "Claude\u202e",
  "Claude via Bob",
  "VIA",
  `shed_${"a".repeat(64)}`,
])("the name %j is refused", async (name) => {
  expect((await callAs("alice", "POST", "/me/tokens", { name })).status).toBe(400);
  expect(await countTokens()).toBe(0);
});

test.each(["Claude Code", "Trivia bot", "Zoë’s laptop (2)", "エージェント", "gpt-5.5"])("the name %j is kept", async (name) => {
  expect((await create("alice", name)).agent).toBe(name);
});

test("an agent can neither create, see nor switch off tokens", async () => {
  const { id, token } = await create("alice", "Codex");
  const headers = { Authorization: `Bearer ${token}`, Origin: ORIGIN };
  for (const [method, path] of [["POST", "/me/tokens"], ["GET", "/me/tokens"], ["DELETE", `/me/tokens/${id}`]] as const) {
    const init = { method, headers, body: method === "POST" ? JSON.stringify({ name: "Another" }) : undefined };
    expect((await app.request(`${ORIGIN}/v1${path}`, init, env)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/api${path}`, init, { ...env, LOCAL_LOGIN_EMAIL: undefined })).status).toBe(401);
  }
  expect(await countTokens()).toBe(1);
  expect(await useToken(token)).toBe(200);
});

test("another website cannot create or switch off a token", async () => {
  const { id, token } = await create("alice", "Codex");
  const elsewhere = { Origin: "https://example.com" };
  expect((await callAs("alice", "POST", "/me/tokens", { name: "Another" }, elsewhere)).status).toBe(403);
  expect((await callAs("alice", "DELETE", `/me/tokens/${id}`, undefined, elsewhere)).status).toBe(403);
  expect(await countTokens()).toBe(1);
  expect(await useToken(token)).toBe(200);
});

test("a member whose access was just removed gets no token", async () => {
  await db.prepare("UPDATE members SET email = NULL WHERE id = 'alice'").run();
  expect(await createToken(db, "alice", { name: "Codex" })).toBeNull();
  expect(await countTokens()).toBe(0);
});
