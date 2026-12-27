import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";
const EMAIL = "alice@example.com";
const TEXT = "the words of a private message";

const LEVELS = ["debug", "info", "log", "warn", "error"] as const;

let token: string;
let logged: string[];

const describeValue = (value: unknown): string =>
  value instanceof Error ? `${value.stack} ${value.message} ${describeValue(value.cause)}` : (JSON.stringify(value) ?? "");

beforeEach(async () => {
  await resetDatabase();
  token = await addToken("alice");
  logged = [];
  for (const level of LEVELS) {
    vi.spyOn(console, level).mockImplementation((...values) => void logged.push(values.map(describeValue).join(" ")));
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.prepare("DROP TRIGGER IF EXISTS storage_is_broken").run();
});

const breakStorage = () =>
  db
    .prepare("CREATE TRIGGER storage_is_broken BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT, 'broken'); END")
    .run();

const send = (path: string, body: string) =>
  app.request(
    ORIGIN + path,
    {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body,
    },
    { ...env, LOCAL_LOGIN_EMAIL: EMAIL },
  );

const message = JSON.stringify({ body: TEXT });
const toolCall = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "post_message", arguments: { channel: "general", body: TEXT } },
});

function expectNothingPrivate() {
  for (const secret of [TEXT, "private message", EMAIL, token]) expect(logged.join("\n")).not.toContain(secret);
}

test.each([
  ["/api/channels/general/messages", message],
  ["/v1/channels/general/messages", message],
  ["/mcp", toolCall],
])("a failure at %s is logged without what was sent or who sent it", async (path, body) => {
  await breakStorage();
  expect(await (await send(path, body)).text()).toContain("Something went wrong");
  expect(logged.join("\n")).toContain("broken");
  expectNothingPrivate();
});

test.each(["/api/channels/general/messages", "/v1/channels/general/messages", "/mcp"])(
  "malformed JSON at %s is not logged, because the parser's error quotes it",
  async (path) => {
    expect((await send(path, `{"body": ${TEXT}`)).status).toBe(400);
    expect(logged).toEqual([]);
  },
);
