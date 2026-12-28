import { beforeEach, describe, expect, test } from "vitest";
import { getDecision, proposeDecision, recordDecision } from "../src/decisions.ts";
import { type Actor, createDraft, getHandoff, publishDraft, updateDraft } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { addKnownIssue, closeKnownIssue, getKnownIssue, reopenKnownIssue } from "../src/known-issues.ts";
import { findLeaks, removeLeaks } from "../src/leaks.ts";
import { deleteMessage, getMessage, listChanges, listMessages, postMessage } from "../src/messages.ts";
import { MESSAGE_PAGE } from "../src/message.ts";
import { authenticate } from "../src/tokens.ts";
import { addToken, bucket, db, resetDatabase } from "./database.ts";

const KEY = "hunter2-9f2c-71ab";
const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
const bob: Actor = { memberId: "bob", agent: null, tokenId: null };
const work = { repo: "acme/compiler", branch: "develop", commit: "a".repeat(40), pushed: true, done: "", inProgress: "", next: "Ship it", blockers: "", gotchas: "" };
const issue = { repo: "acme/compiler", problem: "Uploads fail" };

async function publish(fields: object, replaces: string | null = null) {
  const { id, revision } = await createDraft(db, alice, { ...work, ...fields });
  const result = await publishDraft(db, "alice", id, replaces, revision);
  if (result.outcome !== "published") throw new Error(result.outcome);
  return result.handoff;
}

async function decide(fields: object) {
  const result = await recordDecision(db, "alice", "decisions", { outcome: "We ship nightly", reason: "It is quick", ...fields });
  if (result.outcome !== "saved") throw new Error(result.outcome);
  return result.decision;
}

async function addIssue(fields: object) {
  const result = await addKnownIssue(db, alice, "known-issues", { ...issue, ...fields });
  if (result.outcome !== "saved") throw new Error(result.outcome);
  return result.knownIssue;
}

