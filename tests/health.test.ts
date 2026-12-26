import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import app from "../src/index.ts";

test("health check answers ok when the database is reachable", async () => {
  const response = await app.request("/health", {}, env);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("unencrypted requests are refused, except on the developer's own computer", async () => {
  expect((await app.request("http://shed.test/health", {}, env)).status).toBe(403);
  expect((await app.request("https://shed.test/health", {}, env)).status).toBe(200);
  expect((await app.request("http://localhost:8787/health", {}, env)).status).toBe(200);
});
