import { env } from "cloudflare:workers";
import { generateToken, hashToken } from "../src/tokens.ts";

export const db = env.DB;

export async function resetDatabase() {
  const guard = await db
    .prepare("SELECT sql FROM sqlite_master WHERE name = 'published_handoffs_cannot_be_deleted'")
    .first<string>("sql");
  await db.batch([
    db.prepare("DROP TRIGGER published_handoffs_cannot_be_deleted"),
    db.prepare("DELETE FROM handoffs"),
    db.prepare("DELETE FROM tokens"),
    db.prepare("DELETE FROM members"),
    db.prepare(guard!),
    db.prepare(`INSERT INTO members (id, name, created_at, email) VALUES
        ('alice', 'Alice', '2026-01-01', 'alice@example.com'), ('bob', 'Bob', '2026-01-01', NULL)`),
  ]);
}

export async function addToken(member: string, { expires = "2999-01-01T00:00:00.000Z", revoked = null as string | null } = {}) {
  const token = generateToken();
  await db
    .prepare("INSERT INTO tokens VALUES (?, ?, 'Claude', ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), member, await hashToken(token), "2026-01-01T00:00:00.000Z", expires, revoked)
    .run();
  return token;
}
