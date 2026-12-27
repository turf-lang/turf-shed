export type Device = { endpoint: string; p256dh: string; auth: string };

/** Both parts of the key that proves a message comes from this copy of Shed, as a JSON Web Key writes them. */
export type SigningKey = { x: string; y: string; d: string };

/** What a browser shows. Safari reads this shape itself, and the service worker reads it in the others. */
export type Notification = { title: string; body: string; navigate: string; tag: string };

type Bytes = Uint8Array<ArrayBuffer>;

const CURVE = "P-256";
const RECORD_SIZE = 4096;
const LONGEST_WAIT_MS = 10_000;
/** How long a push service keeps a message for a device that it cannot reach. */
const KEPT_SECONDS = 24 * 60 * 60;
/** Push services refuse a signature that lasts longer than a day. */
const SIGNED_SECONDS = 12 * 60 * 60;

const encoder = new TextEncoder();

export function encode64(bytes: Bytes): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decode64(text: string): Bytes {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
}

function join(...parts: Bytes[]): Bytes {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export const importReceiver = (p256dh: string) =>
  crypto.subtle.importKey("raw", decode64(p256dh), { name: "ECDH", namedCurve: CURVE }, false, []);

async function derive(secret: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

async function newRandomness() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: CURVE }, true, ["deriveBits"]);
  return { salt: crypto.getRandomValues(new Uint8Array(16)), sender: pair as CryptoKeyPair };
}

/** Encrypts for one device, as RFC 8291 describes. Only a test passes its own randomness. */
export async function encrypt(text: string, { p256dh, auth }: Device, random?: { salt: Bytes; sender: CryptoKeyPair }) {
  const { salt, sender } = random ?? (await newRandomness());
  const receiverKey = decode64(p256dh);
  const senderKey = new Uint8Array((await crypto.subtle.exportKey("raw", sender.publicKey)) as ArrayBuffer);
  // The generated types call this property $public, which the runtime does not accept.
  const agreement = { name: "ECDH", public: await importReceiver(p256dh) } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(agreement, sender.privateKey, 256));
  const info = join(encoder.encode("WebPush: info\0"), receiverKey, senderKey);
  const secret = await derive(shared, decode64(auth), info, 32);
  const key = await derive(secret, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await derive(secret, salt, encoder.encode("Content-Encoding: nonce\0"), 12);
  const cipher = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const endOfLastRecord = Uint8Array.of(2);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cipher, join(encoder.encode(text), endOfLastRecord));
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return join(salt, recordSize, Uint8Array.of(senderKey.length), senderKey, new Uint8Array(sealed));
}

export async function generateSigningKey(): Promise<SigningKey> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: CURVE }, true, ["sign", "verify"]);
  const { x, y, d } = (await crypto.subtle.exportKey("jwk", (pair as CryptoKeyPair).privateKey)) as SigningKey;
  return { x, y, d };
}

export const publicKeyOf = ({ x, y }: SigningKey) => encode64(join(Uint8Array.of(4), decode64(x), decode64(y)));

/** The Authorization header that RFC 8292 describes. `contact` tells the push service whose messages these are. */
export async function authorize(endpoint: string, signingKey: SigningKey, contact: string, now = Date.now()): Promise<string> {
  const part = (value: object) => encode64(encoder.encode(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + SIGNED_SECONDS, sub: contact };
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const { x, y, d } = signingKey;
  const jwk = { kty: "EC", crv: CURVE, x, y, d };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: CURVE }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned));
  return `vapid t=${unsigned}.${encode64(new Uint8Array(signature))}, k=${publicKeyOf(signingKey)}`;
}

/** Null when this copy of Shed has no signing key, and then nobody can turn notifications on. */
export function readSigningKey({ PUSH_KEY }: Pick<Env, "PUSH_KEY">): SigningKey | null {
  return PUSH_KEY ? (JSON.parse(PUSH_KEY) as SigningKey) : null;
}

export type PushResult = "sent" | "gone" | "failed";

/** Sends one notification to one device. Never throws, so that one device cannot keep the others from being told. */
export async function push(device: Device, shown: Notification, signingKey: SigningKey, contact: string): Promise<PushResult> {
  try {
    const response = await fetch(device.endpoint, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
      headers: {
        Authorization: await authorize(device.endpoint, signingKey, contact),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: `${KEPT_SECONDS}`,
        // A phone that is asleep gets anything less urgent only when it wakes up.
        Urgency: "high",
        // While a device cannot be reached, only the latest message with the same topic is kept for it.
        Topic: shown.tag,
      },
      body: await encrypt(JSON.stringify({ web_push: 8030, notification: shown }), device),
    });
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    // The address itself is left out, because whoever has it can reach the device.
    console.error(`${new URL(device.endpoint).host} refused a notification with status ${response.status}`);
  } catch (error) {
    console.error(`A notification could not be sent: ${error instanceof Error ? error.name : "unknown error"}`);
  }
  return "failed";
}
