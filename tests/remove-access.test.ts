import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { removeAccess } from "../scripts/admin-sql.ts";
import { createDraft, listHandoffs, publishDraft } from "../src/handoffs.ts";
import { listMessages, postMessage } from "../src/messages.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const signIn = async (member: string) =>
  (await app.request(`${ORIGIN}/api/me`, {}, { ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com` })).status;

const useToken = async (token: string) =>
  (await app.request(`${ORIGIN}/v1/channels`, { headers: { Authorization: `Bearer ${token}` } }, env)).status;

async function run(member: string) {
  const statements = removeAccess(member, new Date()).split(";").filter((sql) => sql.trim());
  const [first] = await db.batch(statements.map((sql) => db.prepare(sql)));
  return first!.results;
}

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
});

test("stops a member's sign-in and every token at once, and nobody else's", async () => {
  const tokens = [await addToken("alice"), await addToken("alice")];
  await addToken("alice", { expires: "2026-01-02T00:00:00.000Z" });
  const bobs = await addToken("bob");
  expect(await signIn("alice")).toBe(200);

  expect(await run("alice")).toEqual([{ name: "Alice", tokens: 2 }]);
  expect(await signIn("alice")).toBe(403);
  for (const token of tokens) expect(await useToken(token)).toBe(401);
  expect(await signIn("bob")).toBe(200);
  expect(await useToken(bobs)).toBe(200);
});

test("takes the member's status away, because they cannot change it any more", async () => {
  await db.prepare("UPDATE members SET status = 'online', status_at = '2026-06-15'").run();
  await run("alice");
  const { results } = await db.prepare("SELECT id, status, status_at AS at FROM members ORDER BY id").all();
  expect(results).toEqual([{ id: "alice", status: null, at: null }, { id: "bob", status: "online", at: "2026-06-15" }]);
});

test("takes the member's real name and GitHub account away, and nobody else's", async () => {
  await db.prepare("UPDATE members SET github = id, real_name = id").run();
  await run("alice");
  const { results } = await db.prepare("SELECT id, github, real_name AS name FROM members ORDER BY id").all();
  expect(results).toEqual([{ id: "alice", github: null, name: null }, { id: "bob", github: "bob", name: "bob" }]);
});

test("deletes the member's picture, and nobody else's", async () => {
  await db.prepare("INSERT INTO pictures (id, member_id, jpeg) SELECT id, id, x'ff' FROM members").run();
  await run("alice");
  expect((await db.prepare("SELECT member_id FROM pictures").all()).results).toEqual([{ member_id: "bob" }]);
});

test("keeps the member's messages and handoffs, under their name", async () => {
  const actor = { memberId: "alice", agent: null, tokenId: null };
  await postMessage(db, actor, "general", { body: "Still here" });
  const draft = await createDraft(db, actor, {
    repo: "example/compiler",
    branch: "main",
    commit: "a".repeat(40),
    pushed: true,
    done: "",
    inProgress: "",
    next: "Add codegen.",
    blockers: "",
    gotchas: "",
  });
  await publishDraft(db, "alice", draft.id, null, draft.revision);

  await run("alice");
  expect((await listMessages(db, "general"))!.messages).toMatchObject([{ body: "Still here", author: "Alice" }]);
  expect(await listHandoffs(db, "bob", {})).toMatchObject([{ id: draft.id, author: "Alice", state: "current" }]);
});

test("keeps the time a token was revoked before, and can be repeated", async () => {
  await addToken("alice", { revoked: "2026-01-05T00:00:00.000Z" });
  await run("alice");
  expect(await run("alice")).toEqual([{ name: "Alice", tokens: 0 }]);
  expect(await db.prepare("SELECT revoked_at FROM tokens").first("revoked_at")).toBe("2026-01-05T00:00:00.000Z");
});

test("changes nobody when there is no such member, even for a name written to break out of the SQL", async () => {
  for (const name of ["nobody", "x' OR '1'='1"]) expect(await run(name)).toEqual([]);
  expect(await signIn("alice")).toBe(200);
});
