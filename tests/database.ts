import { env } from "cloudflare:workers";
import { generateToken, hashToken } from "../src/tokens.ts";

export const db = env.DB;
export const bucket = env.IMAGES;

export async function resetDatabase() {
  const { results: guards } = await db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%BEFORE DELETE%'")
    .all<{ name: string; sql: string }>();
  await db.batch([
    ...guards.map(({ name }) => db.prepare(`DROP TRIGGER ${name}`)),
    db.prepare("DELETE FROM handoff_channel"),
    db.prepare("DELETE FROM channel_reads"),
    db.prepare("DELETE FROM message_mentions"),
    db.prepare("DELETE FROM thread_news"),
    db.prepare("DELETE FROM reactions"),
    db.prepare("DELETE FROM images"),
    db.prepare("DELETE FROM quotes"),
    db.prepare("DELETE FROM updates"),
    db.prepare("DELETE FROM update_reads"),
    db.prepare("DELETE FROM decisions"),
    db.prepare("DELETE FROM known_issues"),
    db.prepare("DELETE FROM messages WHERE thread_id IS NOT NULL"),
    db.prepare("DELETE FROM messages"),
    db.prepare("DELETE FROM earlier_channel_names"),
    db.prepare("DELETE FROM channels WHERE name NOT IN ('general', 'decisions', 'known-issues')"),
    db.prepare("DELETE FROM handoffs"),
    db.prepare("DELETE FROM agent_listeners"),
    db.prepare("DELETE FROM devices"),
    db.prepare("DELETE FROM pictures"),
    db.prepare("DELETE FROM tokens"),
    db.prepare("DELETE FROM members"),
    ...guards.map(({ sql }) => db.prepare(sql)),
    db.prepare(`INSERT INTO members (id, name, created_at, email) VALUES
        ('alice', 'Alice', '2026-01-01', 'alice@example.com'), ('bob', 'Bob', '2026-01-01', NULL)`),
  ]);
}

export async function addToken(member: string, { agent = "Claude", expires = "2999-01-01T00:00:00.000Z", revoked = null as string | null } = {}) {
  const token = generateToken();
  await db
    .prepare("INSERT INTO tokens (id, member_id, agent, token_hash, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), member, agent, await hashToken(token), "2026-01-01T00:00:00.000Z", expires, revoked)
    .run();
  return token;
}