async function post(body: string, actor = alice, channel = "general") {
  const result = await postMessage(db, actor, channel, { body });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const cursorOf = async (channel: string) => (await listMessages(db, channel))!.cursor;
const changedSince = async (channel: string, cursor: number) => (await listChanges(db, channel, cursor))!.messages.map(({ id }) => id);

/** Every text the database holds, in every table, so that a column nobody thought of cannot keep the key. */
async function everything(): Promise<string> {
  const { results: tables } = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")
    .all<{ name: string }>();
  return JSON.stringify(await Promise.all(tables.map(async ({ name }) => (await db.prepare(`SELECT * FROM "${name}"`).all()).results)));
}

beforeEach(resetDatabase);

describe("finding a key", () => {
  test("says where it is and how often, and changes nothing", async () => {
    const handoff = await publish({ gotchas: `Use ${KEY}`, done: `Tested with ${KEY}, then ${KEY} again` });
    const decision = await decide({ reason: `Because of ${KEY}` });
    const knownIssue = await addIssue({ workaround: `Set ${KEY}` });
    const message = await post(`Try ${KEY}`);
    const before = await everything();

    expect(await findLeaks(db, "bob", { key: KEY })).toEqual([
      { kind: "handoff", id: handoff.id, number: 1, repo: work.repo, branch: work.branch, fields: ["gotchas", "done"], count: 3 },
      { kind: "decision", id: decision.id, title: "We ship nightly", fields: ["reason"], count: 1 },
      { kind: "known-issue", id: knownIssue.id, title: "Uploads fail", fields: ["workaround"], count: 1 },
      { kind: "message", id: message.id, channel: "general", threadId: null, author: "Alice", agent: null, count: 1 },
    ]);
    expect(await everything()).toBe(before);
  });

  test("never repeats the key, even when a title holds it", async () => {
    await decide({ outcome: `We use ${KEY}` });
    await addIssue({ problem: `${KEY} stopped working` });
    const places = await findLeaks(db, "alice", { key: KEY });
    expect(places).toMatchObject([{ title: "We use [removed]" }, { title: "[removed] stopped working" }]);
    expect(JSON.stringify(places)).not.toContain(KEY);
  });

  test("shows your own draft, and does not tell you about someone else's", async () => {
    await createDraft(db, alice, { ...work, next: `Use ${KEY}` });
    expect(await findLeaks(db, "alice", { key: KEY })).toMatchObject([{ kind: "handoff", number: null }]);
    expect(await findLeaks(db, "bob", { key: KEY })).toEqual([]);
  });

  test("matches capitals and signs exactly, and ignores spaces around what was pasted", async () => {
    await post("The rate is 100%_off today");
    expect(await findLeaks(db, "alice", { key: " 100%_off\n" })).toHaveLength(1);
    expect(await findLeaks(db, "alice", { key: "100%_OFF" })).toEqual([]);
    expect(await findLeaks(db, "alice", { key: "100__off" })).toEqual([]);
  });

  test.each([undefined, 12345678, "", "short", "   short   ", "[removed]", "removed]"])("refuses %j as a key", async (key) => {
    await expect(findLeaks(db, "alice", { key })).rejects.toThrow(InputError);
    await expect(removeLeaks(db, "alice", { key })).rejects.toThrow(InputError);
  });
});

describe("removing a key", () => {
  test("takes it out of every field, open or settled, and says who did it", async () => {
    const at = new Date("2026-12-27T12:00:00.000Z");
    const mark = { redactedAt: at.toISOString(), redactedBy: "Bob" };
    const handoff = await publish({ done: KEY, inProgress: KEY, next: `Use ${KEY}`, blockers: KEY, gotchas: `${KEY}${KEY}` });
    const decided = await decide({ outcome: `We use ${KEY}`, reason: KEY });
    const proposal = await proposeDecision(db, alice, "decisions", { outcome: `Maybe ${KEY}`, reason: KEY });
    const closed = await addIssue({ problem: `${KEY} fails`, symptoms: KEY, workaround: KEY });
    await closeKnownIssue(db, "alice", closed.id, { ending: `Replaced ${KEY}` });
    const open = await addIssue({ symptoms: KEY });

    const places = await removeLeaks(db, "bob", { key: KEY }, at);
    expect(places.filter(({ kind }) => kind !== "message")).toHaveLength(5);
    expect(await everything()).not.toContain(KEY);

    const text = "[removed]";
    expect(await getHandoff(db, "bob", handoff.id)).toEqual({
      ...handoff, ...mark, done: text, inProgress: text, next: `Use ${text}`, blockers: text, gotchas: text + text, revision: 2,
    });
    expect(await getDecision(db, decided.id)).toEqual({ ...decided, ...mark, outcome: `We use ${text}`, reason: text, revision: 2 });
    if (proposal.outcome !== "saved") throw new Error(proposal.outcome);
    expect(await getDecision(db, proposal.decision.id)).toMatchObject({ ...mark, state: "proposed", outcome: `Maybe ${text}` });
    expect(await getKnownIssue(db, closed.id)).toMatchObject({ ...mark, state: "closed", problem: `${text} fails`, ending: `Replaced ${text}` });
    expect(await getKnownIssue(db, open.id)).toMatchObject({ ...mark, state: "open", symptoms: text });
  });

  test("cleans messages whoever wrote them, and the one that closed a known issue", async () => {
    const agent = (await authenticate(db, await addToken("alice")))!;
    const mine = await post(`I used ${KEY}`);
    const agents = await post(`@Bob it is ${KEY}`, agent);
    const { id, threadId } = await addIssue({});
    await closeKnownIssue(db, "alice", id, { ending: `Replaced ${KEY}` });

    await removeLeaks(db, "bob", { key: KEY });
    expect(await getMessage(db, mine.id)).toMatchObject({ body: "I used [removed]", redactedBy: "Bob", editedAt: null });
    expect(await getMessage(db, agents.id)).toMatchObject({ body: "@Bob it is [removed]", agent: "Claude", mentions: ["Bob"] });
    const { results } = await db.prepare("SELECT body FROM messages WHERE thread_id = ?").bind(threadId).all();
    expect(results).toEqual([{ body: "Closed this known issue: Replaced [removed]" }]);
    expect(await everything()).not.toContain(KEY);
  });

  test("cleans someone else's draft without telling, and a review of the old text cannot publish it", async () => {
    const draft = await createDraft(db, alice, { ...work, next: `Use ${KEY}` });
    await post(`It is ${KEY}`, bob);
    expect(await removeLeaks(db, "bob", { key: KEY })).toMatchObject([{ kind: "message" }]);
    expect(await publishDraft(db, "alice", draft.id, null, draft.revision)).toMatchObject({
      outcome: "changed",
      draft: { next: "Use [removed]", redactedBy: "Bob" },
    });
  });

  test("leaves everything else alone", async () => {
    const [handoff, message] = [await publish({}), await post("Nothing to see")];
    const cursor = await cursorOf("general");
    await post(`It is ${KEY}`, alice, "decisions");
    await removeLeaks(db, "bob", { key: KEY });
    expect(await getHandoff(db, "alice", handoff.id)).toEqual(handoff);
    expect(await getMessage(db, message.id)).toEqual(message);
    expect(await changedSince("general", cursor)).toEqual([]);
  });

  test("can be done again for another key, and for one that is gone", async () => {
    const { id } = await publish({ gotchas: `${KEY} and other-key-123` });
    await removeLeaks(db, "bob", { key: KEY }, new Date("2026-12-27T12:00:00.000Z"));
    expect(await removeLeaks(db, "alice", { key: KEY })).toEqual([]);
    expect(await getHandoff(db, "alice", id)).toMatchObject({ redactedBy: "Bob" });
    await removeLeaks(db, "alice", { key: "other-key-123" });
    expect(await getHandoff(db, "alice", id)).toMatchObject({ gotchas: "[removed] and [removed]", redactedBy: "Alice" });
  });
});

describe("open pages", () => {
  test("read again each message that showed the key, also in a card", async () => {
    const [handoff, decision, knownIssue] = [await publish({ next: KEY }), await decide({ outcome: KEY }), await addIssue({ problem: KEY })];
    const cards = [await post("See @handoff:1"), await post(`See @decision:${decision.id}`), await post(`See @issue:${knownIssue.id}`)];
    const cursors = { general: await cursorOf("general"), decisions: await cursorOf("decisions"), issues: await cursorOf("known-issues") };
    expect(handoff.number).toBe(1);

    await removeLeaks(db, "bob", { key: KEY });
    expect(await changedSince("general", cursors.general)).toEqual(cards.map(({ id }) => id));
    expect(await changedSince("decisions", cursors.decisions)).toEqual([decision.threadId]);
    expect(await changedSince("known-issues", cursors.issues)).toEqual([knownIssue.threadId]);
    expect(await getMessage(db, cards[1]!.id)).toMatchObject({ mentionedDecision: { outcome: "[removed]" }, redactedAt: null });
  });

  test("miss none when there are more than fit in one answer", async () => {
    const count = MESSAGE_PAGE + 5;
    await db.batch(
      Array.from({ length: count }, (_, index) =>
        db
          .prepare(`INSERT INTO messages (channel_id, author_id, body, created_at, change_order)
            SELECT id, 'alice', ?1, '2026-01-01', ?2 FROM channels WHERE name = 'general'`)
          .bind(`${KEY} ${index}`, index + 1),
      ),
    );
    let cursor = await cursorOf("general");
    await removeLeaks(db, "bob", { key: KEY });
    const seen: string[] = [];
    for (let page = await listChanges(db, "general", cursor); page!.messages.length > 0; page = await listChanges(db, "general", cursor)) {
      seen.push(...page!.messages.map(({ body }) => body));
      cursor = page!.cursor;
    }
    expect(seen).toEqual(Array.from({ length: count }, (_, index) => `[removed] ${index}`));
  });

  test("are not disturbed by a deleted message", async () => {
    const { threadId } = await decide({ outcome: KEY });
    await deleteMessage(db, bucket, "alice", threadId);
    await removeLeaks(db, "bob", { key: KEY });
    expect(await everything()).not.toContain(KEY);
  });
});

describe("the database", () => {
  const now = "'2026-12-27T12:00:00.000Z'";
  const marked = `redacted_at = ${now}, redacted_by = 'bob'`;

  test.each([
    ["a new wording without the mark", `next = '[removed]'`],
    ["a new wording that does not show it", `next = 'Something else', ${marked}`],
    ["a change of anything else", `next = '[removed]', pushed = 0, ${marked}`],
    ["a new branch", `branch = 'main', ${marked}`],
  ])("refuses %s in a published handoff", async (_, change) => {
    await publish({ next: KEY });
    await expect(db.prepare(`UPDATE handoffs SET ${change}`).run()).rejects.toThrow("published handoffs cannot change");
  });

  test.each([
    ["outcome = '[removed]'"],
    [`outcome = 'Something else', ${marked}`],
    [`owner_id = 'bob', ${marked}`],
    [`state = 'dropped', ${marked}`],
  ])("refuses %s in a settled decision", async (change) => {
    await decide({});
    await expect(db.prepare(`UPDATE decisions SET ${change}`).run()).rejects.toThrow("settled decisions cannot change");
  });

  test.each([["ending = '[removed]'"], [`ending = 'Something else', ${marked}`], [`github = 'a/b#1', ${marked}`]])(
    "refuses %s in a closed known issue",
    async (change) => {
      const { id } = await addIssue({});
      await closeKnownIssue(db, "alice", id, { ending: "Fixed" });
      await expect(db.prepare(`UPDATE known_issues SET ${change}`).run()).rejects.toThrow("can only be reopened");
    },
  );

  test("refuses new words for an agent's message", async () => {
    await post("Hello", (await authenticate(db, await addToken("alice")))!);
    for (const change of ["body = '[removed]'", `body = 'Something else', ${marked}`]) {
      const update = db.prepare(`UPDATE messages SET ${change}, change_order = change_order + 1`);
      await expect(update.run()).rejects.toThrow("this message cannot be edited");
    }
  });
});

test("a cleaned known issue can still be reopened, and a cleaned draft still changed", async () => {
  const { id } = await addIssue({ symptoms: KEY });
  await closeKnownIssue(db, "alice", id, { ending: "Fixed" });
  const draft = await createDraft(db, alice, { ...work, next: KEY });
  await removeLeaks(db, "alice", { key: KEY });
  expect((await reopenKnownIssue(db, "alice", id)).outcome).toBe("saved");
  expect(await updateDraft(db, alice, draft.id, { next: "Go on" })).toMatchObject({ next: "Go on", redactedBy: "Alice" });
});
