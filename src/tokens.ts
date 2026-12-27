import type { Actor } from "./handoffs.ts";

export const TOKEN_PREFIX = "shed_";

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
export async function authenticate(db: D1Database, token: string): Promise<Actor | null> {
  return db
    .prepare(
      `SELECT member_id AS memberId, agent, id AS tokenId FROM tokens
      WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > ?2`,
    )
    .bind(await hashToken(token), new Date().toISOString())
    .first<Actor>();
}
