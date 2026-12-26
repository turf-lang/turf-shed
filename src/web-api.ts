import { Hono } from "hono";
import { type LoggedInEnv, requireLogin } from "./auth.ts";
import { InputError } from "./handoff-input.ts";
import { discardDraft, publishDraft } from "./handoffs.ts";
import { draftNotFound, handleError, limitBody, readJson, readRoutes } from "./http.ts";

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
  const { replaces, revision } = parsePublish(await readJson(c.req.raw));
  const result = await publishDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"), replaces, revision);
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
});

webApi.delete("/handoffs/:id", async (c) => {
  const discarded = await discardDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"));
  return discarded ? c.body(null, 204) : draftNotFound(c);
});

function parsePublish(body: unknown): { replaces: string | null; revision: number } {
  const { replaces, revision } = (body ?? {}) as { replaces?: unknown; revision?: unknown };
  if (typeof replaces !== "string" && replaces !== null) {
    throw new InputError(["replaces must be the id of the current handoff, or null if there is none"]);
  }
  if (typeof revision !== "number") throw new InputError(["revision must be the revision of the draft you read"]);
  return { replaces, revision };
}
