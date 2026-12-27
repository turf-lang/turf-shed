import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "./app.ts";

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

test("pages get every address except the ones the APIs own", async () => {
  const get = (path: string) => app.request(path, {}, env, createExecutionContext());

  expect(await (await get("/")).text()).toBe("a page");
  expect(await (await get("/handoffs/1")).text()).toBe("a page");
  for (const path of ["/v1/unknown", "/mcp/unknown", "/api/unknown"]) {
    expect(await (await get(path)).text()).not.toBe("a page");
  }
});

test("pages are refused over an unencrypted connection", async () => {
  expect((await app.request("http://shed.test/", {}, env)).status).toBe(403);
});
