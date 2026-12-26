import { env } from "cloudflare:workers";
import { sign } from "hono/jwt";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import app from "../src/index.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const TEAM_DOMAIN = "example.cloudflareaccess.com";
const AUD = "a".repeat(64);
const settings = { ...env, ACCESS_TEAM_DOMAIN: TEAM_DOMAIN, ACCESS_AUD: AUD, LOCAL_LOGIN_EMAIL: "" };

type SigningKey = { privateKey: JsonWebKey & { kid: string }; publicKey: JsonWebKey & { kid: string } };

let accessKey: SigningKey;
let otherKey: SigningKey;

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
  const payload = { iss: `https://${TEAM_DOMAIN}`, aud: [AUD], email: "alice@example.com", iat: now, exp: now + 60 };
  return sign({ ...payload, ...claims }, key.privateKey, "RS256");
}

const getMe = (headers: Record<string, string>, bindings: Env = settings, origin = "https://shed.test") =>
  app.request(`${origin}/api/me`, { headers }, bindings);

const getMeAs = async (token: string, bindings?: Env) => getMe({ "Cf-Access-Jwt-Assertion": token }, bindings);

beforeAll(async () => {
  accessKey = await createKey("current");
  otherKey = await createKey("current");
});

beforeEach(async () => {
  await resetDatabase();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    expect(input).toBe(`https://${TEAM_DOMAIN}/cdn-cgi/access/certs`);
    return Response.json({ keys: [accessKey.publicKey] });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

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
