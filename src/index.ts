import { Hono } from "hono";
import { api } from "./api.ts";
import { isLocal } from "./local.ts";
import { mcp } from "./mcp.ts";
import { secureData, securePage } from "./security.ts";
import { webApi } from "./web-api.ts";

export type ServePage = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

export function createApp(servePage: ServePage, { isDevelopment = false } = {}) {
  const app = new Hono<{ Bindings: Env }>();

  app.use(async (c, next) => {
    await next();
    if (!c.res.headers.has("Content-Security-Policy")) c.res = secureData(c.res);
  });

  // Refuse rather than redirect: a client that follows a redirect keeps sending its token unencrypted.
  app.use(async (c, next) => {
    if (new URL(c.req.url).protocol === "http:" && !isLocal(c.req.url)) {
      return c.json({ error: "Use https" }, 403);
    }
    await next();
  });

  app.get("/health", async (c) => {
    await c.env.DB.prepare("SELECT 1").first();
    return c.json({ status: "ok" });
  });

  app.route("/v1", api);
  app.route("/mcp", mcp);
  app.route("/api", webApi);

  for (const path of ["/health", "/v1/*", "/mcp/*", "/api/*"]) app.all(path, (c) => c.notFound());
  app.all("*", (c) =>
    securePage(c.req.raw, isDevelopment, (request) =>
      servePage(request, c.env, c.executionCtx as ExecutionContext),
    ),
  );

  return app;
}
