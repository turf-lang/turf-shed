import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import app from "../src/index.ts";

test("health check answers ok when the database is reachable", async () => {
  const response = await app.request("/health", {}, env);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});
