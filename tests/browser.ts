import { decode64, encode64 } from "../src/base64.ts";
import type { Device } from "../src/device.ts";
import type { Notification } from "../src/push.ts";

const CURVE = { name: "ECDH", namedCurve: "P-256" };
const encoder = new TextEncoder();
const PUSH_SERVICE = "https://push.example.net";

export type Browser = { device: Device; open: (body: BodyInit) => Promise<Notification> };

async function derive(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: (string | Uint8Array<ArrayBuffer>)[], length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const context = new Uint8Array(await new Blob(info).arrayBuffer());
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: context }, key, length * 8));
}

/** A browser with notifications turned on, which can read what is sent to it. */
export async function makeBrowser(name: string): Promise<Browser> {
  const pair = (await crypto.subtle.generateKey(CURVE, true, ["deriveBits"])) as CryptoKeyPair;
  const own = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));

  async function open(body: BodyInit): Promise<Notification> {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const [salt, sender, sealed] = [bytes.slice(0, 16), bytes.slice(21, 86), bytes.slice(86)];
    const senderKey = await crypto.subtle.importKey("raw", sender, CURVE, false, []);
    const agreement = { name: "ECDH", public: senderKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
    const shared = new Uint8Array(await crypto.subtle.deriveBits(agreement, pair.privateKey, 256));
    const secret = await derive(shared, auth, ["WebPush: info\0", own, sender], 32);
    const key = await derive(secret, salt, [encoder.encode("Content-Encoding: aes128gcm\0")], 16);
    const iv = await derive(secret, salt, [encoder.encode("Content-Encoding: nonce\0")], 12);
    const cipher = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    const opened = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cipher, sealed));
    const message = JSON.parse(new TextDecoder().decode(opened.slice(0, -1)));
    if (message.web_push !== 8030) throw new Error("Safari would not show this");
    return message.notification;
  }

  return { device: { endpoint: `${PUSH_SERVICE}/${name}`, p256dh: encode64(own), auth: encode64(auth) }, open };
}
