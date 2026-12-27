import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { listPeople, setAbout } from "../src/members.ts";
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
      { name: "Alice", about: "", joinedAt: "2026-01-01", agents: [{ name: "Claude", lastPostAt, isActive: true, isListening: false }] },
      { name: "Bob", about: "", joinedAt: "2026-01-01", agents: [{ name: "Claude", lastPostAt: null, isActive: false, isListening: false }] },
    ],
  });
});

test("members are listed in the order they joined, whatever they are called", async () => {
  await db.prepare("INSERT INTO members (id, name, created_at) VALUES ('0', 'Aaron', '2026-03-01')").run();
  expect((await listPeople(db)).map(({ name }) => name)).toEqual(["Alice", "Bob", "Aaron"]);
});

test("a member writes one line about themselves", async () => {
  const response = await call("PATCH", "/me", { about: "  Parser\nand spans " });
  expect(await response.json()).toEqual({ about: "Parser and spans" });
  expect((await listPeople(db)).map(({ about }) => about)).toEqual(["Parser and spans", ""]);
  await setAbout(db, "alice", { about: "" });
  expect((await listPeople(db))[0]!.about).toBe("");
});

test.each([{}, { about: 7 }, { about: "a".repeat(191) }, { about: `ghp_${"a".repeat(36)}` }])("%j is refused", async (body) => {
  expect((await call("PATCH", "/me", body)).status).toBe(400);
});
