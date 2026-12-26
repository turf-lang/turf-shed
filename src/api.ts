import { Hono } from "hono";
import { type AuthenticatedEnv, requireToken } from "./auth.ts";
import { createDraft, publishDraft, updateDraft } from "./handoffs.ts";
import { draftNotFound, handleError, limitBody, readJson, readReplaces, readRoutes, respondToPublish } from "./http.ts";

export const api = new Hono<AuthenticatedEnv>();

api.use(requireToken);
api.use(limitBody);
api.onError(handleError);

api.route("/", readRoutes);

api.post("/handoffs", async (c) => {
  const handoff = await createDraft(c.env.DB, c.var.actor, await readJson(c.req.raw));
  return c.json({ handoff }, 201);
});

api.patch("/handoffs/:id", async (c) => {
  const handoff = await updateDraft(c.env.DB, c.var.actor, c.req.param("id"), await readJson(c.req.raw));
  return handoff ? c.json({ handoff }) : draftNotFound(c);
});

api.post("/handoffs/:id/publish", async (c) => {
  const replaces = readReplaces(await readJson(c.req.raw));
  return respondToPublish(c, await publishDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"), replaces));
});
