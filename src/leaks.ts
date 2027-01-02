import { asObject, assertValid, InputError, isText } from "./input.ts";
import { KEY_MIN_LENGTH, type LeakPlace, REMOVED } from "./leak.ts";

/** The columns that can hold a key, with the name each has outside the database. */
const HANDOFF = { next: "next", blockers: "blockers", in_progress: "inProgress", gotchas: "gotchas", done: "done" };
const DECISION = { outcome: "outcome", reason: "reason" };
const KNOWN_ISSUE = { problem: "problem", symptoms: "symptoms", workaround: "workaround", ending: "ending" };
const UPDATE = { title: "title", summary: "summary" };

type Columns = Record<string, string>;

type EntryRow = { counts: string } & (
  | { kind: "handoff"; id: string; number: number | null; repo: string; branch: string }
  | { kind: "decision" | "known-issue" | "update"; id: number; title: string }
);

const holdsKey = (columns: Columns) => `(${Object.keys(columns).map((column) => `instr(${column}, ?1)`).join(" OR ")})`;
const countIn = (column: string) => `(length(${column}) - length(replace(${column}, ?1, ''))) / length(?1)`;
const countsIn = (columns: Columns) =>
  `json_object(${Object.entries(columns).map(([column, name]) => `'${name}', ${countIn(column)}`).join(", ")}) AS counts`;

/** Where the member can see the key. It leaves out other people's drafts, because nobody else learns that those exist. */
export async function findLeaks(db: D1Database, memberId: string, input: unknown): Promise<LeakPlace[]> {
  return toPlaces(await db.batch(searches(db, memberId, parseKey(input))));
}

/** Takes the key out of everything the team wrote, other people's drafts included, and returns where the member could see
 * it. Only a signed-in person may do this, so it takes a member and not an actor. */
export async function removeLeaks(db: D1Database, memberId: string, input: unknown, now = new Date()): Promise<LeakPlace[]> {
  const key = parseKey(input);
  const at = now.toISOString();
  const clean = (table: string, columns: Columns) =>
    db
      .prepare(
        `UPDATE ${table} SET ${Object.keys(columns).map((column) => `${column} = replace(${column}, ?1, '${REMOVED}')`).join(", ")},
          redacted_at = ?2, redacted_by = ?3, revision = revision + 1
        WHERE ${holdsKey(columns)}`,
      )
      .bind(key, at, memberId);
  const cleaned = (column: string, table: string) =>
    `(SELECT ${column} FROM ${table} WHERE redacted_at = ?2 AND redacted_by = ?3)`;

  const results = await db.batch([
    ...searches(db, memberId, key),
    clean("handoffs", HANDOFF),
    clean("decisions", DECISION),
    clean("known_issues", KNOWN_ISSUE),
    clean("updates", UPDATE),
    // Messages that show something cleaned above change too, or open pages would keep the old text in their cards.
    // Each takes its own number, because a reader who stops halfway goes on from the last number it saw.
    db
      .prepare(
        `WITH found AS MATERIALIZED (
          SELECT m.id, instr(m.body, ?1) > 0 AS holds,
            (SELECT MAX(change_order) FROM messages) + ROW_NUMBER() OVER (ORDER BY m.id) AS change
          FROM messages m
          WHERE m.deleted_at IS NULL AND (
            instr(m.body, ?1)
            OR m.id IN ${cleaned("thread_id", "decisions")} OR m.mentioned_decision_id IN ${cleaned("id", "decisions")}
            OR m.id IN ${cleaned("thread_id", "known_issues")} OR m.mentioned_known_issue_id IN ${cleaned("id", "known_issues")}
            OR m.reply_to IN (SELECT id FROM messages WHERE instr(body, ?1))
            OR m.handoff_id IN ${cleaned("id", "handoffs")} OR m.mentioned_handoff IN ${cleaned("publish_order", "handoffs")}
          )
        )
        UPDATE messages SET
          body = replace(body, ?1, '${REMOVED}'), change_order = found.change,
          redacted_at = iif(found.holds, ?2, redacted_at), redacted_by = iif(found.holds, ?3, redacted_by)
        FROM found WHERE found.id = messages.id`,
      )
      .bind(key, at, memberId),
  ]);
  return toPlaces(results);
}

function parseKey(input: unknown): string {
  const { key } = asObject(input);
  if (!isText(key)) throw new InputError(["key must be text"]);
  const text = key.trim();
  assertValid([
    ...(text.length < KEY_MIN_LENGTH ? [`key must have at least ${KEY_MIN_LENGTH} characters`] : []),
    ...(REMOVED.includes(text) ? [`key must not be ${REMOVED}`] : []),
  ]);
  return text;
}

/** Entries first, then messages. `toPlaces` reads the answers in the same order. */
function searches(db: D1Database, memberId: string, key: string): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `SELECT 'handoff' AS kind, id, publish_order AS number, repo, branch, ${countsIn(HANDOFF)} FROM handoffs
        WHERE ${holdsKey(HANDOFF)} AND (publish_order IS NOT NULL OR author_id = ?2) ORDER BY publish_order DESC`,
      )
      .bind(key, memberId),
    db
      .prepare(
        `SELECT 'decision' AS kind, id, replace(outcome, ?1, '${REMOVED}') AS title, ${countsIn(DECISION)} FROM decisions
        WHERE ${holdsKey(DECISION)} ORDER BY id DESC`,
      )
      .bind(key),
    db
      .prepare(
        `SELECT 'known-issue' AS kind, id, replace(problem, ?1, '${REMOVED}') AS title, ${countsIn(KNOWN_ISSUE)} FROM known_issues
        WHERE ${holdsKey(KNOWN_ISSUE)} ORDER BY id DESC`,
      )
      .bind(key),
    db
      .prepare(
        `SELECT 'update' AS kind, id, replace(title, ?1, '${REMOVED}') AS title, ${countsIn(UPDATE)} FROM updates
        WHERE ${holdsKey(UPDATE)} ORDER BY id DESC`,
      )
      .bind(key),
    db
      .prepare(
        `SELECT 'message' AS kind, m.id, c.name AS channel, m.thread_id AS threadId, a.name AS author, m.agent,
          ${countIn("m.body")} AS count
        FROM messages m JOIN channels c ON c.id = m.channel_id JOIN members a ON a.id = m.author_id
        WHERE instr(m.body, ?1) ORDER BY m.id DESC`,
      )
      .bind(key),
  ];
}

function toPlaces([handoffs, decisions, knownIssues, updates, messages]: D1Result[]): LeakPlace[] {
  const entries = [handoffs, decisions, knownIssues, updates].flatMap((found) => found!.results as EntryRow[]);
  return [
    ...entries.map(({ counts, ...entry }) => {
      const found = Object.entries(JSON.parse(counts) as Record<string, number | null>).filter(([, count]) => count);
      return { ...entry, fields: found.map(([name]) => name), count: found.reduce((sum, [, count]) => sum + count!, 0) };
    }),
    ...(messages!.results as LeakPlace[]),
  ];
}
