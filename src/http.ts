import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type AuthenticatedEnv, MAX_BODY_BYTES } from "./auth.ts";
import type { Handoff } from "./handoff.ts";
import { parseState } from "./handoff-input.ts";
import { getHandoff, listHandoffs } from "./handoffs.ts";
import { InputError } from "./input.ts";
import { listChannels, NO_SUCH_MESSAGES, POST_ERRORS, postMessage, readMessages } from "./messages.ts";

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

channelRoutes.post("/channels/:name/messages", async (c) => {
  const result = await postMessage(c.env.DB, c.var.actor, c.req.param("name"), await readJson(c.req.raw));
  if (result.outcome === "posted") return c.json({ message: result.message }, 201);
  return c.json({ error: POST_ERRORS[result.outcome] }, result.outcome === "too_many" ? 429 : 404);
});

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new InputError(["the body must be valid JSON"]);
    throw error;
  }
}

/** Only a signed-in person can publish, so whoever saves a draft needs to know where to send its author. */
export function withReviewUrl(handoff: Handoff, requestUrl: string) {
  return { handoff, reviewUrl: new URL(`/handoffs/${handoff.id}`, requestUrl).href };
}

export function draftNotFound(c: Context) {
  return c.json({ error: "You have no draft with this id" }, 404);
}

export function handleError(error: Error, c: Context) {
  if (error instanceof InputError) return c.json({ error: "Invalid input", problems: error.problems }, 400);
  console.error(error);
  return c.json({ error: "Something went wrong" }, 500);
}
