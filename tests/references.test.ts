import { beforeEach, expect, test } from "vitest";
import { proposeDecision, settleProposal } from "../src/decisions.ts";
import { type Actor, createDraft, getHandoff, listHandoffs, publishDraft } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { addKnownIssue, closeKnownIssue } from "../src/known-issues.ts";
import { findReferences } from "../src/mentions.ts";
import { deleteMessage, editMessage, getMessage, listChanges, listMessages, postMessage } from "../src/messages.ts";
import { bucket, db, resetDatabase } from "./database.ts";

const alice: Actor = { memberId: "alice", agent: null, tokenId: null };
let decision: number;
let issue: number;

beforeEach(async () => {
  await resetDatabase();
  const proposal = { outcome: "Error codes are never reused", reason: "People search for them.", owner: "Alice" };
  const proposed = await proposeDecision(db, alice, "general", proposal);
  const added = await addKnownIssue(db, alice, "general", { repo: "acme/compiler", problem: "Release builds stop" });
  if (proposed.outcome !== "saved" || added.outcome !== "saved") throw new Error("not saved");
  decision = proposed.decision.id;
  issue = added.knownIssue.id;
});

async function post(body: string) {
  const result = await postMessage(db, alice, "general", { body });
  if (result.outcome !== "posted") throw new Error(result.outcome);
  return result.message;
}

const work = { repo: "acme/compiler", branch: "main", commit: "a".repeat(40), pushed: true, done: "", inProgress: "", blockers: "", gotchas: "" };
const draft = (next: string) => createDraft(db, alice, { ...work, next });

async function publish(next: string, replaces: string | null = null) {
  const { id, revision } = await draft(next);
  const result = await publishDraft(db, "alice", id, replaces, revision);
  if (result.outcome !== "published") throw new Error(result.outcome);
  return result.handoff;
}

const problemsOf = (attempt: Promise<unknown>) =>
  attempt.then(
    () => [],
    (error) => (error instanceof InputError ? error.problems : Promise.reject(error)),
  );

test("references are found in a sentence, but not in code, links, emails or longer words", () => {
  const found = (text: string) => findReferences(text).map(({ start, end, kind, id }) => [text.slice(start, end), kind, id]);
  expect(found("See @decision:12, or (@Issue:7).")).toEqual([["@decision:12", "decision", 12], ["@Issue:7", "issue", 7]]);
  expect(found("**@handoff:3**")).toEqual([["@handoff:3", "handoff", 3]]);
  for (const text of ["`@issue:7`", "```\n@issue:7\n```", "a@issue:7", "https://x.test/@issue:7", "@issue:7th", "@issue:", "@issue: 7", "@issues:7", `@issue:${"9".repeat(400)}`]) {
    expect(found(text), text).toEqual([]);
  }
});

test("a message shows the decision or the known issue it points to, as it is now", async () => {
  const first = await post(`As in @decision:${decision}`);
  const second = await post(`That is @issue:${issue}, see @ISSUE:${issue}`);
  expect(first).toMatchObject({
    decisionId: null,
    decisions: [],
    mentionedDecision: { id: decision, outcome: "Error codes are never reused", state: "proposed" },
    mentionedKnownIssue: null,
  });
  expect(second).toMatchObject({
    knownIssueId: null,
    knownIssues: [],
    mentionedDecision: null,
    mentionedKnownIssue: { id: issue, problem: "Release builds stop", state: "open", hasWorkaround: false },
  });

  await settleProposal(db, "alice", decision, "decided", 1);
  await closeKnownIssue(db, "alice", issue, { ending: "Fixed" });
  const { messages } = (await listMessages(db, "general"))!;
  expect(messages.find(({ id }) => id === first.id)?.mentionedDecision?.state).toBe("decided");
  expect(messages.find(({ id }) => id === second.id)?.mentionedKnownIssue?.state).toBe("closed");
});

