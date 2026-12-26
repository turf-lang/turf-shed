import { Hono } from "hono";
import { type AuthenticatedEnv, requireToken } from "./auth.ts";
import { createDraft, updateDraft } from "./handoffs.ts";
import { draftNotFound, handleError, limitBody, readJson, readRoutes, withReviewUrl } from "./http.ts";
import { listChannels, NO_SUCH_MESSAGES, POST_ERRORS, postMessage, readMessages } from "./messages.ts";

export const api = new Hono<AuthenticatedEnv>();

api.use(requireToken);
api.use(limitBody);
api.onError(handleError);

api.route("/", readRoutes);

api.post("/handoffs", async (c) => {
  const handoff = await createDraft(c.env.DB, c.var.actor, await readJson(c.req.raw));
  return c.json(withReviewUrl(handoff, c.req.url), 201);
});

api.patch("/handoffs/:id", async (c) => {
  const handoff = await updateDraft(c.env.DB, c.var.actor, c.req.param("id"), await readJson(c.req.raw));
  return handoff ? c.json(withReviewUrl(handoff, c.req.url)) : draftNotFound(c);
});

api.get("/channels", async (c) => c.json({ channels: await listChannels(c.env.DB, c.var.actor.memberId) }));

api.get("/channels/:name/messages", async (c) => {
  const result = await readMessages(c.env.DB, c.req.param("name"), c.req.query());
  return result ? c.json(result) : c.json({ error: NO_SUCH_MESSAGES }, 404);
});

api.post("/channels/:name/messages", async (c) => {
  const result = await postMessage(c.env.DB, c.var.actor, c.req.param("name"), await readJson(c.req.raw));
  if (result.outcome === "posted") return c.json({ message: result.message }, 201);
  return c.json({ error: POST_ERRORS[result.outcome] }, result.outcome === "too_many" ? 429 : 404);
});
