import type { Actor, AgentActor } from "./handoffs.ts";

export const TOKEN_PREFIX = "shed_";

export const AGENT_CHANGE_LIMIT = 60;

export const HOUR_MS = 60 * 60 * 1000;

/** An agent has saved as many drafts and changes as it can in an hour. */
export class LimitError extends Error {
  constructor() {
    super(`An agent can save ${AGENT_CHANGE_LIMIT} drafts and changes an hour; wait before saving again`);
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
