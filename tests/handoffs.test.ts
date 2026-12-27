import { beforeEach, describe, expect, test } from "vitest";
import type { HandoffContent } from "../src/handoff.ts";
import {
  createDraft,
  discardDraft,
  getHandoff,
  listHandoffs,
  publishDraft,
  updateDraft,
} from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { db, resetDatabase } from "./database.ts";

const alice = { memberId: "alice", agent: "Claude", tokenId: null };
const bob = { memberId: "bob", agent: null, tokenId: null };

const content = (changes: Partial<HandoffContent> = {}): HandoffContent => ({
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "Parser handles range patterns.",
  inProgress: "",
  next: "Add codegen for range patterns.",
  blockers: "",
  gotchas: "",
  ...changes,
});

async function publish(actor: typeof alice | typeof bob, changes: Partial<HandoffContent> = {}) {
  const draft = await createDraft(db, actor, content(changes));
  const sameBranch = await listHandoffs(db, actor.memberId, { repo: draft.repo, branch: draft.branch });
  const current = sameBranch.find((h) => h.state === "current");
  const result = await publishDraft(db, actor.memberId, draft.id, current?.id ?? null, draft.revision);
  if (result.outcome !== "published") throw new Error(result.outcome);
  return result.handoff;
}

const stateOf = async (id: string) => (await getHandoff(db, "bob", id))?.state;

beforeEach(resetDatabase);

describe("drafts", () => {
  test("keep every field and record the member and the agent", async () => {
    const written = content({ pushed: false, inProgress: "Lowering", blockers: "None", gotchas: "Clean build first" });
    const draft = await createDraft(db, alice, written);

    expect(draft).toMatchObject({ ...written, author: "Alice", agent: "Claude", state: "draft", publishedAt: null });
  });

  test("are visible only to their author", async () => {
    const draft = await createDraft(db, alice, content());

    expect(await getHandoff(db, "alice", draft.id)).toEqual(draft);
    expect(await getHandoff(db, "bob", draft.id)).toBeNull();
    expect(await listHandoffs(db, "alice")).toEqual([draft]);
    expect(await listHandoffs(db, "bob")).toEqual([]);
    expect(await listHandoffs(db, "bob", { repo: draft.repo, branch: draft.branch })).toEqual([]);
  });

  test("can be edited by their author", async () => {
    const draft = await createDraft(db, alice, content());
    const edited = await updateDraft(db, alice, draft.id, content({ next: "Write the docs." }));

    expect(edited).toMatchObject({ id: draft.id, next: "Write the docs.", state: "draft" });
  });

  test("cannot be edited or published by anyone else", async () => {
    const draft = await createDraft(db, alice, content());

    expect(await updateDraft(db, bob, draft.id, content({ next: "Changed" }))).toBeNull();
    expect(await publishDraft(db, "bob", draft.id, null, draft.revision)).toEqual({ outcome: "not_found" });
    expect(await getHandoff(db, "alice", draft.id)).toEqual(draft);
  });

  test("can be discarded by their author only, and only before they are published", async () => {
    const draft = await createDraft(db, alice, content());
    expect(await discardDraft(db, "bob", draft.id)).toBe(false);
    expect(await discardDraft(db, "alice", draft.id)).toBe(true);
    expect(await getHandoff(db, "alice", draft.id)).toBeNull();

    const published = await publish(alice);
    expect(await discardDraft(db, "alice", published.id)).toBe(false);
    expect(await stateOf(published.id)).toBe("current");
  });

  test("are published only at the revision that was read", async () => {
    const read = await createDraft(db, alice, content());
    const edited = await updateDraft(db, alice, read.id, { next: "Something else." });
    expect(edited!.revision).toBe(read.revision + 1);

    const refused = await publishDraft(db, "alice", read.id, null, read.revision);
    expect(refused).toEqual({ outcome: "changed", draft: edited });
    expect((await getHandoff(db, "alice", read.id))?.state).toBe("draft");

    expect((await publishDraft(db, "alice", read.id, null, edited!.revision)).outcome).toBe("published");
  });

  test("do not replace the current handoff", async () => {
    const published = await publish(alice);
    await createDraft(db, alice, content());

    expect(await stateOf(published.id)).toBe("current");
  });

  test.each([
    ["a repo without an owner", { repo: "compiler" }],
    ["a blank branch", { branch: " " }],
    ["a short commit", { commit: "abc1234" }],
    ["a commit that is not a hash", { commit: "z".repeat(40) }],
    ["no next step", { next: " " }],
  ])("are refused with %s", async (_, changes) => {
    await expect(createDraft(db, alice, content(changes))).rejects.toThrow(InputError);
  });
});

