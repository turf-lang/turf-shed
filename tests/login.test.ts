import { env } from "cloudflare:workers";
import { sign } from "hono/jwt";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const AUD = "a".repeat(64);

let teams = 0;
let teamDomain: string;
let settings: Env;

type SigningKey = { privateKey: JsonWebKey & { kid: string }; publicKey: JsonWebKey & { kid: string } };

let accessKey: SigningKey;
let otherKey: SigningKey;
let nextKey: SigningKey;

async function createKey(kid: string): Promise<SigningKey> {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const exportKey = async (key: CryptoKey) => ({
    ...((await crypto.subtle.exportKey("jwk", key)) as JsonWebKey),
    alg: "RS256",
    kid,
  });
  return { privateKey: await exportKey(pair.privateKey), publicKey: await exportKey(pair.publicKey) };
}

function login(claims: Record<string, unknown> = {}, key = accessKey) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: `https://${teamDomain}`, aud: [AUD], email: "alice@example.com", iat: now, exp: now + 60 };
  return sign({ ...payload, ...claims }, key.privateKey, "RS256");
}

const getMe = (headers: Record<string, string>, bindings = settings, origin = "https://shed.test") =>
  app.request(`${origin}/api/me`, { headers }, bindings);

const getMeAs = async (token: string, bindings?: Env) => getMe({ "Cf-Access-Jwt-Assertion": token }, bindings);

beforeAll(async () => {
  accessKey = await createKey("current");
  otherKey = await createKey("current");
  nextKey = await createKey("next");
});

beforeEach(async () => {
  await resetDatabase();
  // The Worker remembers a team's keys, so each test is another team.
  teamDomain = `team-${++teams}.cloudflareaccess.com`;
  settings = { ...env, ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: AUD, LOCAL_LOGIN_EMAIL: "" } as Env;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    expect(input).toBe(`https://${teamDomain}/cdn-cgi/access/certs`);
    return Response.json({ keys: [accessKey.publicKey] });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const statusOf = async (token: string) => (await getMeAs(token)).status;
const accessReturns = (...keys: SigningKey[]) =>
  vi.mocked(fetch).mockImplementation(async () => Response.json({ keys: keys.map((key) => key.publicKey) }));
const accessFails = () => vi.mocked(fetch).mockImplementation(async () => new Response(null, { status: 503 }));

/** Moves the clock without touching the timers that the database relies on. */
function wait(ms: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
}

test("a valid login is recognised as its member, whatever the email's case", async () => {
  for (const email of ["alice@example.com", "Alice@Example.com"]) {
    const response = await getMeAs(await login({ email }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "Alice" });
  }
});

test.each([
  ["expired", { exp: 1 }],
  ["without an expiry", { exp: undefined }],
  ["for another Access application", { aud: ["b".repeat(64)] }],
  ["from another Access team", { iss: "https://other.cloudflareaccess.com" }],
  ["without an email", { email: undefined }],
])("a login %s is refused", async (_, claims) => {
  expect((await getMeAs(await login(claims))).status).toBe(401);
});

test("a forged login is refused", async () => {
  expect((await getMeAs(await login({}, otherKey))).status).toBe(401);
  expect((await getMeAs("not-a-token")).status).toBe(401);

  const symmetric = await sign({ email: "alice@example.com" }, JSON.stringify(accessKey.publicKey), "HS256");
  expect((await getMeAs(symmetric)).status).toBe(401);
});

test("an email header or cookie does not count as a login", async () => {
  const headers = { "Cf-Access-Authenticated-User-Email": "alice@example.com", Cookie: `CF_Authorization=${await login()}` };
  expect((await getMe(headers)).status).toBe(401);
});

test("every login is refused until both Access settings are present", async () => {
  const token = await login();
  expect((await getMeAs(token, { ...settings, ACCESS_TEAM_DOMAIN: "" })).status).toBe(401);
  expect((await getMeAs(token, { ...settings, ACCESS_AUD: "" })).status).toBe(401);
});

test("nobody is signed in when the signing keys cannot be fetched", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
  expect((await getMeAs(await login())).status).toBe(500);
});

test("the signing keys are fetched once for many requests, and again after an hour", async () => {
  for (let i = 0; i < 5; i++) expect(await statusOf(await login())).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  wait(61 * 60 * 1000);
  expect(await statusOf(await login())).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("after Access changes its key, new logins work and the old key works until Access withdraws it", async () => {
  expect(await statusOf(await login())).toBe(200);
  wait(11_000);
  accessReturns(nextKey, accessKey);
  expect(await statusOf(await login({}, nextKey))).toBe(200);
  expect(await statusOf(await login())).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);

  accessReturns(nextKey);
  wait(61 * 60 * 1000);
  expect(await statusOf(await login())).toBe(401);
  expect(await statusOf(await login({}, nextKey))).toBe(200);
});

test("made-up key ids cause at most one fetch every 10 seconds, and malformed logins none", async () => {
  const madeUp = (kid: string) => login({}, { ...otherKey, privateKey: { ...otherKey.privateKey, kid } });
  for (const broken of ["not-a-token", "a.b.c"]) expect(await statusOf(broken)).toBe(401);
  expect(fetch).not.toHaveBeenCalled();

  for (let i = 0; i < 5; i++) expect(await statusOf(await madeUp(`fake-${i}`))).toBe(401);
  expect(fetch).toHaveBeenCalledTimes(1);
  wait(11_000);
  for (let i = 0; i < 5; i++) expect(await statusOf(await madeUp(`fake-${i}`))).toBe(401);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await statusOf(await login())).toBe(200);
});

test("a failed fetch leaves known logins working, and is tried again after a pause", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await statusOf(await login())).toBe(200);
  wait(11_000);
  accessFails();
  for (let i = 0; i < 3; i++) expect(await statusOf(await login({}, nextKey))).toBe(500);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await statusOf(await login())).toBe(200);

  accessReturns(nextKey, accessKey);
  wait(11_000);
  expect(await statusOf(await login({}, nextKey))).toBe(200);
});

