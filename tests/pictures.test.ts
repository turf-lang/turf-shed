import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { listPeople } from "../src/members.ts";
import { PICTURE_BYTES } from "../src/person.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const call = (member: string, method: string, path: string, body?: BodyInit, headers = {}) =>
  app.request(`${ORIGIN}/api${path}`, { method, headers: { Origin: ORIGIN, ...headers }, body }, { ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com` });

/** Has every value a byte can have, so that a picture that was changed on the way shows it. */
function jpeg(size = 1_000, seed = 0) {
  const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 7 + seed) % 256);
  bytes.set([0xff, 0xd8, 0xff]);
  bytes.set([0xff, 0xd9], size - 2);
  return bytes;
}

const picturesOf = async () => (await listPeople(db)).map(({ picture }) => picture);

async function save(member: string, bytes = jpeg()) {
  const response = await call(member, "PUT", "/me/picture", bytes);
  expect(response.status).toBe(200);
  return (await response.json<{ picture: string }>()).picture;
}

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
});

test("a member's picture is on their profile, and their teammates see it as it was sent", async () => {
  const bytes = jpeg(PICTURE_BYTES);
  const id = await save("alice", bytes);
  expect(await picturesOf()).toEqual([id, null]);

  const response = await call("bob", "GET", `/pictures/${id}`);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});

test("a browser keeps a picture, and nothing else from the API", async () => {
  const id = await save("alice");
  const cachingOf = async (path: string) => (await call("bob", "GET", path)).headers.get("Cache-Control");
  expect(await cachingOf(`/pictures/${id}`)).toBe("private, max-age=31536000, immutable");
  expect(await cachingOf("/pictures/other")).toBe("no-store");
  expect(await cachingOf("/people")).toBe("no-store");
});

test("a new picture has a new address, and the one before it is deleted", async () => {
  const [first, bobs] = [await save("alice"), await save("bob")];
  const second = await save("alice", jpeg(1_000, 1));
  expect(second).not.toBe(first);
  expect(await picturesOf()).toEqual([second, bobs]);
  expect((await call("alice", "GET", `/pictures/${first}`)).status).toBe(404);
});

test("a member removes their own picture and nobody else's", async () => {
  await save("alice");
  const bobs = await save("bob");
  expect((await call("alice", "DELETE", "/me/picture")).status).toBe(204);
  expect(await picturesOf()).toEqual([null, bobs]);
});

test.each([
  ["nothing", new Uint8Array()],
  ["one byte too many", jpeg(PICTURE_BYTES + 1)],
  ["half of a JPEG", jpeg().slice(0, 500)],
  ["a PNG", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ["a page", new TextEncoder().encode("<script>alert(1)</script>")],
])("%s is refused, and the picture before it stays", async (_, bytes) => {
  const id = await save("alice");
  expect((await call("alice", "PUT", "/me/picture", bytes, { "Content-Type": "image/jpeg" })).status).toBe(400);
  expect(await picturesOf()).toEqual([id, null]);
});

test("only a member who is signed in can see a picture, and only from Shed can one be saved", async () => {
  const id = await save("alice");
  expect((await call("stranger", "GET", `/pictures/${id}`)).status).toBe(403);
  expect((await call("alice", "PUT", "/me/picture", jpeg(), { Origin: "https://example.com" })).status).toBe(403);
});

test("an agent cannot see or change a picture", async () => {
  const id = await save("alice");
  const headers = { Authorization: `Bearer ${await addToken("alice")}` };
  const ask = async (method: string, path: string) => (await app.request(`${ORIGIN}/v1${path}`, { method, headers }, env)).status;
  expect(await ask("GET", `/pictures/${id}`)).toBe(404);
  expect(await ask("DELETE", "/me/picture")).toBe(404);
  expect(await picturesOf()).toEqual([id, null]);
});

test("a backup with the largest picture can be restored", async () => {
  const bytes = jpeg(PICTURE_BYTES);
  const id = await save("alice", bytes);
  const row = await db
    .prepare(`SELECT 'INSERT INTO "pictures" ("id","member_id","jpeg") VALUES(' || quote(id) || ',' || quote(member_id) || ',' || quote(jpeg) || ');' AS sql FROM pictures`)
    .first<{ sql: string }>();
  expect(row!.sql.length).toBeLessThan(100_000);

  await db.prepare("DELETE FROM pictures").run();
  await db.prepare(row!.sql).run();
  expect(new Uint8Array(await (await call("alice", "GET", `/pictures/${id}`)).arrayBuffer())).toEqual(bytes);
});