test("a second reference, or one that leads nowhere, is refused and nothing is posted", async () => {
  const { cursor } = (await listMessages(db, "general"))!;
  const onlyOne = ["a message can mention only one decision, known issue or handoff; take the others out"];
  expect(await problemsOf(post(`@decision:${decision} and @issue:${issue}`))).toEqual(onlyOne);
  expect(await problemsOf(post(`@issue:${issue} and @issue:999`))).toEqual(onlyOne);
  expect(await problemsOf(post("@issue:999"))).toEqual(["there is no known issue 999"]);
  expect(await problemsOf(post("@decision:0"))).toEqual(["there is no decision 0"]);
  expect((await listChanges(db, "general", cursor))!.messages).toEqual([]);
  expect((await post(`@issue:${issue}, not \`@decision:${decision}\``)).mentionedKnownIssue?.id).toBe(issue);
});

test("an edit changes the reference, and deleting the message removes it", async () => {
  const { id } = await post(`See @decision:${decision}`);
  const edit = (body: string) => editMessage(db, "alice", id, { body });
  expect(await edit(`See @issue:${issue}`)).toMatchObject({ mentionedDecision: null, mentionedKnownIssue: { id: issue } });
  expect(await problemsOf(edit(`@decision:${decision} @issue:${issue}`))).toHaveLength(1);
  expect(await getMessage(db, id)).toMatchObject({ body: `See @issue:${issue}`, mentionedKnownIssue: { id: issue } });
  expect(await edit("Never mind")).toMatchObject({ mentionedDecision: null, mentionedKnownIssue: null });

  await edit(`See @decision:${decision}`);
  expect(await deleteMessage(db, bucket, "alice", id)).toBe(true);
  expect(await getMessage(db, id)).toMatchObject({ body: "", mentionedDecision: null, mentionedKnownIssue: null });
});

test("the database itself refuses a message that points to two things", async () => {
  const { id } = await post("Hi");
  const pointAt = (columns: string) =>
    db.prepare(`UPDATE messages SET ${columns}, change_order = change_order + 1 WHERE id = ?1`).bind(id).run();
  await pointAt("mentioned_decision_id = 1");
  await expect(pointAt("mentioned_known_issue_id = 1")).rejects.toThrow(/CHECK constraint failed/);
  await expect(pointAt("mentioned_handoff = 1")).rejects.toThrow(/CHECK constraint failed/);
  await pointAt("mentioned_decision_id = NULL, mentioned_handoff = 1");
  await expect(pointAt("mentioned_known_issue_id = 1")).rejects.toThrow(/CHECK constraint failed/);
});

test("a published handoff has a number, and a draft has none", async () => {
  const waiting = await draft("Secret plan");
  expect(waiting.number).toBeNull();
  const first = await publish("Add codegen");
  const second = await publish("Test codegen", first.id);
  expect([first.number, second.number]).toEqual([1, 2]);
  expect((await listHandoffs(db, "bob")).map(({ number }) => number)).toEqual([2, 1]);
  expect(await getHandoff(db, "bob", "1")).toMatchObject({ id: first.id, state: "replaced" });
  for (const id of ["3", "0", "null", ""]) expect(await getHandoff(db, "alice", id), id).toBeNull();
});

test("a message shows the published handoff it points to, as it is now", async () => {
  await draft("Secret plan");
  expect(await problemsOf(post("@handoff:1"))).toEqual(["there is no handoff 1"]);

  const first = await publish("Add codegen");
  const { id, mentionedHandoff } = await post("Continue @handoff:1");
  const { repo, branch } = work;
  expect(mentionedHandoff).toEqual({ id: first.id, number: 1, repo, branch, next: "Add codegen", state: "current" });
  await publish("Test codegen", first.id);
  expect(await getMessage(db, id)).toMatchObject({ handoff: null, mentionedHandoff: { number: 1, state: "replaced" } });

  expect(await problemsOf(post(`@handoff:1 and @decision:${decision}`))).toHaveLength(1);
  expect(await problemsOf(post("@handoff:1 and @handoff:2"))).toHaveLength(1);
  expect(await editMessage(db, "alice", id, { body: `@issue:${issue}` })).toMatchObject({ mentionedHandoff: null });
  expect(await editMessage(db, "alice", id, { body: "@handoff:2" })).toMatchObject({
    mentionedKnownIssue: null,
    mentionedHandoff: { number: 2 },
  });
  await deleteMessage(db, bucket, "alice", id);
  expect(await getMessage(db, id)).toMatchObject({ body: "", mentionedHandoff: null });
});
