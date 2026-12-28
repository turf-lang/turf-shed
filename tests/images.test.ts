import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { IMAGE_BYTES, IMAGE_LIMIT, IMAGE_SIDE } from "../src/image.ts";
import { hasRoomFor, type NewImage } from "../src/images.ts";
import type { Message } from "../src/message.ts";
import { deleteMessage, listMessages, postMessage, searchMessages } from "../src/messages.ts";
import { app } from "./app.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";
const alice: Actor = { memberId: "alice", agent: null, tokenId: null };

const call = (member: string, method: string, path: string, body?: BodyInit, headers = {}) =>
  app.request(`${ORIGIN}/api${path}`, { method, headers: { Origin: ORIGIN, ...headers }, body }, { ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com` });

/** Has every value a byte can have, so that a file that was changed on the way shows it. */
function webp(size = 1_000, seed = 0) {
  const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 7 + seed) % 256);
  bytes.set(new TextEncoder().encode("RIFF"));
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
}

function jpeg() {
  const bytes = webp();
  bytes.set([0xff, 0xd8, 0xff]);
  return bytes;
}

const SIZE = { width: 1_600, height: 900 };

async function send(member: string, message: object, files = [webp()], headers = {}) {
  const form = new FormData();
  form.set("message", JSON.stringify({ sizes: files.map(() => SIZE), ...message }));
  for (const file of files) form.append("image", new Blob([file]));
  return call(member, "POST", "/channels/general/messages/with-images", form, headers);
}

async function post(member: string, message: object, files?: Uint8Array<ArrayBuffer>[]): Promise<Message> {
  const response = await send(member, message, files);
  expect(response.status).toBe(201);
  return (await response.json<{ message: Message }>()).message;
}

const storedFiles = async () => (await bucket.list()).objects.map(({ key }) => key);
const read = async (id: string) => new Uint8Array(await (await call("bob", "GET", `/images/${id}`)).arrayBuffer());

beforeEach(async () => {
  await resetDatabase();
  await bucket.delete(await storedFiles());
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
});

describe("sending images", () => {
  test("keeps their order, and teammates see them as they were sent", async () => {
    const files = [webp(IMAGE_BYTES), jpeg(), webp(1_000, 2), webp(1_000, 3)];
    const message = await post("alice", { body: "Look at these" }, files);
    expect(message).toMatchObject({ body: "Look at these", isOnlyImages: false });
    expect(message.images.map(({ width, height }) => ({ width, height }))).toEqual(files.map(() => SIZE));
    for (const [index, { id }] of message.images.entries()) expect(await read(id)).toEqual(files[index]);
    expect((await listMessages(db, "general"))!.messages[0]!.images).toEqual(message.images);
  });

  test("needs no text, and the message is then called after them", async () => {
    const one = await post("alice", { body: "" });
    expect(one).toMatchObject({ body: "Image", isOnlyImages: true });
    const answer = await post("bob", { body: " ", replyTo: one.id }, [webp(), webp()]);
    expect(answer).toMatchObject({ body: "2 images", isOnlyImages: true, replyTo: { id: one.id, start: "Image" } });
    expect(await searchMessages(db, ["image"])).toEqual([]);
  });

  test("works in a thread", async () => {
    const { id } = await post("alice", { body: "Start" });
    expect(await post("bob", { body: "", thread: id })).toMatchObject({ threadId: id });
  });

  test("a word that is typed later takes the place of the name", async () => {
    const { id, images } = await post("alice", { body: "" });
    const response = await call("alice", "PATCH", `/messages/${id}`, JSON.stringify({ body: "The new screen" }));
    expect((await response.json<{ message: Message }>()).message).toMatchObject({ body: "The new screen", isOnlyImages: false, images });
  });

  test.each<[string, object, Uint8Array<ArrayBuffer>[]]>([
    ["no images", { body: "Hello" }, []],
    ["too many images", { body: "" }, Array.from({ length: IMAGE_LIMIT + 1 }, () => webp())],
    ["one byte too many", { body: "" }, [webp(IMAGE_BYTES + 1)]],
    ["a GIF", { body: "" }, [new TextEncoder().encode("GIF89a and more")]],
    ["a page", { body: "" }, [new TextEncoder().encode("<script>alert(1)</script>")]],
    ["an empty file", { body: "" }, [new Uint8Array()]],
    ["a side that is too long", { body: "", sizes: [{ width: IMAGE_SIDE + 1, height: 1 }] }, [webp()]],
    ["a side that is no number", { body: "", sizes: [{ width: "1", height: 1 }] }, [webp()]],
    ["a missing size", { body: "", sizes: [] }, [webp()]],
    ["a key in the text", { body: `AKIA${"A".repeat(16)}` }, [webp()]],
    ["one good and one bad image", { body: "" }, [webp(), new Uint8Array(5)]],
  ])("refuses %s and stores nothing", async (_, message, files) => {
    expect((await send("alice", message, files)).status).toBe(400);
    expect(await storedFiles()).toEqual([]);
    expect((await listMessages(db, "general"))!.messages).toEqual([]);
  });

  test("stores nothing when there is nowhere to post", async () => {
    expect((await send("alice", { body: "", thread: 999 })).status).toBe(404);
    expect((await send("alice", { body: "", replyTo: 999 })).status).toBe(404);
    expect(await storedFiles()).toEqual([]);
  });

  test("refuses a request that is no form, or far too large", async () => {
    const path = "/channels/general/messages/with-images";
    expect((await call("alice", "POST", path, "{}")).status).toBe(400);
    const huge = new Uint8Array((IMAGE_LIMIT + 1) * IMAGE_BYTES);
    expect((await call("alice", "POST", path, huge, { "Content-Length": `${huge.length}` })).status).toBe(413);
  });

  test("takes the files back when the message cannot be saved", async () => {
    await db.prepare("CREATE TRIGGER refuse BEFORE INSERT ON images BEGIN SELECT RAISE(ABORT, 'refused'); END").run();
    const image: NewImage = { id: "one", type: "image/webp", ...SIZE, file: webp().buffer };
    try {
      await expect(postMessage(db, alice, "general", { body: "" }, { bucket, images: [image] })).rejects.toThrow("refused");
    } finally {
      await db.prepare("DROP TRIGGER refuse").run();
    }
    expect(await storedFiles()).toEqual([]);
    expect((await listMessages(db, "general"))!.messages).toEqual([]);
  });

  test("ends when the space for images is used", async () => {
    await post("alice", { body: "" });
    const image: NewImage = { id: "one", type: "image/webp", ...SIZE, file: webp().buffer };
    expect(await hasRoomFor(db, [image], 2_000)).toBe(true);
    expect(await hasRoomFor(db, [image], 1_999)).toBe(false);
  });
});

describe("deleting a message", () => {
  test("deletes its images and no others", async () => {
    const gone = await post("alice", { body: "Oops" }, [webp(), jpeg()]);
    const kept = await post("alice", { body: "" });
    expect((await call("alice", "DELETE", `/messages/${gone.id}`)).status).toBe(204);
    expect(await storedFiles()).toEqual([kept.images[0]!.id]);
    expect((await call("alice", "GET", `/images/${gone.images[0]!.id}`)).status).toBe(404);
    expect((await listMessages(db, "general"))!.messages[0]).toMatchObject({ body: "", images: [], isOnlyImages: false });
    expect(await db.prepare("SELECT COUNT(*) AS count FROM images").first("count")).toBe(1);
  });

  test("is only for its member, so nobody else can delete the images", async () => {
    const { id, images } = await post("alice", { body: "" });
    expect(await deleteMessage(db, bucket, "bob", id)).toBe(false);
    expect(await storedFiles()).toEqual([images[0]!.id]);
  });

  test("keeps the message when its images could not be deleted, so that it can be tried again", async () => {
    const { id } = await post("alice", { body: "" });
    const broken = { delete: () => Promise.reject(new Error("offline")) } as unknown as R2Bucket;
    await expect(deleteMessage(db, broken, "alice", id)).rejects.toThrow("offline");
    expect((await listMessages(db, "general"))!.messages[0]!.images).toHaveLength(1);
    expect(await deleteMessage(db, bucket, "alice", id)).toBe(true);
    expect(await storedFiles()).toEqual([]);
  });
});

describe("who can see and send images", () => {
  test("a browser keeps an image, and not a missing one", async () => {
    const [image] = (await post("alice", { body: "" }, [jpeg()])).images;
    const response = await call("bob", "GET", `/images/${image!.id}`);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect((await call("bob", "GET", "/images/other")).headers.get("Cache-Control")).toBe("no-store");
  });

  test("only a member who is signed in, and only from Shed", async () => {
    const [image] = (await post("alice", { body: "" })).images;
    expect((await call("stranger", "GET", `/images/${image!.id}`)).status).toBe(403);
    expect((await send("alice", { body: "" }, [webp()], { Origin: "https://example.com" })).status).toBe(403);
    expect((await app.request(`${ORIGIN}/v1/images/${image!.id}`, {}, env)).status).toBe(401);
  });

  test("an agent sees them, and cannot send any", async () => {
    const [image] = (await post("alice", { body: "" })).images;
    const headers = { Authorization: `Bearer ${await addToken("alice")}` };
    const seen = await app.request(`${ORIGIN}/v1/images/${image!.id}`, { headers }, env);
    expect(new Uint8Array(await seen.arrayBuffer())).toEqual(webp());
    const sent = await app.request(`${ORIGIN}/v1/channels/general/messages/with-images`, { method: "POST", headers }, env);
    expect(sent.status).toBe(404);
  });
});

test.each([
  ["a fifth image", "INSERT INTO images VALUES ('x', ?1, 4, 1, 1, 1)"],
  ["two images in one place", "INSERT INTO images VALUES ('x', ?1, 0, 1, 1, 1)"],
  ["a file that is too large", "INSERT INTO images VALUES ('x', ?1, 1, 1, 1, 1048577)"],
])("the database refuses %s", async (_, sql) => {
  const { id } = await post("alice", { body: "" });
  await expect(db.prepare(sql).bind(id).run()).rejects.toThrow(/constraint/i);
});

test("the database gives a deleted message no images", async () => {
  const { id } = await post("alice", { body: "" });
  await deleteMessage(db, bucket, "alice", id);
  await expect(db.prepare("INSERT INTO images VALUES ('x', ?1, 0, 1, 1, 1)").bind(id).run()).rejects.toThrow("takes no images");
});
