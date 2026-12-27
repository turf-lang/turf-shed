import { afterEach, expect, test, vi } from "vitest";
import { decode64, encode64 } from "../src/base64.ts";
import { authorize, encrypt, generateSigningKey, publicKeyOf, push } from "../src/push.ts";
import { makeBrowser } from "./browser.ts";

const SHOWN = { title: "Alice mentioned you", body: "#general", navigate: "https://shed.example.com/channels/general/1", tag: "thread-1" };
const CONTACT = "https://shed.example.com";

afterEach(() => void vi.restoreAllMocks());

const answer = (status: number) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status }));

test("a message is encrypted exactly as in the example of RFC 8291", async () => {
  const sender = decode64("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: encode64(sender.slice(1, 33)),
    y: encode64(sender.slice(33)),
    d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  };
  const encrypted = await encrypt(
    "When I grow up, I want to be a watermelon",
    {
      endpoint: "https://push.example.net/push",
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    },
    {
      salt: decode64("DGv6ra1nlYgDCS1FRnbzlw"),
      sender: {
        publicKey: await crypto.subtle.importKey("raw", sender, curve, true, []),
        privateKey: await crypto.subtle.importKey("jwk", jwk, curve, false, ["deriveBits"]),
      },
    },
  );
  expect(encode64(encrypted)).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("the signature is valid, names the push service and ends within a day", async () => {
  const signingKey = await generateSigningKey();
  const now = Date.now();
  const header = await authorize("https://push.example.net/secret-address", signingKey, CONTACT, now);
  const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(header)!;
  const [head, claims, signature] = token!.split(".") as [string, string, string];
  const algorithm = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
  const publicKey = await crypto.subtle.importKey("raw", decode64(key!), algorithm, false, ["verify"]);
  const signed = new TextEncoder().encode(`${head}.${claims}`);
  expect(await crypto.subtle.verify(algorithm, publicKey, decode64(signature), signed)).toBe(true);
  expect(key).toBe(publicKeyOf(signingKey));
  const { aud, exp, sub } = JSON.parse(atob(claims));
  expect({ aud, sub }).toEqual({ aud: "https://push.example.net", sub: CONTACT });
  expect(exp * 1000).toBeGreaterThan(now);
  expect(exp * 1000).toBeLessThan(now + 24 * 60 * 60 * 1000);
});

test("the push service gets nothing readable, and the browser gets all of it", async () => {
  const fetched = answer(201);
  const { device, open } = await makeBrowser("one");
  expect(await push(device, SHOWN, await generateSigningKey(), CONTACT)).toBe("sent");
  const [address, request] = fetched.mock.calls[0]!;
  expect(address).toBe(device.endpoint);
  expect(new TextDecoder().decode(request!.body as Uint8Array)).not.toContain("Alice");
  expect(JSON.stringify(request!.headers)).not.toContain("Alice");
  expect(request!.headers).toMatchObject({ TTL: "86400", Urgency: "high", Topic: "thread-1" });
  expect(await open(request!.body!)).toEqual(SHOWN);
});

test.each([[201, "sent"], [404, "gone"], [410, "gone"], [403, "failed"], [503, "failed"], [302, "failed"]] as const)(
  "an answer of %i means %s",
  async (status, result) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer(status);
    expect(await push((await makeBrowser("one")).device, SHOWN, await generateSigningKey(), CONTACT)).toBe(result);
  },
);

test("a failure never throws, and its log names no address and no person", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const { device } = await makeBrowser("secret-address");
  answer(500);
  await push(device, SHOWN, await generateSigningKey(), CONTACT);
  vi.mocked(fetch).mockRejectedValue(new TypeError(`cannot reach ${device.endpoint}`));
  expect(await push(device, SHOWN, await generateSigningKey(), CONTACT)).toBe("failed");
  expect(logged).toHaveBeenCalledTimes(2);
  expect(logged.mock.calls.join()).not.toMatch(/secret-address|Alice/);
});
