import { decode64 } from "./base64.ts";
import type { Device, DeviceState } from "./device.ts";
import { asObject, assertValid, InputError, isText } from "./input.ts";
import { importReceiver } from "./push.ts";

/** One request on the free plan can reach 50 other servers, and a message can mention the whole team. */
export const DEVICE_LIMIT = 5;
const ENDPOINT_LIMIT = 1000;
const AUTH_BYTES = 16;

async function parseDevice(input: unknown): Promise<Device> {
  const { p256dh, auth } = asObject(input);
  const endpoint = parseEndpoint(input);
  if (!isText(p256dh) || !isText(auth)) throw new InputError(["p256dh and auth must be the keys of a push subscription"]);
  const problems: string[] = [];
  if (!(await isPublicKey(p256dh))) problems.push("p256dh must be the public key of a push subscription");
  if (!hasLength(auth, AUTH_BYTES)) problems.push("auth must be the secret of a push subscription");
  assertValid(problems);
  return { endpoint, p256dh, auth };
}

/** Null for a browser that has no subscription. */
export function parseEndpointOrNull(input: unknown): string | null {
  return asObject(input).endpoint === null ? null : parseEndpoint(input);
}

export function parseEndpoint(input: unknown): string {
  const { endpoint } = asObject(input);
  const isAddress = isText(endpoint) && endpoint.length <= ENDPOINT_LIMIT && URL.parse(endpoint)?.protocol === "https:";
  if (!isAddress) throw new InputError(["endpoint must be the https address of a push subscription"]);
  return URL.parse(endpoint)!.href;
}

async function isPublicKey(text: string): Promise<boolean> {
  try {
    await importReceiver(text);
    return true;
  } catch {
    return false;
  }
}

function hasLength(text: string, length: number): boolean {
  try {
    return decode64(text).length === length;
  } catch {
    return false;
  }
}

/** Turns notifications on in one browser. A browser belongs to whoever turned them on there last. */
export async function saveDevice(db: D1Database, memberId: string, input: unknown, now = new Date()): Promise<DeviceState> {
  const { endpoint, p256dh, auth } = await parseDevice(input);
  await db.batch([
    // Someone who turns them on for the first time is not told about everything they missed before.
    db
      .prepare(
        `UPDATE members SET told_through = (SELECT COALESCE(MAX(id), 0) FROM messages)
        WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM devices WHERE member_id = ?1)`,
      )
      .bind(memberId),
    db
      .prepare(
        `INSERT INTO devices (endpoint, member_id, p256dh, auth, saved_at) VALUES (?1, ?2, ?3, ?4, ?5)
        ON CONFLICT (endpoint) DO UPDATE SET
          member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, saved_at = excluded.saved_at`,
      )
      .bind(endpoint, memberId, p256dh, auth, now.toISOString()),
    db
      .prepare(
        `DELETE FROM devices WHERE member_id = ?1 AND endpoint NOT IN (
          SELECT endpoint FROM devices WHERE member_id = ?1
          ORDER BY endpoint = ?2 DESC, saved_at DESC LIMIT ${DEVICE_LIMIT}
        )`,
      )
      .bind(memberId, endpoint),
  ]);
  return readDeviceState(db, memberId, endpoint);
}

export async function readDeviceState(db: D1Database, memberId: string, endpoint: string | null): Promise<DeviceState> {
  const { results } = await db
    .prepare("SELECT endpoint FROM devices WHERE member_id = ?1")
    .bind(memberId)
    .all<{ endpoint: string }>();
  const isOn = results.some((device) => device.endpoint === endpoint);
  return { isOn, others: results.length - Number(isOn) };
}

/** Returns null unless the member turned notifications on there. */
export async function findDevice(db: D1Database, memberId: string, endpoint: string): Promise<Device | null> {
  return db
    .prepare("SELECT endpoint, p256dh, auth FROM devices WHERE endpoint = ?1 AND member_id = ?2")
    .bind(endpoint, memberId)
    .first<Device>();
}

export async function removeDevice(db: D1Database, memberId: string, endpoint: string): Promise<void> {
  await db.prepare("DELETE FROM devices WHERE endpoint = ?1 AND member_id = ?2").bind(endpoint, memberId).run();
}

/** Without an endpoint, all of the member's devices are others. */
export async function removeOtherDevices(db: D1Database, memberId: string, endpoint: string | null): Promise<void> {
  await db.prepare("DELETE FROM devices WHERE member_id = ?1 AND endpoint IS NOT ?2").bind(memberId, endpoint).run();
}