describe("published handoffs", () => {
  test("are visible to every member", async () => {
    const published = await publish(alice);

    expect(published.state).toBe("current");
    expect(await getHandoff(db, "bob", published.id)).toEqual(published);
    expect(await listHandoffs(db, "bob")).toEqual([published]);
  });

  test("cannot be edited or published again, even by their author", async () => {
    const published = await publish(alice);

    expect(await updateDraft(db, alice, published.id, content({ next: "Changed" }))).toBeNull();
    expect(await publishDraft(db, "alice", published.id, published.id, published.revision)).toEqual({ outcome: "not_found" });
    expect(await getHandoff(db, "alice", published.id)).toEqual(published);
  });

  test("are protected by the database itself", async () => {
    const { id } = await publish(alice);

    await expect(db.prepare("UPDATE handoffs SET next = 'x' WHERE id = ?").bind(id).run()).rejects.toThrow(/cannot change/);
    await expect(db.prepare("DELETE FROM handoffs WHERE id = ?").bind(id).run()).rejects.toThrow(/cannot be deleted/);
  });

  test("are replaced by a newer one from any member, and stay as history", async () => {
    const first = await publish(alice);
    const second = await publish(bob);

    expect(await stateOf(first.id)).toBe("replaced");
    expect(await stateOf(second.id)).toBe("current");
    expect((await listHandoffs(db, "alice")).map((h) => h.id)).toEqual([second.id, first.id]);
  });

  test("are replaced only within the same repo and branch", async () => {
    const main = await publish(alice);
    await publish(alice, { branch: "feature" });
    await publish(alice, { repo: "example/website" });
    expect(await stateOf(main.id)).toBe("current");

    await publish(alice, { repo: "Example/Compiler" });
    expect(await stateOf(main.id)).toBe("replaced");
  });

  test("leave exactly one current when two are published at once", async () => {
    const drafts = await Promise.all([createDraft(db, alice, content()), createDraft(db, bob, content())]);
    const results = await Promise.all([
      publishDraft(db, "alice", drafts[0].id, null, drafts[0].revision),
      publishDraft(db, "bob", drafts[1].id, null, drafts[1].revision),
    ]);

    expect(results.map((r) => r.outcome).sort()).toEqual(["conflict", "published"]);
  });

  test("cannot be replaced by someone who has not seen them", async () => {
    const old = await publish(alice);
    const draft = await createDraft(db, alice, content());
    const newer = await publish(bob);

    expect(await publishDraft(db, "alice", draft.id, old.id, draft.revision)).toEqual({ outcome: "conflict", current: newer });
    expect(await publishDraft(db, "alice", draft.id, null, draft.revision)).toEqual({ outcome: "conflict", current: newer });
    expect(await stateOf(newer.id)).toBe("current");

    expect((await publishDraft(db, "alice", draft.id, newer.id, draft.revision)).outcome).toBe("published");
    expect(await stateOf(newer.id)).toBe("replaced");
  });
});

test("the list can be filtered by repo and branch", async () => {
  const wanted = await publish(alice, { branch: "feature" });
  await publish(alice);
  await publish(alice, { repo: "example/website", branch: "feature" });

  expect(await listHandoffs(db, "bob", { repo: "example/compiler", branch: "feature" })).toEqual([wanted]);
});
