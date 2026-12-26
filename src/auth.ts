import { createMiddleware } from "hono/factory";
import type { Actor } from "./handoffs.ts";
import { authenticate } from "./tokens.ts";

export type AuthenticatedEnv = { Bindings: Env; Variables: { actor: Actor } };

export const MAX_BODY_BYTES = 256 * 1024;

export const requireToken = createMiddleware<AuthenticatedEnv>(async (c, next) => {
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
