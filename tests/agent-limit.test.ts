import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { changeProposal, proposeDecision } from "../src/decisions.ts";
import { type Actor, createDraft, listHandoffs, updateDraft } from "../src/handoffs.ts";
import { InputError } from "../src/input.ts";
import { addKnownIssue, changeKnownIssue } from "../src/known-issues.ts";
import { AGENT_CHANGE_LIMIT, authenticate, LimitError } from "../src/tokens.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const content = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

let token: string;
let agent: Actor;

const useUp = (changes = AGENT_CHANGE_LIMIT, since = new Date()) =>
  db.prepare("UPDATE tokens SET changes = ?, changes_since = ?").bind(changes, since.toISOString()).run();

beforeEach(async () => {
  await resetDatabase();
  token = await addToken("alice");
  agent = (await authenticate(db, token))!;
});

test("drafts saved at the same moment cannot pass the limit together", async () => {
  await useUp(AGENT_CHANGE_LIMIT - 2);
  const saved = await Promise.allSettled([1, 2, 3, 4].map(() => createDraft(db, agent, content)));
  expect(saved.filter(({ status }) => status === "fulfilled")).toHaveLength(2);
  expect(await listHandoffs(db, "alice")).toHaveLength(2);
});

test("every kind of change counts, and none is saved past the limit", async () => {
  const draft = await createDraft(db, agent, content);
  const proposed = await proposeDecision(db, agent, "general", { outcome: "Use tabs", reason: "Agreed" });
  const added = await addKnownIssue(db, agent, "general", { repo: "example/compiler", problem: "It stops" });
  if (proposed.outcome !== "saved" || added.outcome !== "saved") throw new Error("not saved");
  const { decision } = proposed;
  const { knownIssue } = added;
  const changes = [
    () => updateDraft(db, agent, draft.id, { next: "Changed" }),
    () => changeProposal(db, agent, decision.id, { revision: decision.revision, reason: "Changed" }),
    () => changeKnownIssue(db, agent, knownIssue.id, { revision: knownIssue.revision, workaround: "Changed" }),
  ];

  await useUp();
  for (const change of changes) await expect(change()).rejects.toThrow(LimitError);

  await useUp(AGENT_CHANGE_LIMIT - changes.length);
  for (const change of changes) await change();
  await expect(createDraft(db, agent, content)).rejects.toThrow(LimitError);
});

test("the limit ends after an hour", async () => {
  await useUp(AGENT_CHANGE_LIMIT, new Date(Date.now() - 61 * 60 * 1000));
  await createDraft(db, agent, content);
  expect(await db.prepare("SELECT changes FROM tokens").first("changes")).toBe(1);
});

test("a refused input does not count, and a person and another token have their own room", async () => {
  await expect(createDraft(db, agent, {})).rejects.toThrow(InputError);
  expect(await db.prepare("SELECT changes FROM tokens").first("changes")).toBe(0);

  await useUp();
  const other = (await authenticate(db, await addToken("alice")))!;
  await createDraft(db, other, content);
  await createDraft(db, { memberId: "alice", agent: null, tokenId: null }, content);
});

test("the API says when an agent has to wait", async () => {
  await useUp();
  const response = await app.request(
    "/v1/handoffs",
    { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(content) },
    env,
  );
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ error: expect.stringContaining(`${AGENT_CHANGE_LIMIT} drafts, updates and changes an hour`) });
});
