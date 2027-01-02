import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { PREFERENCES_SCRIPT } from "../app/_lib/preferences.ts";
import { createApp } from "../src/index.ts";

const shown: Request[] = [];
const servePage = (request: Request) => {
  shown.push(request);
  return new Response("a page", { headers: { "Content-Security-Policy": "script-src *" } });
};

const get = (path: string, app = createApp(servePage), headers = {}) =>
  app.request(`https://shed.test${path}`, { headers }, env, createExecutionContext());

const policyOf = (message: Request | Response) => message.headers.get("Content-Security-Policy")!;
const scriptsOf = (response: Response) => /script-src ([^;]*)/.exec(policyOf(response))![1]!;

test.each(["/", "/health", "/api/me", "/v1/handoffs", "/mcp", "/api/unknown"])(
  "%s cannot be framed, guessed to be another type, or named to other sites",
  async (path) => {
    const response = await get(path);
    expect(policyOf(response)).toContain("frame-ancestors 'none'");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("same-origin");
    expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  },
);

test("API responses may load nothing and are not kept", async () => {
  for (const path of ["/health", "/api/me", "/v1/handoffs", "/mcp"]) {
    expect((await get(path)).headers.get("Cache-Control")).toBe("no-store");
    expect(policyOf(await get(path))).toBe("default-src 'none'; frame-ancestors 'none'");
  }
});

test("a page runs only its own scripts, marked with a nonce that is new each time", async () => {
  const first = scriptsOf(await get("/"));
  const second = scriptsOf(await get("/"));
  expect(first).toMatch(/^'self' 'nonce-[\w+/=]{40,}' 'sha256-[\w+/=]{44}'$/);
  expect(first).not.toBe(second);
});

test("the script that applies a browser's preferences may run on every page", async () => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PREFERENCES_SCRIPT));
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  expect(scriptsOf(await get("/"))).toContain(`'sha256-${hash}'`);
});

test("a page shows images only from itself, and those that wait in its message box", async () => {
  expect(policyOf(await get("/"))).toContain("img-src 'self' blob:;");
});

test("the page is told the nonce, whatever the visitor sent", async () => {
  const response = await get("/", undefined, { "x-nonce": "chosen", "Content-Security-Policy": "script-src *" });
  const request = shown.at(-1)!;
  expect(policyOf(request)).toBe(policyOf(response));
  expect(scriptsOf(response)).toContain(`'nonce-${request.headers.get("x-nonce")}'`);
  expect(policyOf(response)).not.toContain("chosen");
});

test("only development allows eval", async () => {
  expect(scriptsOf(await get("/"))).not.toContain("unsafe");
  expect(scriptsOf(await get("/", createApp(servePage, { isDevelopment: true })))).toContain("'unsafe-eval'");
});
