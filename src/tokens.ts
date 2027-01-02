import type { Actor, AgentActor } from "./handoffs.ts";
import { asObject, assertValid, findTextProblems, InputError, isText } from "./input.ts";
import { AGENT_NAME_LIMIT, type AgentToken, type NewToken, TOKEN_DAYS, TOKEN_LIMIT } from "./token.ts";

export const TOKEN_PREFIX = "shed_";

export const AGENT_CHANGE_LIMIT = 60;

export const HOUR_MS = 60 * 60 * 1000;

export const DAY_MS = 24 * HOUR_MS;

/** An agent has saved as many drafts and changes as it can in an hour. */
export class LimitError extends Error {
  constructor() {
    super(`An agent can save ${AGENT_CHANGE_LIMIT} drafts, updates and changes an hour; wait before saving again`);
  }
}

export function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return TOKEN_PREFIX + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// A fast hash is safe here because tokens are random, unlike passwords.
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Returns null when the token is unknown, expired or revoked. */
export async function authenticate(db: D1Database, token: string): Promise<AgentActor | null> {
  return db
    .prepare(
      `SELECT t.member_id AS memberId, t.agent, t.id AS tokenId, m.name AS memberName
      FROM tokens t JOIN members m ON m.id = t.member_id
      WHERE t.token_hash = ?1 AND t.revoked_at IS NULL AND t.expires_at > ?2`,
    )
    .bind(await hashToken(token), new Date().toISOString())
    .first<AgentActor>();
}

/** Returns the name as it is saved. */
export function parseAgentName(input: unknown): string {
  if (!isText(input)) throw new InputError(["name must be text"]);
  const name = input.normalize("NFC").replace(/\s+/g, " ").trim();
  assertValid(findTextProblems("name", name, AGENT_NAME_LIMIT));
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'’+()-]*$/u.test(name)) {
    throw new InputError(["name must start with a letter or a number, and hold only letters, numbers, spaces and simple punctuation"]);
  }
  // Everyone reads "Claude via Alice" as Alice's agent.
  if (/(^| )via( |$)/i.test(name)) throw new InputError(["name must not contain the word via"]);
  return name;
}

/** Returns null when the member already has as many tokens that work as they can. */
export async function createToken(db: D1Database, memberId: string, input: unknown, now = new Date()): Promise<NewToken | null> {
  const name = parseAgentName(asObject(input).name);
  const token = generateToken();
  const made = { id: crypto.randomUUID(), createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + TOKEN_DAYS * DAY_MS).toISOString() };
  // The email is checked again because an admin may have removed the member's access since they signed in.
  // A name that differs only in its capitals is the same agent, since mentions do not tell them apart.
  const agent = await db
    .prepare(
      `INSERT INTO tokens (id, member_id, agent, token_hash, created_at, expires_at)
      SELECT ?1, m.id, COALESCE((
        SELECT agent FROM tokens WHERE member_id = m.id AND agent = ?3 COLLATE NOCASE
        ORDER BY agent = ?3 DESC, created_at DESC LIMIT 1
      ), ?3), ?4, ?5, ?6
      FROM members m WHERE m.id = ?2 AND m.email IS NOT NULL AND (
        SELECT COUNT(*) FROM tokens WHERE member_id = m.id AND revoked_at IS NULL AND expires_at > ?5
      ) < ${TOKEN_LIMIT}
      RETURNING agent`,
    )
    .bind(made.id, memberId, name, await hashToken(token), made.createdAt, made.expiresAt)
    .first<string>("agent");
  return agent === null ? null : { ...made, agent, token };
}

/** The member's tokens that work, the newest first. */
export async function listTokens(db: D1Database, memberId: string, now = new Date()): Promise<AgentToken[]> {
  const { results } = await db
    .prepare(
      `SELECT id, agent, created_at AS createdAt, expires_at AS expiresAt FROM tokens
      WHERE member_id = ?1 AND revoked_at IS NULL AND expires_at > ?2 ORDER BY created_at DESC, id`,
    )
    .bind(memberId, now.toISOString())
    .all<AgentToken>();
  return results;
}

/** Returns false when the member has no such token, or it was switched off before. */
export async function revokeToken(db: D1Database, memberId: string, id: string, now = new Date()): Promise<boolean> {
  const { meta } = await db
    .prepare("UPDATE tokens SET revoked_at = ?3 WHERE id = ?1 AND member_id = ?2 AND revoked_at IS NULL")
    .bind(id, memberId, now.toISOString())
    .run();
  return meta.changes > 0;
}

/** Call this before an agent saves something that is not a post. Throws a `LimitError` when its token has reached the limit. */
export async function countChange(db: D1Database, { tokenId }: Actor): Promise<void> {
  if (tokenId === null) return;
  const now = Date.now();
  // The check is part of the update, so changes sent at the same moment cannot all pass it.
  const { meta } = await db
    .prepare(
      `UPDATE tokens SET
        changes = iif(changes_since > ?2, changes + 1, 1),
        changes_since = iif(changes_since > ?2, changes_since, ?3)
      WHERE id = ?1 AND (changes_since IS NULL OR changes_since <= ?2 OR changes < ${AGENT_CHANGE_LIMIT})`,
    )
    .bind(tokenId, new Date(now - HOUR_MS).toISOString(), new Date(now).toISOString())
    .run();
  if (meta.changes === 0) throw new LimitError();
}
