import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type AuthenticatedEnv, MAX_BODY_BYTES } from "./auth.ts";
import { InputError, parseState } from "./handoff-input.ts";
import { getHandoff, listHandoffs, type PublishResult } from "./handoffs.ts";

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

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new InputError(["the body must be valid JSON"]);
    throw error;
  }
}

export function readReplaces(body: unknown): string | null {
  const replaces = (body as { replaces?: unknown } | null)?.replaces;
  if (typeof replaces === "string" || replaces === null) return replaces;
  throw new InputError(["replaces must be the id of the current handoff, or null if there is none"]);
}

export function respondToPublish(c: Context, result: PublishResult) {
  switch (result.outcome) {
    case "published":
      return c.json({ handoff: result.handoff });
    case "conflict":
      return c.json({ error: "That is not the current handoff for this branch", current: result.current }, 409);
    case "changed":
      return c.json({ error: "The draft has changed since you read it", draft: result.draft }, 409);
    case "not_found":
      return draftNotFound(c);
  }
}

export function draftNotFound(c: Context) {
  return c.json({ error: "You have no draft with this id" }, 404);
}

export function handleError(error: Error, c: Context) {
  if (error instanceof InputError) return c.json({ error: "Invalid input", problems: error.problems }, 400);
  console.error(error);
  return c.json({ error: "Something went wrong" }, 500);
}
