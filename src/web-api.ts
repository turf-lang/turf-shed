import { Hono } from "hono";
import { type LoggedInEnv, requireLogin } from "./auth.ts";

export const webApi = new Hono<LoggedInEnv>();

webApi.use(requireLogin);

webApi.get("/me", (c) => c.json({ name: c.var.memberName }));
