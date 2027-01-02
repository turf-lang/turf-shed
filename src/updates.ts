import type { Actor } from "./handoffs.ts";
import { hasEveryWord } from "./search.ts";
import { countChange } from "./tokens.ts";
import { type Update, UPDATE_LIST_LIMIT } from "./update.ts";
import { parseUpdate, parseUpdateChanges, type UpdateFilter } from "./update-input.ts";

export type ChangeUpdateResult =
  | { outcome: "saved"; update: Update }
  | { outcome: "not_found" }
  /** It has changed since it was read. */
  | { outcome: "changed"; update: Update };

type UpdateRow = Omit<Update, "links"> & { links: string };

const SELECT_UPDATES = `
  SELECT
    u.id, u.kind, u.title, u.summary, u.repo, u.links, a.name AS author, u.agent, u.revision,
    u.created_at AS createdAt, u.edited_at AS editedAt, u.redacted_at AS redactedAt, x.name AS redactedBy
  FROM updates u
  JOIN members a ON a.id = u.author_id
  LEFT JOIN members x ON x.id = u.redacted_by`;

const toUpdate = (row: UpdateRow): Update => ({ ...row, links: JSON.parse(row.links) });

export async function getUpdate(db: D1Database, id: number): Promise<Update | null> {
  const row = await db.prepare(`${SELECT_UPDATES} WHERE u.id = ?1`).bind(id).first<UpdateRow>();
  return row && toUpdate(row);
}

/** Those that hold every word, in any of their text, their links or their number. The newest come first. */
export async function listUpdates(
  db: D1Database,
  { repo, words = [] }: UpdateFilter = {},
  limit = UPDATE_LIST_LIMIT,
): Promise<Update[]> {
  const text = "'update ' || u.id || ' ' || u.kind || ' ' || u.repo || ' ' || u.title || ' ' || u.summary || ' ' || u.links";
  const { results } = await db
    .prepare(
      `${SELECT_UPDATES} WHERE (?1 IS NULL OR u.repo = ?1) AND ${hasEveryWord(text, "?2")} ORDER BY u.id DESC LIMIT ?3`,
    )
    .bind(repo ?? null, JSON.stringify(words), limit)
    .all<UpdateRow>();
  return results.map(toUpdate);
}

export async function postUpdate(db: D1Database, actor: Actor, input: unknown): Promise<Update> {
  const { kind, title, summary, repo, links = [] } = parseUpdate(input);
  await countChange(db, actor);
  const id = await db
    .prepare(
      `INSERT INTO updates (author_id, agent, kind, title, summary, repo, links, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) RETURNING id`,
    )
    .bind(actor.memberId, actor.agent, kind, title, summary, repo, JSON.stringify(links), new Date().toISOString())
    .first<number>("id");
  return (await getUpdate(db, id!))!;
}

/** Only for the member behind it, also when their agent posted it, so it takes a member and not an actor. */
export async function changeUpdate(db: D1Database, memberId: string, id: number, input: unknown): Promise<ChangeUpdateResult> {
  const { revision, kind, title, summary, repo, links } = parseUpdateChanges(input);
  const { meta } = await db
    .prepare(
      `UPDATE updates SET
        kind = COALESCE(?4, kind), title = COALESCE(?5, title), summary = COALESCE(?6, summary),
        repo = COALESCE(?7, repo), links = COALESCE(?8, links), edited_at = ?9, revision = revision + 1
      WHERE id = ?1 AND author_id = ?2 AND revision = ?3`,
    )
    .bind(
      id,
      memberId,
      revision,
      kind ?? null,
      title ?? null,
      summary ?? null,
      repo ?? null,
      links ? JSON.stringify(links) : null,
      new Date().toISOString(),
    )
    .run();
  if (meta.changes > 0) return { outcome: "saved", update: (await getUpdate(db, id))! };
  const isTheirs = await db.prepare("SELECT 1 FROM updates WHERE id = ?1 AND author_id = ?2").bind(id, memberId).first();
  return isTheirs ? { outcome: "changed", update: (await getUpdate(db, id))! } : { outcome: "not_found" };
}

/** Returns false when the member has no such update. */
export async function deleteUpdate(db: D1Database, memberId: string, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM updates WHERE id = ?1 AND author_id = ?2").bind(id, memberId).run();
  return meta.changes > 0;
}

/** How many the member has not seen, up to 100. Their own are never new to them, but those of their agents are. */
export async function countNewUpdates(db: D1Database, memberId: string): Promise<number> {
  const count = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
        SELECT 1 FROM updates
        WHERE id > COALESCE((SELECT last_read_id FROM update_reads WHERE member_id = ?1), 0)
          AND (author_id <> ?1 OR agent IS NOT NULL)
        LIMIT 100
      )`,
    )
    .bind(memberId)
    .first<number>("count");
  return count ?? 0;
}

/** Marks the updates up to this one as read. */
export async function markUpdatesRead(db: D1Database, memberId: string, id: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO update_reads (member_id, last_read_id) SELECT ?1, MAX(id) FROM updates WHERE id <= ?2 HAVING MAX(id) IS NOT NULL
      ON CONFLICT (member_id) DO UPDATE SET last_read_id = excluded.last_read_id WHERE excluded.last_read_id > last_read_id`,
    )
    .bind(memberId, id)
    .run();
}
