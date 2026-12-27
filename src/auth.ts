import { createMiddleware } from "hono/factory";
import type { Actor, AgentActor } from "./handoffs.ts";
import { readLoginEmail } from "./login.ts";
import { findMemberByEmail } from "./members.ts";
import { authenticate } from "./tokens.ts";

export type AuthenticatedEnv = { Bindings: Env; Variables: { actor: AgentActor } };
export type LoggedInEnv = { Bindings: Env; Variables: { actor: Actor; memberName: string } };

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

export const requireLogin = createMiddleware<LoggedInEnv>(async (c, next) => {
  const email = await readLoginEmail(c.req.raw, c.env);
  if (!email) return c.json({ error: "Sign in to continue" }, 401);

  const member = await findMemberByEmail(c.env.DB, email);
  if (!member) return c.json({ error: "Your email is not linked to a member. Ask an admin to link it." }, 403);

  c.set("actor", { memberId: member.id, agent: null, tokenId: null });
  c.set("memberName", member.name);
  await next();
});
