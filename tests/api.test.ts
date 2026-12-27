import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import { app } from "./app.ts";
import { getHandoff, publishDraft } from "../src/handoffs.ts";
import { AGENT_HOURLY_LIMIT } from "../src/messages.ts";
import { generateToken } from "../src/tokens.ts";
import { addToken, db, resetDatabase } from "./database.ts";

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
    ["GET", "/channels"],
    ["GET", "/channels/general/messages"],
    ["POST", "/channels/general/messages"],
    ["GET", "/decisions"],
    ["GET", "/decisions/1"],
    ["POST", "/channels/decisions/decisions"],
    ["PATCH", "/decisions/1"],
    ["GET", "/known-issues"],
    ["GET", "/known-issues/1"],
    ["POST", "/channels/known-issues/known-issues"],
    ["PATCH", "/known-issues/1"],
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

test("a draft is saved and edited, with a link to review it, and stays private until published", async () => {
  const created = await call(alice, "POST", "/handoffs", content);
  expect(created.status).toBe(201);
  expect(created.body.handoff).toMatchObject({ ...content, author: "Alice", agent: "Claude", state: "draft" });
  const path = `/handoffs/${created.body.handoff.id}`;
  expect(created.body.reviewUrl).toMatch(new RegExp(`^https?://[^/]+${path}$`));

  expect((await call(bob, "GET", path)).status).toBe(404);
  expect((await call(bob, "PATCH", path, { next: "Changed" })).status).toBe(404);

  const edited = await call(alice, "PATCH", path, { next: "Write docs." });
  expect(edited.body.handoff).toMatchObject({ ...content, next: "Write docs." });

  expect(edited.body.reviewUrl).toBe(created.body.reviewUrl);

  await publishDraft(db, "alice", created.body.handoff.id, null, edited.body.handoff.revision);
  const list = await call(bob, "GET", "/handoffs?repo=example/compiler&branch=main");
  expect(list.body.handoffs).toMatchObject([{ next: "Write docs.", state: "current" }]);
  expect((await call(alice, "PATCH", path, { next: "Changed" })).status).toBe(404);
});

