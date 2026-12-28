import { beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import type { KnownIssue } from "../src/known-issue.ts";
import {
  addKnownIssue,
  changeKnownIssue,
  closeKnownIssue,
  getKnownIssue,
  listKnownIssues,
  reopenKnownIssue,
} from "../src/known-issues.ts";
import {
  AGENT_HOURLY_LIMIT,
  deleteMessage,
  editMessage,
  listChanges,
  listMessages,
  postMessage,
  readThread,
  searchMessages,
} from "../src/messages.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };
const content = { repo: "acme/compiler", problem: "Release builds cannot find a type" };
const github = "acme/compiler#12";

const agentOf = async (member: string) => (await authenticate(db, await addToken(member)))!;
const all = () => listKnownIssues(db, { states: ["open", "closed"] });
const posts = async (channel = "known-issues") => (await listMessages(db, channel))!.messages;
const repliesTo = async ({ channel, threadId }: KnownIssue) => (await readThread(db, channel, threadId))!.replies;
const cursorOf = async (channel = "known-issues") => (await listMessages(db, channel))!.cursor;
const changedSince = async (cursor: number, channel = "known-issues") =>
  (await listChanges(db, channel, cursor))!.messages.map(({ id }) => id);

async function add(input: object = {}, actor: Actor = alice, channel = "known-issues"): Promise<KnownIssue> {
  const result = await addKnownIssue(db, actor, channel, { ...content, ...input });
  if (result.outcome !== "saved") throw new Error(result.outcome);
  return result.knownIssue;
}

const close = ({ id }: KnownIssue, ending = "Fixed in 2.5.1", member = "bob") => closeKnownIssue(db, member, id, { ending });

async function startThread(channel = "general"): Promise<number> {
  const result = await postMessage(db, bob, channel, { body: "Is anyone else seeing this?" });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message.id;
}

beforeEach(resetDatabase);

describe("adding", () => {
  test("a person or an agent can, and only the repo and the problem are needed", async () => {
    expect(await add()).toMatchObject({
      ...content,
      github: null,
      symptoms: "",
      workaround: "",
      state: "open",
      ending: null,
      author: "Alice",
      agent: null,
    });
    expect(await add({ github, symptoms: "It stops", workaround: "Use a debug build" }, await agentOf("bob"))).toMatchObject({
      github,
      symptoms: "It stops",
      workaround: "Use a debug build",
      author: "Bob",
      agent: "Claude",
    });
  });

  test("starts a thread when there is none", async () => {
    const { threadId, channel } = await add();
    expect(channel).toBe("known-issues");
    expect(await posts()).toMatchObject([{ id: threadId, threadId: null, body: "Added a known issue", author: "Alice" }]);
  });

  test("replies in the thread it came from, and shows that thread as changed", async () => {
    const thread = await startThread();
    const cursor = await cursorOf("general");
    const added = await add({ thread }, alice, "general");
    expect(added).toMatchObject({ threadId: thread, channel: "general" });
    const replies = await repliesTo(added);
    expect(replies).toMatchObject([{ body: "Added a known issue", author: "Alice" }]);
    expect(await changedSince(cursor, "general")).toEqual([replies[0]!.id, thread]);
  });

  test("refuses a channel or thread that is not there, and saves nothing", async () => {
    const thread = await startThread();
    expect(await addKnownIssue(db, alice, "nowhere", content)).toEqual({ outcome: "channel_not_found" });
    expect(await addKnownIssue(db, alice, "known-issues", { ...content, thread })).toEqual({ outcome: "thread_not_found" });
    expect(await all()).toEqual([]);
    expect(await posts()).toEqual([]);
  });

  test("counts towards an agent's posts, and saves nothing past the limit", async () => {
    const agent = await agentOf("alice");
    for (let i = 1; i < AGENT_HOURLY_LIMIT; i++) await postMessage(db, agent, "general", { body: "Hello" });
    await add({}, agent);
    expect(await addKnownIssue(db, agent, "known-issues", { ...content, github })).toEqual({ outcome: "too_many" });
    expect(await all()).toHaveLength(1);
    expect(await posts()).toHaveLength(1);
  });

  test("those sent at the same moment each get their own number and thread", async () => {
    const saved = await Promise.all([add(), add({}, bob), add()]);
    expect(new Set(saved.map(({ id }) => id)).size).toBe(3);
    expect(new Set(saved.map(({ threadId }) => threadId)).size).toBe(3);
  });

  test("puts the problem on one line", async () => {
    expect((await add({ problem: " Release\n builds  fail " })).problem).toBe("Release builds fail");
  });

  test.each([
    "https://github.com/acme/compiler/issues/12",
    "https://www.github.com/acme/compiler/issues/12/",
    "https://github.com/acme/compiler/issues/12?tab=all#issuecomment-5",
    " acme/compiler#12 ",
  ])("reads the GitHub issue in %j", async (link) => {
    expect((await add({ github: link })).github).toBe(github);
  });

  test.each([
    { repo: "compiler" },
    { repo: undefined },
    { repo: `acme/${"a".repeat(200)}` },
    { problem: "\n" },
    { problem: undefined },
    { problem: "a".repeat(201) },
    { symptoms: "a".repeat(10_001) },
    { workaround: null },
    { workaround: `Use ghp_${"a".repeat(36)}` },
    { github: "#12" },
    { github: "acme/compiler#0" },
    { github: "https://example.com/acme/compiler/issues/12" },
    { github: "https://github.com/acme/compiler/pull/12" },
    { github: "javascript:alert(1)//acme/compiler#12" },
    { thread: "1" },
    { separate: "yes" },
    { state: "closed" },
    { ending: "Fixed" },
  ])("refuses %j", async (input) => {
    await expect(addKnownIssue(db, alice, "known-issues", { ...content, ...input })).rejects.toThrow(InputError);
    expect(await posts()).toEqual([]);
  });
});

describe("the same GitHub issue", () => {
  test("is refused at first, names the one that exists, and posts nothing", async () => {
    const { id } = await add({ github });
    const before = await posts();
    const again = { ...content, github: "Acme/Compiler#12" };
    expect(await addKnownIssue(db, bob, "known-issues", again)).toMatchObject({ outcome: "duplicate", knownIssue: { id } });
    expect(await posts()).toEqual(before);
    expect(await add({ ...again, separate: true })).toMatchObject({ id: id + 1 });
  });

  test("is refused when the other one is closed, and an open one is named first", async () => {
    const closed = await add({ github });
    await close(closed);
    const again = () => addKnownIssue(db, bob, "known-issues", { ...content, github });
    expect(await again()).toMatchObject({ outcome: "duplicate", knownIssue: { id: closed.id, state: "closed" } });
    const open = await add({ github, separate: true });
    await close(await add({ github, separate: true }));
    expect(await again()).toMatchObject({ outcome: "duplicate", knownIssue: { id: open.id } });
  });

  test("is saved once when two people send it at the same moment", async () => {
    const send = (actor: Actor) => addKnownIssue(db, actor, "known-issues", { ...content, github });
    const results = await Promise.all([send(alice), send(bob)]);
    expect(results.map(({ outcome }) => outcome).sort()).toEqual(["duplicate", "saved"]);
    expect(await posts()).toHaveLength(1);
  });

  test("is refused in a change too, unless it was there already", async () => {
    const first = await add({ github });
    const { id, revision } = await add();
    expect(await changeKnownIssue(db, alice, id, { revision, github })).toMatchObject({
      outcome: "duplicate",
      knownIssue: { id: first.id },
    });
    expect(await getKnownIssue(db, id)).toMatchObject({ github: null, revision });
    expect(await changeKnownIssue(db, alice, id, { revision, github, separate: true })).toMatchObject({ outcome: "saved" });
    expect(await changeKnownIssue(db, alice, id, { revision: revision + 1, github, problem: "Reworded" })).toMatchObject({
      outcome: "saved",
      knownIssue: { problem: "Reworded" },
    });
  });
});

describe("changing", () => {
  test("any person can, it says who did it last, and the rest stays", async () => {
    const { id, revision } = await add({ github, symptoms: "It stops" });
    expect(await changeKnownIssue(db, bob, id, { revision, workaround: "Use a debug build" })).toMatchObject({
      outcome: "saved",
      knownIssue: {
        ...content,
        github,
        symptoms: "It stops",
        workaround: "Use a debug build",
        author: "Alice",
        editedBy: "Bob",
        editedAgent: null,
        revision: revision + 1,
      },
    });
  });

  test("the workaround and the link can be taken away", async () => {
    const { id, revision } = await add({ github, workaround: "Use a debug build" });
    expect(await changeKnownIssue(db, alice, id, { revision, workaround: "", github: null })).toMatchObject({
      knownIssue: { workaround: "", github: null },
    });
  });

  test("an agent can change its own member's, and nobody else's", async () => {
    await add({ github });
    const { id, revision } = await add();
    const others = await agentOf("bob");
    for (const input of [{ workaround: "Wait" }, { github }]) {
      expect(await changeKnownIssue(db, others, id, { revision, ...input })).toEqual({ outcome: "not_found" });
    }
    expect(await getKnownIssue(db, id)).toMatchObject({ workaround: "", github: null, revision });
    expect(await changeKnownIssue(db, await agentOf("alice"), id, { revision, workaround: "Wait" })).toMatchObject({
      outcome: "saved",
      knownIssue: { editedBy: "Alice", editedAgent: "Claude" },
    });
  });

  test("never overwrites a change that was not read, and shows its thread as changed only when it saved", async () => {
    const { id, revision, threadId } = await add();
    const cursor = await cursorOf();
    await changeKnownIssue(db, bob, id, { revision, workaround: "First" });
    expect(await changedSince(cursor)).toEqual([threadId]);
    const later = await cursorOf();
    expect(await changeKnownIssue(db, alice, id, { revision, workaround: "Second" })).toMatchObject({
      outcome: "changed",
      knownIssue: { workaround: "First" },
    });
    expect(await changedSince(later)).toEqual([]);
  });

  test("refuses an empty change, a missing revision and one that is not there", async () => {
    const { id, revision } = await add();
    for (const input of [{ revision }, { revision, separate: true }, { workaround: "None" }, { revision, ending: "Fixed" }]) {
      await expect(changeKnownIssue(db, alice, id, input)).rejects.toThrow(InputError);
    }
    expect(await changeKnownIssue(db, alice, 999, { revision, workaround: "None" })).toEqual({ outcome: "not_found" });
  });
});

describe("closing and reopening", () => {
  test("any person can do both, and the thread keeps how it ended", async () => {
    const added = await add({}, await agentOf("alice"));
    const cursor = await cursorOf();
    expect(await close(added)).toMatchObject({
      outcome: "saved",
      knownIssue: { state: "closed", ending: "Fixed in 2.5.1", stateBy: "Bob" },
    });
    expect(await changedSince(cursor)).toEqual([(await repliesTo(added))[0]!.id, added.threadId]);

    expect(await reopenKnownIssue(db, "alice", added.id)).toMatchObject({
      outcome: "saved",
      knownIssue: { state: "open", ending: null, stateBy: "Alice" },
    });
    expect(await repliesTo(added)).toMatchObject([
      { body: "Closed this known issue: Fixed in 2.5.1", author: "Bob", agent: null },
      { body: "Reopened this known issue", author: "Alice", agent: null },
    ]);
  });

  test("happens once, even when it is asked for at the same moment", async () => {
    const added = await add();
    const closed = await Promise.all([close(added), close(added, "Not a bug", "alice"), close(added)]);
    expect(closed.map(({ outcome }) => outcome).sort()).toEqual(["already_done", "already_done", "saved"]);
    expect(await repliesTo(added)).toHaveLength(1);
    const reopened = await Promise.all([reopenKnownIssue(db, "bob", added.id), reopenKnownIssue(db, "bob", added.id)]);
    expect(reopened.map(({ outcome }) => outcome).sort()).toEqual(["already_done", "saved"]);
    expect(await repliesTo(added)).toHaveLength(2);
  });

  test("a closed one cannot change until it is reopened", async () => {
    const added = await add();
    await close(added);
    const change = () => changeKnownIssue(db, alice, added.id, { revision: added.revision, workaround: "Late" });
    expect(await change()).toMatchObject({ outcome: "closed", knownIssue: { workaround: "" } });
    await expect(
      db.prepare("UPDATE known_issues SET workaround = 'Late' WHERE id = ?").bind(added.id).run(),
    ).rejects.toThrow("can only be reopened");
    await reopenKnownIssue(db, "bob", added.id);
    expect(await change()).toMatchObject({ outcome: "saved" });
  });

  test("needs to say how it ended", async () => {
    const added = await add();
    for (const input of [{}, { ending: " " }, { ending: "a".repeat(501) }, { ending: "Fixed", state: "closed" }]) {
      await expect(closeKnownIssue(db, "bob", added.id, input)).rejects.toThrow(InputError);
    }
    expect(await getKnownIssue(db, added.id)).toEqual(added);
  });

  test("there is no such known issue", async () => {
    expect(await closeKnownIssue(db, "bob", 999, { ending: "Fixed" })).toEqual({ outcome: "not_found" });
    expect(await reopenKnownIssue(db, "bob", 999)).toEqual({ outcome: "not_found" });
  });
});

describe("the posts about a known issue", () => {
  test("cannot be edited, and are not found by a search", async () => {
    const { threadId } = await add();
    expect(await editMessage(db, "alice", threadId, { body: "Something else" })).toBeNull();
    expect(await searchMessages(db, ["known"])).toEqual([]);
    await expect(
      db.prepare("UPDATE messages SET body = 'x', edited_at = 'now', change_order = 999 WHERE id = ?").bind(threadId).run(),
    ).rejects.toThrow("cannot be edited");
  });

  test("can be deleted, which leaves the known issue as it was", async () => {
    const added = await add();
    await deleteMessage(db, bucket, "alice", added.threadId);
    expect(await getKnownIssue(db, added.id)).toEqual(added);
    expect((await close(added)).outcome).toBe("saved");
  });

  test("a known issue cannot be deleted", async () => {
    const { id } = await add();
    await expect(db.prepare("DELETE FROM known_issues WHERE id = ?").bind(id).run()).rejects.toThrow("cannot be deleted");
  });
});

test("the list starts with the newest open ones, and keeps to the states, the repo and the words asked for", async () => {
  const first = await add({ github, symptoms: "error: cannot find type T0" });
  const second = await add({ repo: "acme/editor", workaround: "Save the file first" });
  const closed = await add();
  await close(closed);
  const ids = async (filter: Parameters<typeof listKnownIssues>[1]) =>
    (await listKnownIssues(db, filter)).map(({ id }) => id);

  expect((await all()).map(({ id }) => id)).toEqual([second.id, first.id, closed.id]);
  expect(await ids({ states: ["open"] })).toEqual([second.id, first.id]);
  expect(await ids({ states: ["open", "closed"], repo: "Acme/Compiler" })).toEqual([first.id, closed.id]);
  for (const [words, found] of [
    [["t0", "FIND"], first.id],
    [["save"], second.id],
    [["2.5.1"], closed.id],
    [["compiler#12"], first.id],
    [["issue", `${second.id}`, "editor"], second.id],
  ] as const) {
    expect(await ids({ states: ["open", "closed"], words: [...words] })).toEqual([found]);
  }
});
