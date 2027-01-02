import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { serveBuiltPages } from "../src/built-pages.ts";
import { createApp } from "../src/index.ts";
import { STAND_INS } from "../src/stand-ins.ts";

const asked: Request[] = [];
beforeEach(() => void asked.splice(0));

const page = (headers = {}, status = 200) =>
  new Response(`<script>"${Object.values(STAND_INS).join(" ")}"</script><script src="/a.js"></script>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "s-maxage=31536000", ETag: '"1"', ...headers },
  });
const built = { "x-opennext-cache": "HIT" };

type Answer = (request: Request) => Response | Promise<Response>;

const get = (path: string, answer: Answer = () => page(built), init: RequestInit = {}) => {
  const app = createApp(
    serveBuiltPages((request) => {
      asked.push(request);
      return answer(request);
    }),
  );
  return app.request(`https://shed.test${path}`, init, env, createExecutionContext());
};
const pathsAsked = () => asked.map(({ url }) => new URL(url).pathname + new URL(url).search);
const nonceOf = (response: Response) => /'nonce-([^']+)'/.exec(response.headers.get("Content-Security-Policy")!)![1]!;

test.each([
  ["/channels/general?message=5", "/channels/built-channel?message=5", "general 7000000000000007 built-id"],
  ["/channels/general/12", "/channels/built-channel/7000000000000007", "general 12 built-id"],
  ["/handoffs/c10eb889-f5a9", "/handoffs/built-id", "built-channel 7000000000000007 c10eb889-f5a9"],
  ["/decisions/3", "/decisions/built-id", "built-channel 7000000000000007 3"],
  ["/known-issues/4", "/known-issues/built-id", "built-channel 7000000000000007 4"],
  ["/updates/5", "/updates/built-id", "built-channel 7000000000000007 5"],
])("%s is the built page with its own address filled in", async (path, source, text) => {
  const response = await get(path);
  expect(pathsAsked()).toEqual([source]);
  expect(await response.text()).toContain(`"${text}"`);
});

test.each([
  "/",
  "/channels",
  "/decisions/new",
  "/known-issues/new",
  "/updates/new",
  "/channels/General",
  "/channels/a%22%3Cscript%3E",
  "/channels/general/x",
  "/decisions/%27%3Balert(1)",
  "/decisions/1/2",
])("%s is asked for as it is", async (path) => {
  await get(path);
  expect(pathsAsked()).toEqual([path]);
});

test("every script of a built page carries the nonce of its own answer", async () => {
  const [first, second] = [await get("/"), await get("/")];
  expect(nonceOf(first)).not.toBe(nonceOf(second));
  expect((await first.text()).split(`nonce="${nonceOf(first)}"`)).toHaveLength(3);
});

test("a script in a page that was not built gets no nonce", async () => {
  expect(await (await get("/channels/General", () => page())).text()).not.toContain("nonce");
});

test("no cache keeps a page", async () => {
  for (const headers of [built, {}, { ...built, "Content-Type": "text/x-component" }]) {
    const response = await get("/channels/general", () => page(headers));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.has("ETag")).toBe(false);
  }
});

test("moving between pages gets the address filled in too", async () => {
  const response = await get("/decisions/3", () => page({ ...built, "Content-Type": "text/x-component" }), {
    headers: { RSC: "1" },
  });
  expect(asked[0]!.headers.get("RSC")).toBe("1");
  expect(await response.text()).toContain("7000000000000007 3");
});

test("an unknown address gets the built page that says so, with scripts that run", async () => {
  const response = await get("/nowhere", ({ url }) => page(url.endsWith("/_not-found") ? built : {}, 404));
  expect(pathsAsked()).toEqual(["/nowhere", "/_not-found"]);
  expect(response.status).toBe(404);
  expect(await response.text()).toContain(nonceOf(response));
});

test("a form sent to an unknown address gets that page too", async () => {
  const answer = async (request: Request) => {
    await request.text();
    return page(built, 404);
  };
  expect((await get("/nowhere", answer, { method: "POST", body: "a=1" })).status).toBe(404);
});

test("other files are passed on as they are", async () => {
  const response = await get("/icon.svg", () => page({ ...built, "Content-Type": "image/svg+xml" }));
  expect(response.headers.get("Cache-Control")).toBe("s-maxage=31536000");
  expect(await response.text()).not.toContain("nonce");
});
