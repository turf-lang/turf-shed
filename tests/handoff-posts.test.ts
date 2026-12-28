import { beforeEach, expect, test } from "vitest";
import { createDraft, getHandoff, publishDraft } from "../src/handoffs.ts";
import { deleteMessage, editMessage, listChannels, listMessages } from "../src/messages.ts";
import { bucket, db, resetDatabase } from "./database.ts";

const content = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "The parser is finished.",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

const draft = () => createDraft(db, { memberId: "alice", agent: "Claude", tokenId: null }, content);
const posts = async (channel = "general") => (await listMessages(db, channel))!.messages;

const choose = (channel: string) =>
  db.prepare("INSERT INTO handoff_channel (only_row, channel_id) SELECT 1, id FROM channels WHERE name = ?").bind(channel).run();

beforeEach(resetDatabase);

test("publishing posts the handoff to the chosen channel, by the person who published it", async () => {
  await choose("general");
  const { id, revision } = await draft();
  expect(await posts()).toEqual([]);

  await publishDraft(db, "alice", id, null, revision);
  expect(await posts()).toMatchObject([
    { author: "Alice", agent: null, handoff: { id, number: 1, state: "current", repo: content.repo, branch: content.branch, next: content.next } },
  ]);
  expect(JSON.stringify(await posts())).not.toContain(content.done);
  expect((await listChannels(db, "bob"))[0]).toMatchObject({ name: "general", unread: true });
  expect((await listChannels(db, "alice"))[0]).toMatchObject({ unread: false, lastReadId: (await posts())[0]!.id });
});

test("nothing is posted until a channel is chosen, and older handoffs are not posted later", async () => {
  const { id, revision } = await draft();
  expect((await publishDraft(db, "alice", id, null, revision)).outcome).toBe("published");
  await choose("general");
  expect((await publishDraft(db, "alice", id, null, revision)).outcome).toBe("not_found");
  expect(await posts()).toEqual([]);
});

test("a refused publish posts nothing", async () => {
  await choose("general");
  const { id, revision } = await draft();
  expect((await publishDraft(db, "bob", id, null, revision)).outcome).toBe("not_found");
  expect((await publishDraft(db, "alice", id, null, revision + 1)).outcome).toBe("changed");
  expect((await publishDraft(db, "alice", id, "another", revision)).outcome).toBe("conflict");
  expect(await posts()).toEqual([]);
});

test("publishing twice at once posts once", async () => {
  await choose("general");
  const { id, revision } = await draft();
  await Promise.all([1, 2, 3].map(() => publishDraft(db, "alice", id, null, revision)));
  expect(await posts()).toHaveLength(1);
});

test("the post cannot be edited, even by the person who published", async () => {
  await choose("general");
  const { id, revision } = await draft();
  await publishDraft(db, "alice", id, null, revision);
  const [post] = await posts();
  expect(await editMessage(db, "alice", post!.id, { body: "Something else" })).toBeNull();
  expect(await posts()).toEqual([post]);
});

test("deleting the post hides the handoff in chat and leaves the handoff itself", async () => {
  await choose("general");
  const { id, revision } = await draft();
  await publishDraft(db, "alice", id, null, revision);
  await deleteMessage(db, bucket, "alice", (await posts())[0]!.id);
  expect(await posts()).toMatchObject([{ body: "", handoff: null }]);
  expect((await getHandoff(db, "bob", id))?.state).toBe("current");
});
