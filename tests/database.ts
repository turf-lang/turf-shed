import { env } from "cloudflare:workers";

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
    db.prepare("INSERT INTO members VALUES ('alice', 'Alice', '2026-01-01'), ('bob', 'Bob', '2026-01-01')"),
  ]);
}
