import { Hono } from "hono";
import { type AuthenticatedEnv, requireToken } from "./auth.ts";
import { createDraft, updateDraft } from "./handoffs.ts";
import {
  channelRoutes,
  decisionRoutes,
  draftNotFound,
  handleError,
  knownIssueRoutes,
  limitBody,
  readJson,
  readRoutes,
  updateRoutes,
  withReviewUrl,
} from "./http.ts";

export const api = new Hono<AuthenticatedEnv>();

api.use(requireToken);
api.use(limitBody);
api.onError(handleError);

api.route("/", readRoutes);
api.route("/", channelRoutes);
api.route("/", decisionRoutes);
api.route("/", knownIssueRoutes);
api.route("/", updateRoutes);

api.post("/handoffs", async (c) => {
  const handoff = await createDraft(c.env.DB, c.var.actor, await readJson(c.req.raw));
  return c.json(withReviewUrl(handoff, c.req.url), 201);
});

api.patch("/handoffs/:id", async (c) => {
  const handoff = await updateDraft(c.env.DB, c.var.actor, c.req.param("id"), await readJson(c.req.raw));
  return handoff ? c.json(withReviewUrl(handoff, c.req.url)) : draftNotFound(c);
});
