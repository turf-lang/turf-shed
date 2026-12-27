import { type Handoff, type HandoffContent, type HandoffState, LIST_LIMIT } from "./handoff.ts";
import { parseHandoff, parseHandoffChanges } from "./handoff-input.ts";
import { announceHandoff, HANDOFF_STATE, skipOwnMessage } from "./messages.ts";
import { hasEveryWord, SEARCH_LIMIT } from "./search.ts";
import { countChange } from "./tokens.ts";

/** A signed-in person has no agent and no token. */
export type Actor = { memberId: string; agent: string | null; tokenId: string | null };

/** An agent, and the name of the member it works for. */
export type AgentActor = Actor & { agent: string; memberName: string };

export type PublishResult =
  | { outcome: "published"; handoff: Handoff }
  | { outcome: "conflict"; current: Handoff | null }
  | { outcome: "changed"; draft: Handoff }
  | { outcome: "not_found" };

type HandoffRow = Omit<Handoff, "pushed"> & { pushed: number };

const SELECT_VISIBLE = `
  SELECT
    h.id, h.publish_order AS number, m.name AS author, h.agent, h.repo, h.branch, h.commit_sha AS "commit", h.pushed,
    h.done, h.in_progress AS inProgress, h.next, h.blockers, h.gotchas,
    h.created_at AS createdAt, h.updated_at AS updatedAt, h.published_at AS publishedAt,
    h.revision, h.redacted_at AS redactedAt, x.name AS redactedBy,
    ${HANDOFF_STATE} AS state
  FROM handoffs h
  JOIN members m ON m.id = h.author_id
  LEFT JOIN members x ON x.id = h.redacted_by
  WHERE (h.publish_order IS NOT NULL OR h.author_id = ?1)`;

const toHandoff = (row: HandoffRow): Handoff => ({ ...row, pushed: row.pushed === 1 });

/** `id` can also be the number of a published handoff. */
export async function getHandoff(db: D1Database, viewerId: string, id: string): Promise<Handoff | null> {
  const row = await db.prepare(`${SELECT_VISIBLE} AND (h.id = ?2 OR h.publish_order = ?2)`).bind(viewerId, id).first<HandoffRow>();
  return row && toHandoff(row);
}

export async function listHandoffs(
  db: D1Database,
  viewerId: string,
  filter: { repo?: string; branch?: string; state?: HandoffState } = {},
): Promise<Handoff[]> {
  const { results } = await db
    .prepare(
      `${SELECT_VISIBLE}
        AND (?2 IS NULL OR h.repo = ?2)
        AND (?3 IS NULL OR h.branch = ?3)
        AND (?4 IS NULL OR state = ?4)
      ORDER BY state = 'current' DESC, h.publish_order IS NULL DESC, h.publish_order DESC, h.updated_at DESC
      LIMIT ${LIST_LIMIT}`,
    )
    .bind(viewerId, filter.repo ?? null, filter.branch ?? null, filter.state ?? null)
    .all<HandoffRow>();
  return results.map(toHandoff);
}

/** The handoffs the viewer may read that hold every word, in any of their fields, latest first. */
export async function searchHandoffs(db: D1Database, viewerId: string, words: string[]): Promise<Handoff[]> {
  const text = "concat_ws(' ', h.repo, h.branch, h.next, h.in_progress, h.blockers, h.gotchas, h.done)";
  const { results } = await db
    .prepare(
      `${SELECT_VISIBLE} AND ${hasEveryWord(text, "?2")}
      ORDER BY h.updated_at DESC LIMIT ${SEARCH_LIMIT}`,
    )
    .bind(viewerId, JSON.stringify(words))
    .all<HandoffRow>();
  return results.map(toHandoff);
}

export async function createDraft(db: D1Database, actor: Actor, input: unknown): Promise<Handoff> {
  const content = parseHandoff(input);
  await countChange(db, actor);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO handoffs
        (id, author_id, agent, repo, branch, commit_sha, pushed, done, in_progress, next, blockers, gotchas,
         created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)`,
    )
    .bind(id, actor.memberId, actor.agent, ...contentValues(content), now)
    .run();
  return (await getHandoff(db, actor.memberId, id))!;
}

/** Returns null unless the handoff is the actor's own draft. */
export async function updateDraft(
  db: D1Database,
  actor: Actor,
  id: string,
  input: unknown,
): Promise<Handoff | null> {
  const changes = parseHandoffChanges(input);
  await countChange(db, actor);
  const { meta } = await db
    .prepare(
      `UPDATE handoffs SET
        agent = ?3, repo = COALESCE(?4, repo), branch = COALESCE(?5, branch), commit_sha = COALESCE(?6, commit_sha),
        pushed = COALESCE(?7, pushed), done = COALESCE(?8, done), in_progress = COALESCE(?9, in_progress),
        next = COALESCE(?10, next), blockers = COALESCE(?11, blockers), gotchas = COALESCE(?12, gotchas),
        updated_at = ?13, revision = revision + 1
      WHERE id = ?1 AND author_id = ?2 AND publish_order IS NULL`,
    )
    .bind(id, actor.memberId, actor.agent, ...contentValues(changes), new Date().toISOString())
    .run();
  return meta.changes === 0 ? null : getHandoff(db, actor.memberId, id);
}

/** Returns false unless the handoff is the member's own draft. */
export async function discardDraft(db: D1Database, memberId: string, id: string): Promise<boolean> {
  const { meta } = await db
    .prepare("DELETE FROM handoffs WHERE id = ?1 AND author_id = ?2 AND publish_order IS NULL")
    .bind(id, memberId)
    .run();
  return meta.changes > 0;
}

/** `replaces` is the id of the handoff the publisher believes is current, or null if they believe there is none.
 * `revision` is the revision of the draft they read. */
export async function publishDraft(
  db: D1Database,
  memberId: string,
  id: string,
  replaces: string | null,
  revision: number,
): Promise<PublishResult> {
  const now = new Date().toISOString();
  const publish = db
    .prepare(
      `UPDATE handoffs SET
        published_at = ?3,
        publish_order = (SELECT COALESCE(MAX(publish_order), 0) + 1 FROM handoffs)
      WHERE id = ?1 AND author_id = ?2 AND publish_order IS NULL
        AND revision = ?5
        AND ?4 IS (
          SELECT latest.id FROM handoffs latest
          WHERE latest.repo = handoffs.repo AND latest.branch = handoffs.branch AND latest.publish_order IS NOT NULL
          ORDER BY latest.publish_order DESC LIMIT 1
        )`,
    )
    .bind(id, memberId, now, replaces, revision);
  const [published] = await db.batch([
    publish,
    announceHandoff(db, memberId, id, now),
    skipOwnMessage(db, memberId),
  ]);

  const handoff = await getHandoff(db, memberId, id);
  if (published!.meta.changes > 0) return { outcome: "published", handoff: handoff! };
  if (handoff?.state !== "draft") return { outcome: "not_found" };
  if (handoff.revision !== revision) return { outcome: "changed", draft: handoff };

  const sameBranch = await listHandoffs(db, memberId, { repo: handoff.repo, branch: handoff.branch });
  return { outcome: "conflict", current: sameBranch.find((h) => h.state === "current") ?? null };
}

function contentValues(content: Partial<HandoffContent>) {
  return [
    content.repo,
    content.branch,
    content.commit,
    content.pushed === undefined ? undefined : Number(content.pushed),
    content.done,
    content.inProgress,
    content.next,
    content.blockers,
    content.gotchas,
  ].map((value) => value ?? null);
}
