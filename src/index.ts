import { Hono } from "hono";
import { api } from "./api.ts";
import { mcp } from "./mcp.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", async (c) => {
  await c.env.DB.prepare("SELECT 1").first();
  return c.json({ status: "ok" });
});

app.route("/v1", api);
app.route("/mcp", mcp);

export default app;
