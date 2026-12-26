import { Hono } from "hono";
import { type LoggedInEnv, requireLogin } from "./auth.ts";
import { InputError } from "./handoff-input.ts";
import { discardDraft, publishDraft } from "./handoffs.ts";
import { draftNotFound, handleError, limitBody, readJson, readReplaces, readRoutes, respondToPublish } from "./http.ts";

export const webApi = new Hono<LoggedInEnv>();

// Browsers attach the login to requests that other websites start, so a login alone does not show who asked.
webApi.use(async (c, next) => {
  const changesData = c.req.method !== "GET" && c.req.method !== "HEAD";
  if (changesData && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "This request did not come from turf-shed" }, 403);
  }
  await next();
});
webApi.use(requireLogin);
webApi.use(limitBody);
webApi.onError(handleError);

webApi.get("/me", (c) => c.json({ name: c.var.memberName }));

webApi.route("/", readRoutes);

webApi.post("/handoffs/:id/publish", async (c) => {
  const body = await readJson(c.req.raw);
  const replaces = readReplaces(body);
  const { revision } = body as { revision?: unknown };
  if (typeof revision !== "number") throw new InputError(["revision must be the revision of the draft you read"]);

  const result = await publishDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"), replaces, revision);
  return respondToPublish(c, result);
});

webApi.delete("/handoffs/:id", async (c) => {
  const discarded = await discardDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"));
  return discarded ? c.body(null, 204) : draftNotFound(c);
});
