import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { InputError } from "./handoff-input.ts";
import { type Actor, createDraft, getHandoff, listHandoffs, publishDraft, updateDraft } from "./handoffs.ts";
import { authenticate } from "./tokens.ts";

const MAX_BODY_BYTES = 256 * 1024;

export const api = new Hono<{ Bindings: Env; Variables: { actor: Actor } }>();

api.use(async (c, next) => {
  const token = c.req.header("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const actor = token ? await authenticate(c.env.DB, token) : null;
  if (!actor) {
    return c.json({ error: "Send a valid token as: Authorization: Bearer <token>" }, 401, {
      "WWW-Authenticate": "Bearer",
    });
  }
  c.set("actor", actor);
  await next();
});

api.use(bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "The request is too large" }, 413) }));

api.get("/handoffs", async (c) => {
  const { repo, branch } = c.req.query();
  return c.json({ handoffs: await listHandoffs(c.env.DB, c.var.actor.memberId, { repo, branch }) });
});

api.get("/handoffs/:id", async (c) => {
  const handoff = await getHandoff(c.env.DB, c.var.actor.memberId, c.req.param("id"));
  return handoff ? c.json({ handoff }) : c.json({ error: "Handoff not found" }, 404);
});

api.post("/handoffs", async (c) => {
  const handoff = await createDraft(c.env.DB, c.var.actor, await readJson(c.req.raw));
  return c.json({ handoff }, 201);
});

api.patch("/handoffs/:id", async (c) => {
  const handoff = await updateDraft(c.env.DB, c.var.actor, c.req.param("id"), await readJson(c.req.raw));
  return handoff ? c.json({ handoff }) : c.json({ error: "You have no draft with this id" }, 404);
});

api.post("/handoffs/:id/publish", async (c) => {
  const body = await readJson(c.req.raw);
  const replaces = (body as { replaces?: unknown } | null)?.replaces;
  if (typeof replaces !== "string" && replaces !== null) {
    throw new InputError(["replaces must be the id of the current handoff, or null if there is none"]);
  }

  const result = await publishDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"), replaces);
  switch (result.outcome) {
    case "published":
      return c.json({ handoff: result.handoff });
    case "conflict":
      return c.json({ error: "That is not the current handoff for this branch", current: result.current }, 409);
    case "not_found":
      return c.json({ error: "You have no draft with this id" }, 404);
  }
});

api.onError((error, c) => {
  if (error instanceof InputError) return c.json({ error: "Invalid input", problems: error.problems }, 400);
  console.error(error);
  return c.json({ error: "Something went wrong" }, 500);
});

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new InputError(["the body must be valid JSON"]);
    throw error;
  }
}
