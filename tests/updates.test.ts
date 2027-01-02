import { beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { findLeaks, removeLeaks } from "../src/leaks.ts";
import { AGENT_CHANGE_LIMIT, authenticate, LimitError } from "../src/tokens.ts";
import { readGithubLink, SUMMARY_LIMIT, TITLE_LIMIT } from "../src/update.ts";
import { changeUpdate, countNewUpdates, deleteUpdate, getUpdate, listUpdates, markUpdatesRead, postUpdate } from "../src/updates.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };
const content = { kind: "fixed", title: "Nightly builds link again", summary: "The old image is pinned.", repo: "acme/compiler" };
const pull = "https://github.com/acme/compiler/pull/415";
const issue = "https://github.com/acme/compiler/issues/409";

const agentOf = async (member: string) => (await authenticate(db, await addToken(member)))!;
const post = (input: object = {}, actor = alice) => postUpdate(db, actor, { ...content, ...input });
const titles = async (filter = {}) => (await listUpdates(db, filter)).map(({ title }) => title);
const problemsOf = async (input: object) => {
  const error = await post(input).catch((error) => error);
  expect(error).toBeInstanceOf(InputError);
  return (error as InputError).problems.join("; ");
};

beforeEach(resetDatabase);

describe("posting", () => {
  test("keeps what was sent, and who sent it", async () => {
    const update = await post({ links: [pull, issue] }, await agentOf("alice"));
    expect(update).toMatchObject({ ...content, links: [pull, issue], author: "Alice", agent: "Claude", editedAt: null, redactedBy: null });
    expect(await getUpdate(db, update.id)).toEqual(update);
  });

  test("makes one paragraph of the text, and one short address of each link", async () => {
    const links = [`${pull}/files?w=1`, "https://www.github.com/acme/compiler/pull/415#issuecomment-1", ` ${issue} `];
    const update = await post({ title: " Builds\nlink ", summary: "One.\n\nTwo.", links });
    expect(update).toMatchObject({ title: "Builds link", summary: "One. Two.", links: [pull, issue] });
  });

  test("refuses what is missing, too long or not a link to GitHub", async () => {
    expect(await problemsOf({ kind: "removed" })).toContain("kind must be one of: added, fixed, changed");
    expect(await problemsOf({ title: undefined })).toBe("title is missing");
    expect(await problemsOf({ title: "a".repeat(TITLE_LIMIT + 1) })).toContain("at most 100");
    expect(await problemsOf({ summary: "a".repeat(SUMMARY_LIMIT + 1) })).toContain("at most 300");
    expect(await problemsOf({ summary: " \u200b" })).toContain("summary must be text and not empty");
    expect(await problemsOf({ repo: "compiler" })).toContain("owner/name");
    expect(await problemsOf({ channel: "general" })).toContain("unknown field");
    const numbered = [1, 2, 3, 4, 5, 6].map((number) => `https://github.com/acme/compiler/pull/${number}`);
    expect(await problemsOf({ links: numbered })).toContain("at most 5");
    for (const link of ["acme/compiler#12", "https://github.com/acme/compiler", "https://example.com/acme/compiler/pull/1", 12]) {
      expect(await problemsOf({ links: [link] })).toContain("links to GitHub issues or pull requests");
    }
    expect(await listUpdates(db)).toEqual([]);
  });

  test("counts towards what an agent can save in an hour, and not for a person", async () => {
    const agent = await agentOf("alice");
    await db.prepare("UPDATE tokens SET changes = ?, changes_since = ?").bind(AGENT_CHANGE_LIMIT, new Date().toISOString()).run();
    await expect(post({}, agent)).rejects.toThrow(LimitError);
    await post();
    expect(await listUpdates(db)).toHaveLength(1);
  });
});

test("a link says whether it is an issue or a pull request", () => {
  expect(readGithubLink(pull)).toEqual({ kind: "pull", repo: "acme/compiler", number: 415, url: pull });
  expect(readGithubLink(issue)).toMatchObject({ kind: "issue", number: 409 });
  expect(readGithubLink(`${pull} and more`)).toBeNull();
});

test("the list has the newest first, and finds words, a number, a repo and a link", async () => {
  const first = await post({ title: "First", links: [pull] });
  await post({ title: "Second", kind: "added", repo: "acme/editor" });
  expect(await titles()).toEqual(["Second", "First"]);
  expect(await titles({ repo: "ACME/Editor" })).toEqual(["Second"]);
  expect(await titles({ words: ["PINNED", "first"] })).toEqual(["First"]);
  expect(await titles({ words: [pull] })).toEqual(["First"]);
  expect(await titles({ words: [`update ${first.id}`] })).toEqual(["First"]);
  expect(await titles({ words: ["nothing"] })).toEqual([]);
});

describe("changing", () => {
  test("is for the member behind it, also when their agent posted it", async () => {
    const { id, revision } = await post({ links: [pull] }, await agentOf("alice"));
    expect(await changeUpdate(db, "bob", id, { revision, title: "Mine" })).toEqual({ outcome: "not_found" });
    const result = await changeUpdate(db, "alice", id, { revision, title: "Better", links: [] });
    expect(result).toMatchObject({ outcome: "saved", update: { title: "Better", summary: content.summary, links: [], agent: "Claude" } });
    expect((await getUpdate(db, id))!.editedAt).not.toBeNull();
  });

  test("does not save over a version that was not read", async () => {
    const { id, revision } = await post();
    await changeUpdate(db, "alice", id, { revision, title: "Second" });
    const late = await changeUpdate(db, "alice", id, { revision, title: "Third" });
    expect(late).toMatchObject({ outcome: "changed", update: { title: "Second" } });
  });

  test("needs something to change", async () => {
    const { id, revision } = await post();
    await expect(changeUpdate(db, "alice", id, { revision })).rejects.toThrow("at least one field");
    await expect(changeUpdate(db, "alice", id, { title: "Better" })).rejects.toThrow("revision is missing");
  });

  test("includes deleting it, and a deleted number is not used again", async () => {
    const { id } = await post();
    expect(await deleteUpdate(db, "bob", id)).toBe(false);
    expect(await deleteUpdate(db, "alice", id)).toBe(true);
    expect(await deleteUpdate(db, "alice", id)).toBe(false);
    expect(await getUpdate(db, id)).toBeNull();
    expect((await post()).id).toBeGreaterThan(id);
  });
});

describe("what is new", () => {
  test("is what others and your agents posted since you looked", async () => {
    await post({}, bob);
    await post({}, await agentOf("alice"));
    const { id } = await post();
    expect(await countNewUpdates(db, "alice")).toBe(2);
    expect(await countNewUpdates(db, "bob")).toBe(2);
    await markUpdatesRead(db, "alice", id);
    expect(await countNewUpdates(db, "alice")).toBe(0);
    expect(await countNewUpdates(db, "bob")).toBe(2);
    await post({}, bob);
    expect(await countNewUpdates(db, "alice")).toBe(1);
  });

  test("never goes back, nor ahead of what exists", async () => {
    await markUpdatesRead(db, "alice", 999_999);
    const first = await post({}, bob);
    expect(await countNewUpdates(db, "alice")).toBe(1);
    const second = await post({}, bob);
    await markUpdatesRead(db, "alice", second.id + 1_000);
    await markUpdatesRead(db, "alice", first.id);
    expect(await countNewUpdates(db, "alice")).toBe(0);
    await post({}, bob);
    expect(await countNewUpdates(db, "alice")).toBe(1);
  });
});

test("a leaked key is found and taken out, and an edit that still holds it is refused", async () => {
  const key = "hunter2-9f2c-71ab";
  const { id, revision } = await post({ title: `Use ${key}`, summary: `Set ${key}, then ${key}` });
  const place = { kind: "update", id, title: "Use [removed]", fields: ["title", "summary"], count: 3 };
  expect(await findLeaks(db, "bob", { key })).toEqual([place]);
  expect(await removeLeaks(db, "bob", { key })).toEqual([place]);
  expect(await getUpdate(db, id)).toMatchObject({ title: "Use [removed]", summary: "Set [removed], then [removed]", redactedBy: "Bob" });
  expect(await changeUpdate(db, "alice", id, { revision, title: `Use ${key}` })).toMatchObject({ outcome: "changed" });
});
