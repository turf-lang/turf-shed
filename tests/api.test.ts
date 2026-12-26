import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import app from "../src/index.ts";
import { generateToken, hashToken } from "../src/tokens.ts";
import { db, resetDatabase } from "./database.ts";

const FUTURE = "2999-01-01T00:00:00.000Z";
const PAST = "2020-01-01T00:00:00.000Z";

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

let alice: string;
let bob: string;

async function addToken(member: string, { expires = FUTURE, revoked = null as string | null } = {}) {
  const token = generateToken();
  await db
    .prepare("INSERT INTO tokens VALUES (?, ?, 'Claude', ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), member, await hashToken(token), PAST, expires, revoked)
    .run();
  return token;
}

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const response = await app.request(
    `/v1${path}`,
    {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    env,
  );
  return { status: response.status, body: await response.json<any>() };
}

beforeEach(async () => {
  await resetDatabase();
  alice = await addToken("alice");
  bob = await addToken("bob");
});

describe("tokens", () => {
  test.each([
    ["GET", "/handoffs"],
    ["GET", "/handoffs/some-id"],
    ["POST", "/handoffs"],
    ["PATCH", "/handoffs/some-id"],
    ["POST", "/handoffs/some-id/publish"],
  ])("are required for %s %s", async (method, path) => {
    expect((await call(null, method, path)).status).toBe(401);
  });

  test("are refused when unknown, expired or revoked", async () => {
    const expired = await addToken("alice", { expires: PAST });
    const revoked = await addToken("alice", { revoked: PAST });

    for (const token of [generateToken(), expired, revoked]) {
      expect((await call(token, "GET", "/handoffs")).status).toBe(401);
    }
  });

  test("are not stored in readable form", async () => {
    const { results } = await db.prepare("SELECT * FROM tokens").all();
    expect(JSON.stringify(results)).not.toContain(alice);
  });
});

test("a handoff goes from draft to edited to published to the team", async () => {
  const created = await call(alice, "POST", "/handoffs", content);
  expect(created.status).toBe(201);
  expect(created.body.handoff).toMatchObject({ ...content, author: "Alice", agent: "Claude", state: "draft" });
  const path = `/handoffs/${created.body.handoff.id}`;

  expect((await call(bob, "GET", path)).status).toBe(404);
  expect((await call(bob, "PATCH", path, { next: "Changed" })).status).toBe(404);
  expect((await call(bob, "POST", `${path}/publish`, { replaces: null })).status).toBe(404);

  const edited = await call(alice, "PATCH", path, { next: "Write docs." });
  expect(edited.body.handoff).toMatchObject({ ...content, next: "Write docs." });

  expect((await call(alice, "POST", `${path}/publish`, { replaces: null })).status).toBe(200);
  const list = await call(bob, "GET", "/handoffs?repo=example/compiler&branch=main");
  expect(list.body.handoffs).toMatchObject([{ next: "Write docs.", state: "current" }]);
  expect((await call(alice, "PATCH", path, { next: "Changed" })).status).toBe(404);
});

test("publishing over an unseen handoff returns 409 and the current one", async () => {
  const first = (await call(alice, "POST", "/handoffs", content)).body.handoff;
  const second = (await call(bob, "POST", "/handoffs", content)).body.handoff;
  await call(alice, "POST", `/handoffs/${first.id}/publish`, { replaces: null });

  const conflict = await call(bob, "POST", `/handoffs/${second.id}/publish`, { replaces: null });
  expect(conflict.status).toBe(409);
  expect(conflict.body.current.id).toBe(first.id);

  const retried = await call(bob, "POST", `/handoffs/${second.id}/publish`, { replaces: first.id });
  expect(retried.status).toBe(200);
});

test("publishing without saying what it replaces is refused", async () => {
  const { id } = (await call(alice, "POST", "/handoffs", content)).body.handoff;
  expect((await call(alice, "POST", `/handoffs/${id}/publish`, {})).status).toBe(400);
  expect((await call(alice, "POST", `/handoffs/${id}/publish`)).status).toBe(400);
});

describe("invalid input", () => {
  test.each([
    ["broken JSON", "{", "valid JSON"],
    ["something other than an object", [], "JSON object"],
    ["a missing field", { ...content, next: undefined }, "next is missing"],
    ["an unknown field", { ...content, author: "Bob" }, "unknown field"],
    ["the wrong type", { ...content, pushed: "yes" }, "pushed must be true or false"],
    ["text that is too long", { ...content, done: "x".repeat(10_001) }, "done must be at most"],
  ])("is refused: %s", async (_, body, problem) => {
    const response = await call(alice, "POST", "/handoffs", body);
    expect(response.status).toBe(400);
    expect(response.body.problems.join()).toContain(problem);
  });

  test("is refused when the request is too large", async () => {
    expect((await call(alice, "POST", "/handoffs", "x".repeat(300_000))).status).toBe(413);
  });
});

test("a secret is refused on create and edit, and is not echoed back", async () => {
  const secret = `ghp_${"a1".repeat(18)}`;
  const created = await call(alice, "POST", "/handoffs", { ...content, gotchas: `Use ${secret} here` });
  expect(created.status).toBe(400);
  expect(created.body.problems[0]).toContain("gotchas seems to contain a GitHub token");
  expect(JSON.stringify(created.body)).not.toContain(secret);

  const { id } = (await call(alice, "POST", "/handoffs", content)).body.handoff;
  expect((await call(alice, "PATCH", `/handoffs/${id}`, { done: secret })).status).toBe(400);
});
