import { beforeEach, expect, test } from "vitest";
import { proposeDecision } from "../src/decisions.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import {
  createChannel,
  findChannelId,
  listChanges,
  listChannels,
  listMessages,
  listPins,
  markRead,
  postMessage,
  readThread,
  renameChannel,
} from "../src/messages.ts";
import { db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const rename = (channel: string, name: unknown) => renameChannel(db, channel, name);
const channels = async () => (await listChannels(db, "bob")).slice(3).map(({ name, earlierNames }) => [name, earlierNames.sort()]);
const post = async (channel: string, body = "Hi") => {
  const result = await postMessage(db, alice, channel, { body });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
};

beforeEach(async () => {
  await resetDatabase();
  await createChannel(db, "parser");
});

test("a renamed channel keeps its messages and its place, and every way in still takes the old name", async () => {
  const before = await post("parser");
  await createChannel(db, "editor");
  expect(await rename("parser", "syntax")).toEqual({ outcome: "renamed", name: "syntax" });
  expect(await channels()).toEqual([["syntax", ["parser"]], ["editor", []]]);

  const after = await post("parser", "Again");
  expect(after.channel).toBe("syntax");
  const ids = [before.id, after.id];
  expect((await listMessages(db, "parser"))!.messages.map(({ id }) => id)).toEqual(ids);
  expect((await listChanges(db, "parser", 0))!.messages.map(({ id }) => id)).toEqual(ids);
  expect((await readThread(db, "parser", before.id))!.message.channel).toBe("syntax");
  expect(await listPins(db, "parser")).toEqual([]);
  expect(await markRead(db, "bob", "parser", 999_999)).toBe(true);
  expect(await proposeDecision(db, alice, "parser", { outcome: "We rename", reason: "Clearer" })).toMatchObject({ outcome: "saved" });
});

test("no other channel can take a name that still leads somewhere", async () => {
  await rename("parser", "syntax");
  await createChannel(db, "editor");
  expect(await createChannel(db, "parser")).toBeNull();
  for (const name of ["parser", "syntax", "general"]) expect(await rename("editor", name)).toEqual({ outcome: "taken" });
  await expect(db.prepare("INSERT INTO channels (name, created_at) VALUES ('parser', '')").run()).rejects.toThrow("had it before");
  await expect(db.prepare("UPDATE channels SET name = 'parser' WHERE name = 'editor'").run()).rejects.toThrow("had it before");
  expect(await channels()).toEqual([["syntax", ["parser"]], ["editor", []]]);
});

test("a channel can be renamed again, and take an old name of its own back", async () => {
  const id = await findChannelId(db, "parser");
  await rename("parser", "syntax");
  await rename("parser", "grammar");
  expect(await channels()).toEqual([["grammar", ["parser", "syntax"]]]);
  expect(await rename("grammar", "parser")).toEqual({ outcome: "renamed", name: "parser" });
  expect(await channels()).toEqual([["parser", ["grammar", "syntax"]]]);
  expect(await rename("parser", "parser")).toEqual({ outcome: "renamed", name: "parser" });
  for (const name of ["parser", "syntax", "grammar"]) expect(await findChannelId(db, name)).toBe(id);
});

test("a name has to be one, and the channel has to exist", async () => {
  await expect(rename("parser", "My Parser")).rejects.toThrow(InputError);
  expect(await rename("nowhere", "somewhere")).toEqual({ outcome: "not_found" });
  expect(await channels()).toEqual([["parser", []]]);
});

test("looking a channel up by name still reads only its own messages", async () => {
  for (let i = 0; i < 30; i++) await post("general");
  await post("parser");
  const { meta } = await db
    .prepare(`SELECT m.id FROM messages m JOIN channels c ON c.id = m.channel_id
      WHERE c.id = COALESCE((SELECT id FROM channels WHERE name = ?1), (SELECT channel_id FROM earlier_channel_names WHERE name = ?1))
        AND m.thread_id IS NULL ORDER BY m.id DESC LIMIT 50`)
    .bind("parser")
    .run();
  expect(meta.rows_read).toBeLessThan(15);
});
