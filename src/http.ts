import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type AuthenticatedEnv, MAX_BODY_BYTES } from "./auth.ts";
import type { Decision } from "./decision.ts";
import type { Handoff } from "./handoff.ts";
import { parseState } from "./handoff-input.ts";
import { parseDecisionFilter } from "./decision-input.ts";
import { CHANGE_ERRORS, changeProposal, getDecision, listDecisions, type ProposeResult, proposeDecision } from "./decisions.ts";
import { getHandoff, listHandoffs } from "./handoffs.ts";
import { readImage } from "./images.ts";
import { InputError } from "./input.ts";
import type { KnownIssue } from "./known-issue.ts";
import { announces } from "./live.ts";
import { parseKnownIssueFilter } from "./known-issue-input.ts";
import {
  ADD_ERRORS,
  addKnownIssue,
  CHANGE_KNOWN_ISSUE_ERRORS,
  changeKnownIssue,
  getKnownIssue,
  listKnownIssues,
} from "./known-issues.ts";
import { getMessage, listAnswers, listChannels, NO_SUCH_MESSAGES, POST_ERRORS, postMessage, type PostResult, readMessages } from "./messages.ts";
import { LimitError } from "./tokens.ts";
import type { Update } from "./update.ts";
import { parseUpdateFilter } from "./update-input.ts";
import { getUpdate, listUpdates, postUpdate } from "./updates.ts";

export const NO_SUCH_UPDATE = "There is no update with this id";

/** For files that never change. A new one gets a new address. */
export const KEPT_BY_BROWSERS = "private, max-age=31536000, immutable";

export const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => c.json({ error: "The request is too large" }, 413),
});

export const readRoutes = new Hono<AuthenticatedEnv>();

readRoutes.get("/handoffs", async (c) => {
  const { repo, branch, state } = c.req.query();
  const filter = { repo, branch, state: parseState(state) };
  return c.json({ handoffs: await listHandoffs(c.env.DB, c.var.actor.memberId, filter) });
});

readRoutes.get("/handoffs/:id", async (c) => {
  const handoff = await getHandoff(c.env.DB, c.var.actor.memberId, c.req.param("id"));
  return handoff ? c.json({ handoff }) : c.json({ error: "Handoff not found" }, 404);
});

export const channelRoutes = new Hono<AuthenticatedEnv>();

channelRoutes.get("/channels", async (c) =>
  c.json({ channels: await listChannels(c.env.DB, c.var.actor.memberId) }),
);

channelRoutes.get("/channels/:name/messages", async (c) => {
  const result = await readMessages(c.env.DB, c.req.param("name"), c.req.query());
  return result ? c.json(result) : c.json({ error: NO_SUCH_MESSAGES }, 404);
});

channelRoutes.post("/channels/:name/messages", announces("messages"), async (c) => {
  return answerPost(c, await postMessage(c.env.DB, c.var.actor, c.req.param("name"), await readJson(c.req.raw)));
});

channelRoutes.get("/messages/:id/answers", async (c) => {
  const messages = await listAnswers(c.env.DB, Number(c.req.param("id")));
  return messages ? c.json({ messages }) : c.json({ error: "There is no such message" }, 404);
});

export function answerPost(c: Context, result: PostResult) {
  if (result.outcome === "posted") return c.json({ message: result.message }, 201);
  const status = { too_many: 429, no_room: 409 } as const;
  return c.json({ error: POST_ERRORS[result.outcome] }, result.outcome in status ? status[result.outcome as "no_room"] : 404);
}

// Browsers may keep these, or a channel would load them all again. An image never changes.
channelRoutes.get("/images/:id", async (c) => {
  const image = await readImage(c.env.IMAGES, c.req.param("id"));
  if (!image) return c.json({ error: "There is no such image" }, 404);
  return c.body(image.file.body, 200, { "Content-Type": image.type, "Cache-Control": KEPT_BY_BROWSERS });
});

export const decisionRoutes = new Hono<AuthenticatedEnv>();

decisionRoutes.get("/decisions", async (c) =>
  c.json({ decisions: await listDecisions(c.env.DB, ...parseDecisionFilter(c.req.query())) }),
);

decisionRoutes.get("/decisions/:id", async (c) => {
  const decision = await getDecision(c.env.DB, Number(c.req.param("id")));
  if (!decision) return c.json({ error: "There is no decision with this id" }, 404);
  return c.json({ decision, thread: await getMessage(c.env.DB, decision.threadId) });
});

decisionRoutes.post("/channels/:name/decisions", announces("decisions"), async (c) => {
  return answerProposal(c, await proposeDecision(c.env.DB, c.var.actor, c.req.param("name"), await readJson(c.req.raw)));
});

export function answerProposal(c: Context, result: ProposeResult) {
  if (result.outcome === "saved") return c.json(withDecisionUrl(result.decision, c.req.url), 201);
  return c.json({ error: POST_ERRORS[result.outcome] }, result.outcome === "too_many" ? 429 : 404);
}