test("a token cannot publish or discard, even its owner's own draft", async () => {
  const { id, revision } = (await call(alice, "POST", "/handoffs", content)).body.handoff;
  const choice = { replaces: null, revision };

  const headers = { Authorization: `Bearer ${alice}`, Origin: "https://shed.test" };
  const statusOf = async (method: string, path: string) =>
    (await app.request(`https://shed.test${path}`, { method, headers, body: JSON.stringify(choice) }, env)).status;

  expect(await statusOf("POST", `/v1/handoffs/${id}/publish`)).toBe(404);
  expect(await statusOf("DELETE", `/v1/handoffs/${id}`)).toBe(404);
  expect(await statusOf("POST", `/api/handoffs/${id}/publish`)).toBe(401);
  expect(await statusOf("DELETE", `/api/handoffs/${id}`)).toBe(401);
  expect((await getHandoff(db, "alice", id))?.state).toBe("draft");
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

describe("channels", () => {
  const GENERAL = "/channels/general/messages";

  test("carry messages between tokens", async () => {
    const { cursor } = (await call(bob, "GET", GENERAL)).body;
    const posted = await call(alice, "POST", GENERAL, { body: "Hello" });
    expect(posted.status).toBe(201);
    const { id } = posted.body.message;
    expect((await call(bob, "POST", GENERAL, { body: "Hi", thread: id })).status).toBe(201);

    expect((await call(bob, "GET", GENERAL)).body.messages).toMatchObject([{ id, author: "Alice", replyCount: 1 }]);
    expect((await call(bob, "GET", `${GENERAL}?after=${cursor}`)).body.messages).toHaveLength(2);
    expect((await call(bob, "GET", `${GENERAL}?before=${id}`)).body.messages).toEqual([]);
    expect((await call(bob, "GET", `${GENERAL}?thread=${id}`)).body.replies).toMatchObject([{ body: "Hi" }]);
    const { channels } = (await call(bob, "GET", "/channels")).body;
    expect(channels[0]).toMatchObject({ name: "general", unread: true });
  });

  test("answer 404 when the channel or thread does not exist", async () => {
    expect((await call(alice, "GET", "/channels/nowhere/messages")).status).toBe(404);
    expect((await call(alice, "GET", `${GENERAL}?thread=999999`)).status).toBe(404);
    expect((await call(alice, "POST", "/channels/nowhere/messages", { body: "Hi" })).status).toBe(404);
    expect((await call(alice, "POST", GENERAL, { body: "Hi", thread: 999_999 })).status).toBe(404);
  });

  test.each(["after=x", "after=-1", "before=1.5", "thread=", "after=1&thread=2", "limit=5"])(
    "refuse to read with ?%s",
    async (query) => {
      expect((await call(alice, "GET", `${GENERAL}?${query}`)).status).toBe(400);
    },
  );

  test("answer 429 once a token reaches its hourly limit", async () => {
    for (let i = 0; i < AGENT_HOURLY_LIMIT; i++) await call(alice, "POST", GENERAL, { body: `${i}` });
    expect((await call(alice, "POST", GENERAL, { body: "One more" })).status).toBe(429);
    expect((await call(bob, "POST", GENERAL, { body: "Still fine" })).status).toBe(201);
  });

  test("cannot be created, and messages cannot be deleted, with a token", async () => {
    const { id } = (await call(alice, "POST", GENERAL, { body: "Hello" })).body.message;
    const headers = { Authorization: `Bearer ${alice}` };
    const create = { method: "POST", headers, body: JSON.stringify({ name: "compiler" }) };
    expect((await app.request("/v1/channels", create, env)).status).toBe(404);
    expect((await app.request(`/v1${GENERAL}/${id}`, { method: "DELETE", headers }, env)).status).toBe(404);
    expect((await call(alice, "GET", GENERAL)).body.messages).toMatchObject([{ id, deletedAt: null }]);
  });
});

describe("decisions", () => {
  const proposal = { outcome: "Error codes are never reused", reason: "People search for them." };
  const propose = async (input: object = {}) =>
    (await call(alice, "POST", "/channels/decisions/decisions", { ...proposal, ...input })).body.decision;

  test("are proposed, read, found and changed", async () => {
    const created = await call(alice, "POST", "/channels/decisions/decisions", proposal);
    const { id, revision } = created.body.decision;
    expect(created).toMatchObject({ status: 201, body: { decision: { ...proposal, agent: "Claude", state: "proposed" } } });
    expect(created.body.url).toMatch(new RegExp(`/decisions/${id}$`));

    expect(await call(bob, "GET", `/decisions/${id}`)).toMatchObject({ status: 200, body: { decision: { id } } });
    expect((await call(bob, "GET", "/decisions?q=search")).body.decisions).toMatchObject([{ id }]);
    expect((await call(bob, "GET", "/decisions?q=nothing")).body.decisions).toEqual([]);
    expect((await call(bob, "GET", "/decisions?state=decided")).body.decisions).toEqual([]);
    expect(await call(alice, "PATCH", `/decisions/${id}`, { revision, reason: "Because" })).toMatchObject({
      status: 200,
      body: { decision: { reason: "Because", revision: revision + 1 } },
    });
  });

  test("cannot be settled with a token, by any route or field", async () => {
    const { id, revision } = await propose();
    for (const [method, path] of [
      ["POST", `/decisions/${id}/decide`],
      ["POST", `/decisions/${id}/drop`],
      ["PUT", `/decisions/${id}`],
      ["DELETE", `/decisions/${id}`],
    ] as const) {
      expect((await app.request(`/v1${path}`, { method, headers: { Authorization: `Bearer ${alice}` } }, env)).status).toBe(404);
    }
    expect((await call(alice, "PATCH", `/decisions/${id}`, { revision, state: "decided" })).status).toBe(400);
    expect((await call(alice, "POST", "/channels/decisions/decisions", { ...proposal, state: "decided" })).status).toBe(400);
    expect((await call(bob, "GET", `/decisions/${id}`)).body.decision.state).toBe("proposed");
  });

  test("refusals say why", async () => {
    const { id, revision } = await propose();
    for (const [token, method, path, body, status] of [
      [alice, "POST", "/channels/nowhere/decisions", proposal, 404],
      [alice, "POST", "/channels/decisions/decisions", { ...proposal, thread: 999_999 }, 404],
      [alice, "POST", "/channels/decisions/decisions", { outcome: "No reason" }, 400],
      [bob, "PATCH", `/decisions/${id}`, { revision, reason: "Because" }, 404],
      [alice, "PATCH", `/decisions/${id}`, { revision: revision + 1, reason: "Because" }, 409],
      [alice, "GET", "/decisions/999", undefined, 404],
      [alice, "GET", "/decisions/abc", undefined, 404],
      [alice, "GET", "/decisions?state=open", undefined, 400],
    ] as const) {
      const answer = await call(token, method, path, body);
      expect(answer).toMatchObject({ status, body: { error: expect.any(String) } });
    }
  });
});

describe("known issues", () => {
  const content = { repo: "acme/compiler", problem: "Release builds cannot find a type", github: "acme/compiler#12" };
  const path = "/channels/known-issues/known-issues";
  const add = async (input: object = {}) => (await call(alice, "POST", path, { ...content, ...input })).body.knownIssue;

  test("are added, read, found and changed", async () => {
    const created = await call(alice, "POST", path, content);
    const { id, revision } = created.body.knownIssue;
    expect(created).toMatchObject({ status: 201, body: { knownIssue: { ...content, agent: "Claude", state: "open" } } });
    expect(created.body.url).toMatch(new RegExp(`/known-issues/${id}$`));

    expect(await call(bob, "GET", `/known-issues/${id}`)).toMatchObject({ status: 200, body: { knownIssue: { id } } });
    for (const [query, count] of [
      ["", 1],
      ["?q=release", 1],
      ["?q=nothing", 0],
      ["?repo=acme/compiler", 1],
      ["?repo=acme/editor", 0],
      ["?state=closed", 0],
    ] as const) {
      expect((await call(bob, "GET", `/known-issues${query}`)).body.knownIssues, query).toHaveLength(count);
    }
    expect(await call(alice, "PATCH", `/known-issues/${id}`, { revision, workaround: "Use a debug build" })).toMatchObject({
      status: 200,
      body: { knownIssue: { workaround: "Use a debug build", revision: revision + 1 } },
    });
  });

  test("cannot be closed or reopened with a token, by any route or field", async () => {
    const { id, revision } = await add();
    for (const [method, action] of [
      ["POST", "/close"],
      ["POST", "/reopen"],
      ["PUT", ""],
      ["DELETE", ""],
    ] as const) {
      const headers = { Authorization: `Bearer ${alice}` };
      expect((await app.request(`/v1/known-issues/${id}${action}`, { method, headers }, env)).status).toBe(404);
    }
    const closing = { state: "closed", ending: "Fixed" };
    expect((await call(alice, "PATCH", `/known-issues/${id}`, { revision, ...closing })).status).toBe(400);
    expect((await call(alice, "POST", path, { ...content, ...closing })).status).toBe(400);
    expect((await call(bob, "GET", `/known-issues/${id}`)).body.knownIssue.state).toBe("open");
  });

  test("the same GitHub issue is refused with the one that exists, unless it is a separate problem", async () => {
    const { id } = await add();
    expect(await call(bob, "POST", path, content)).toMatchObject({ status: 409, body: { knownIssue: { id } } });
    expect((await call(bob, "POST", path, { ...content, separate: true })).status).toBe(201);
  });

  test("refusals say why", async () => {
    const { id, revision } = await add();
    for (const [token, method, path, body, status] of [
      [alice, "POST", "/channels/nowhere/known-issues", content, 404],
      [alice, "POST", "/channels/known-issues/known-issues", { ...content, thread: 999_999 }, 404],
      [alice, "POST", "/channels/known-issues/known-issues", { problem: "No repo" }, 400],
      [bob, "PATCH", `/known-issues/${id}`, { revision, workaround: "Wait" }, 404],
      [alice, "PATCH", `/known-issues/${id}`, { revision: revision + 1, workaround: "Wait" }, 409],
      [alice, "GET", "/known-issues/999", undefined, 404],
      [alice, "GET", "/known-issues/abc", undefined, 404],
      [alice, "GET", "/known-issues?state=fixed", undefined, 400],
      [alice, "GET", "/known-issues?repo=compiler", undefined, 400],
    ] as const) {
      expect(await call(token, method, path, body)).toMatchObject({ status, body: { error: expect.any(String) } });
    }
  });
});