test("old keys are not trusted for longer because a fetch failed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await statusOf(await login())).toBe(200);
  accessFails();
  wait(61 * 60 * 1000);
  expect(await statusOf(await login())).toBe(500);
});

test("an answer without keys does not replace the known ones", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await statusOf(await login())).toBe(200);
  wait(11_000);
  accessReturns();
  expect(await statusOf(await login({}, nextKey))).toBe(500);
  expect(await statusOf(await login())).toBe(200);
});

test("requests that arrive together on a new Worker all succeed", async () => {
  const token = await login();
  expect(await Promise.all(Array.from({ length: 5 }, () => statusOf(token)))).toEqual([200, 200, 200, 200, 200]);
});

test("a signed-in person without a linked member is refused, and clearing an email takes effect at once", async () => {
  expect((await getMeAs(await login({ email: "stranger@example.com" }))).status).toBe(403);

  const token = await login();
  expect((await getMeAs(token)).status).toBe(200);
  await db.prepare("UPDATE members SET email = NULL WHERE id = 'alice'").run();
  expect((await getMeAs(token)).status).toBe(403);
});

test("two members cannot share an email", async () => {
  const update = db.prepare("UPDATE members SET email = 'ALICE@example.com' WHERE id = 'bob'").run();
  await expect(update).rejects.toThrow("UNIQUE");
});

test("agent tokens do not work in the browser API, and logins do not work in the agent APIs", async () => {
  const bearer = { Authorization: `Bearer ${await addToken("alice")}` };
  expect((await getMe(bearer)).status).toBe(401);

  const headers = { "Cf-Access-Jwt-Assertion": await login() };
  expect((await app.request("https://shed.test/v1/handoffs", { headers }, settings)).status).toBe(401);
  expect((await app.request("https://shed.test/mcp", { method: "POST", headers }, settings)).status).toBe(401);
});

test("the local login works only on the developer's own computer", async () => {
  const local = { ...settings, LOCAL_LOGIN_EMAIL: "alice@example.com" };
  expect((await getMe({}, local, "http://localhost:8787")).status).toBe(200);
  expect((await getMe({}, local)).status).toBe(401);
  expect((await getMe({}, settings, "http://localhost:8787")).status).toBe(401);
});