decisionRoutes.patch("/decisions/:id", announces("decisions"), async (c) => {
  const result = await changeProposal(c.env.DB, c.var.actor, Number(c.req.param("id")), await readJson(c.req.raw));
  if (result.outcome === "saved") return c.json(withDecisionUrl(result.decision, c.req.url));
  const error = CHANGE_ERRORS[result.outcome];
  return result.outcome === "not_found" ? c.json({ error }, 404) : c.json({ error, decision: result.decision }, 409);
});

export const knownIssueRoutes = new Hono<AuthenticatedEnv>();

knownIssueRoutes.get("/known-issues", async (c) =>
  c.json({ knownIssues: await listKnownIssues(c.env.DB, parseKnownIssueFilter(c.req.query())) }),
);

knownIssueRoutes.get("/known-issues/:id", async (c) => {
  const knownIssue = await getKnownIssue(c.env.DB, Number(c.req.param("id")));
  if (!knownIssue) return c.json({ error: "There is no known issue with this id" }, 404);
  return c.json({ knownIssue, thread: await getMessage(c.env.DB, knownIssue.threadId) });
});

knownIssueRoutes.post("/channels/:name/known-issues", announces("known-issues"), async (c) => {
  const result = await addKnownIssue(c.env.DB, c.var.actor, c.req.param("name"), await readJson(c.req.raw));
  if (result.outcome === "saved") return c.json(withKnownIssueUrl(result.knownIssue, c.req.url), 201);
  const error = ADD_ERRORS[result.outcome];
  if (result.outcome === "duplicate") return c.json({ error, knownIssue: result.knownIssue }, 409);
  return c.json({ error }, result.outcome === "too_many" ? 429 : 404);
});

knownIssueRoutes.patch("/known-issues/:id", announces("known-issues"), async (c) => {
  const result = await changeKnownIssue(c.env.DB, c.var.actor, Number(c.req.param("id")), await readJson(c.req.raw));
  if (result.outcome === "saved") return c.json(withKnownIssueUrl(result.knownIssue, c.req.url));
  const error = CHANGE_KNOWN_ISSUE_ERRORS[result.outcome];
  return result.outcome === "not_found" ? c.json({ error }, 404) : c.json({ error, knownIssue: result.knownIssue }, 409);
});

export const updateRoutes = new Hono<AuthenticatedEnv>();

updateRoutes.get("/updates", async (c) =>
  c.json({ updates: await listUpdates(c.env.DB, parseUpdateFilter(c.req.query())) }),
);

updateRoutes.get("/updates/:id", async (c) => {
  const update = await getUpdate(c.env.DB, Number(c.req.param("id")));
  return update ? c.json({ update }) : c.json({ error: NO_SUCH_UPDATE }, 404);
});

updateRoutes.post("/updates", announces("updates"), async (c) =>
  c.json(withUpdateUrl(await postUpdate(c.env.DB, c.var.actor, await readJson(c.req.raw)), c.req.url), 201),
);

export async function readJson(request: Request): Promise<unknown> {
  return parseJson(await request.text());
}

export function parseJson(text: unknown): unknown {
  try {
    return JSON.parse(String(text));
  } catch (error) {
    if (error instanceof SyntaxError) throw new InputError(["the body must be valid JSON"]);
    throw error;
  }
}

/** Only a signed-in person can publish, so whoever saves a draft needs to know where to send its author. */
export function withReviewUrl(handoff: Handoff, requestUrl: string) {
  return { handoff, reviewUrl: new URL(`/handoffs/${handoff.id}`, requestUrl).href };
}

/** Only a signed-in person can settle a proposal, so whoever makes one needs to know where to send them. */
export function withDecisionUrl(decision: Decision, requestUrl: string) {
  return { decision, url: new URL(`/decisions/${decision.id}`, requestUrl).href };
}

/** Only a signed-in person can close or reopen one, so whoever saves it needs to know where to send them. */
export function withKnownIssueUrl(knownIssue: KnownIssue, requestUrl: string) {
  return { knownIssue, url: new URL(`/known-issues/${knownIssue.id}`, requestUrl).href };
}

/** Only a signed-in person can change or delete one, so whoever posts it needs to know where to send them. */
export function withUpdateUrl(update: Update, requestUrl: string) {
  return { update, url: new URL(`/updates/${update.id}`, requestUrl).href };
}

export function draftNotFound(c: Context) {
  return c.json({ error: "You have no draft with this id" }, 404);
}

export function handleError(error: Error, c: Context) {
  if (error instanceof InputError) return c.json({ error: "Invalid input", problems: error.problems }, 400);
  if (error instanceof LimitError) return c.json({ error: error.message }, 429);
  console.error(error);
  return c.json({ error: "Something went wrong" }, 500);
}
