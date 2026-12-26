import { Hono } from "hono";
import { api } from "./api.ts";
import { mcp } from "./mcp.ts";

const app = new Hono<{ Bindings: Env }>();

// Refuse rather than redirect: a client that follows a redirect keeps sending its token unencrypted.
app.use(async (c, next) => {
  const { protocol, hostname } = new URL(c.req.url);
  if (protocol === "http:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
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

export default app;
