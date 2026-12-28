import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { renameMember } from "../scripts/admin-sql.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const run = async (member: string, name: string) => (await db.prepare(renameMember(member, name)).all()).results;

const signIn = async () =>
  (await app.request(`${ORIGIN}/api/me`, {}, { ...env, LOCAL_LOGIN_EMAIL: "alice@example.com" })).json();

beforeEach(resetDatabase);

test("keeps a member's sign-in, tokens and messages, which show the new name", async () => {
  const headers = { Authorization: `Bearer ${await addToken("alice")}`, "Content-Type": "application/json" };
  const messages = `${ORIGIN}/v1/channels/general/messages`;
  const post = (body: string) => app.request(messages, { method: "POST", headers, body: JSON.stringify({ body }) }, env);
  expect((await post("Before")).status).toBe(201);

  expect(await run("Alice", "Carol")).toEqual([{ name: "Carol" }]);
  expect(await signIn()).toEqual({ name: "Carol" });
  expect((await post("After")).status).toBe(201);
  const list = await (await app.request(messages, { headers }, env)).json<{ messages: { body: string; author: string }[] }>();
  expect(list.messages.map(({ body, author }) => [body, author])).toEqual([["Before", "Carol"], ["After", "Carol"]]);
});

test("refuses a name that someone else has, in any capitals", async () => {
  await expect(run("Alice", "bob")).rejects.toThrow("UNIQUE");
  expect(await signIn()).toEqual({ name: "Alice" });
});

test("can change only the capitals, and takes any quotes as part of the name", async () => {
  expect(await run("alice", "ALICE")).toEqual([{ name: "ALICE" }]);
  expect(await run("ALICE", "O'Neil")).toEqual([{ name: "O'Neil" }]);
});

test("changes nobody when there is no such member", async () => {
  expect(await run("Dave", "Carol")).toEqual([]);
  const { results } = await db.prepare("SELECT name FROM members ORDER BY id").all();
  expect(results).toEqual([{ name: "Alice" }, { name: "Bob" }]);
});
