import { beforeEach, expect, test } from "vitest";
import { proposeDecision, settleProposal } from "../src/decisions.ts";
import type { Actor } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { addKnownIssue, closeKnownIssue } from "../src/known-issues.ts";
import { findReferences } from "../src/mentions.ts";
import { deleteMessage, editMessage, getMessage, listChanges, listMessages, postMessage } from "../src/messages.ts";
import { db, resetDatabase } from "./database.ts";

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

const problemsOf = (attempt: Promise<unknown>) =>
  attempt.then(
    () => [],
    (error) => (error instanceof InputError ? error.problems : Promise.reject(error)),
  );

test("references are found in a sentence, but not in code, links, emails or longer words", () => {
  const found = (text: string) => findReferences(text).map(({ start, end, kind, id }) => [text.slice(start, end), kind, id]);
  expect(found("See @decision:12, or (@Issue:7).")).toEqual([["@decision:12", "decision", 12], ["@Issue:7", "issue", 7]]);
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
  const onlyOne = ["a message can mention only one decision or known issue; take the others out"];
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
  expect(await deleteMessage(db, "alice", id)).toBe(true);
  expect(await getMessage(db, id)).toMatchObject({ body: "", mentionedDecision: null, mentionedKnownIssue: null });
});

test("the database itself refuses a message that points to both", async () => {
  const { id } = await post("Hi");
  const pointAt = (columns: string) =>
    db.prepare(`UPDATE messages SET ${columns}, change_order = change_order + 1 WHERE id = ?1`).bind(id).run();
  await pointAt("mentioned_decision_id = 1");
  await expect(pointAt("mentioned_known_issue_id = 1")).rejects.toThrow(/CHECK constraint failed/);
});
