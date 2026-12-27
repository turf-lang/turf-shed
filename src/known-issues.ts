import type { Actor } from "./handoffs.ts";
import { type KnownIssue, KNOWN_ISSUE_LIST_LIMIT, type KnownIssueState } from "./known-issue.ts";
import { type KnownIssueFilter, parseEnding, parseKnownIssue, parseKnownIssueChanges } from "./known-issue-input.ts";
import {
  findChannelId,
  insertMessage,
  POST_ERRORS,
  type PostResult,
  showThreadChanged,
  skipOwnMessage,
  startsThread,
} from "./messages.ts";
import { hasEveryWord } from "./search.ts";
import { countChange } from "./tokens.ts";

type Saved = { outcome: "saved"; knownIssue: KnownIssue };

/** Another known issue already names the same GitHub issue, and `separate` was not set. */
type Duplicate = { outcome: "duplicate"; knownIssue: KnownIssue };

export type AddResult = Saved | Duplicate | Exclude<PostResult, { outcome: "posted" }>;

export type ChangeKnownIssueResult =
  | Saved
  | Duplicate
  | { outcome: "not_found" }
  | { outcome: "closed"; knownIssue: KnownIssue }
  /** It has changed since it was read. */
  | { outcome: "changed"; knownIssue: KnownIssue };

export type TurnResult =
  | Saved
  | { outcome: "not_found" }
  /** Someone else closed or reopened it first. */
  | { outcome: "already_done"; knownIssue: KnownIssue };

const DUPLICATE =
  "Another known issue already names this GitHub issue; use that one, or set separate to true if yours is a different problem";

export const ADD_ERRORS: Record<Exclude<AddResult["outcome"], "saved">, string> = { ...POST_ERRORS, duplicate: DUPLICATE };

export const CHANGE_KNOWN_ISSUE_ERRORS: Record<Exclude<ChangeKnownIssueResult["outcome"], "saved">, string> = {
  duplicate: DUPLICATE,
  not_found: "There is no such known issue that you can change",
  closed: "This known issue is closed; a signed-in person has to reopen it before it can change",
  changed: "The known issue has changed since you read it; read it again before you change it",
};

const SELECT_KNOWN_ISSUES = `
  SELECT
    k.id, k.repo, k.github, k.problem, k.symptoms, k.workaround, k.state, k.ending, a.name AS author, k.agent,
    c.name AS channel, k.thread_id AS threadId, k.revision,
    k.created_at AS createdAt, k.edited_at AS editedAt, e.name AS editedBy, k.edited_agent AS editedAgent,
    k.state_at AS stateAt, s.name AS stateBy, k.redacted_at AS redactedAt, x.name AS redactedBy
  FROM known_issues k
  JOIN members a ON a.id = k.author_id
  JOIN messages m ON m.id = k.thread_id
  JOIN channels c ON c.id = m.channel_id
  LEFT JOIN members e ON e.id = k.edited_by
  LEFT JOIN members s ON s.id = k.state_by
  LEFT JOIN members x ON x.id = k.redacted_by`;

const NEXT_ID = "(SELECT COALESCE(MAX(id), 0) + 1 FROM known_issues)";

export async function getKnownIssue(db: D1Database, id: number): Promise<KnownIssue | null> {
  return db.prepare(`${SELECT_KNOWN_ISSUES} WHERE k.id = ?1`).bind(id).first<KnownIssue>();
}

/** Those that hold every word, in any of their text or their number. The newest open ones come first, then the latest closed. */
export async function listKnownIssues(
  db: D1Database,
  { states, repo, words = [] }: KnownIssueFilter,
  limit = KNOWN_ISSUE_LIST_LIMIT,
): Promise<KnownIssue[]> {
  const text = `'known issue ' || k.id || ' ' || k.repo || ' ' || COALESCE(k.github, '') || ' ' || k.problem || ' '
    || k.symptoms || ' ' || k.workaround || ' ' || COALESCE(k.ending, '')`;
  const { results } = await db
    .prepare(
      `${SELECT_KNOWN_ISSUES}
      WHERE k.state IN (SELECT value FROM json_each(?1)) AND (?2 IS NULL OR k.repo = ?2) AND ${hasEveryWord(text, "?3")}
      ORDER BY k.state = 'open' DESC, CASE k.state WHEN 'closed' THEN k.state_at END DESC, k.id DESC LIMIT ?4`,
    )
    .bind(JSON.stringify(states), repo ?? null, JSON.stringify(words), limit)
    .all<KnownIssue>();
  return results;
}

/** Starts a thread in the channel, unless the input names one. */
export async function addKnownIssue(db: D1Database, actor: Actor, channel: string, input: unknown): Promise<AddResult> {
  const { repo, problem, symptoms = "", workaround = "", github = null, separate = false, thread } = parseKnownIssue(input);
  const channelId = await findChannelId(db, channel);
  if (!channelId) return { outcome: "channel_not_found" };
  if (thread !== undefined && !(await startsThread(db, channelId, thread))) return { outcome: "thread_not_found" };

  const at = new Date();
  const unique = separate ? null : github;
  const post = { channelId, threadId: thread ?? null, body: "Added a known issue", mentions: null, at };
  const results = await db.batch<{ id: number }>([
    insertMessage(db, actor, post, {
      column: "known_issue_id",
      id: NEXT_ID,
      condition: "NOT EXISTS (SELECT 1 FROM known_issues WHERE github = ?10)",
      parameter: unique,
    }),
    // Saves nothing when the post above was refused, because then no message is waiting for this id.
    db
      .prepare(
        `INSERT INTO known_issues
          (id, thread_id, author_id, agent, repo, github, problem, symptoms, workaround, created_at)
        SELECT known_issue_id, COALESCE(thread_id, id), author_id, agent, ?1, ?2, ?3, ?4, ?5, created_at
        FROM messages WHERE known_issue_id = ${NEXT_ID}
        RETURNING id`,
      )
      .bind(repo, github, problem, symptoms, workaround),
    ...(thread === undefined ? [] : [showThreadChanged(db, thread, at)]),
    ...(actor.agent === null ? [skipOwnMessage(db, actor.memberId)] : []),
  ]);

  const id = results[1]!.results[0]?.id;
  if (id !== undefined) return { outcome: "saved", knownIssue: (await getKnownIssue(db, id))! };
  const existing = await findByGithub(db, unique);
  return existing ? { outcome: "duplicate", knownIssue: existing } : { outcome: "too_many" };
}

/** A person can change any open one, and an agent only its own member's. */
export async function changeKnownIssue(
  db: D1Database,
  actor: Actor,
  id: number,
  input: unknown,
): Promise<ChangeKnownIssueResult> {
  const { revision, repo, problem, symptoms, workaround, github, separate = false } = parseKnownIssueChanges(input);
  await countChange(db, actor);
  const before = await getKnownIssue(db, id);
  if (!before) return { outcome: "not_found" };

  const at = new Date();
  const unique = separate ? null : (github ?? null);
  const [saved] = await db.batch([
    db
      .prepare(
        `UPDATE known_issues SET
          repo = COALESCE(?5, repo), problem = COALESCE(?6, problem), symptoms = COALESCE(?7, symptoms),
          workaround = COALESCE(?8, workaround), github = CASE WHEN ?9 THEN ?10 ELSE github END,
          edited_at = ?11, edited_by = ?2, edited_agent = ?3, revision = revision + 1
        WHERE id = ?1 AND state = 'open' AND revision = ?4 AND (?3 IS NULL OR author_id = ?2)
          AND (github IS ?12 OR NOT EXISTS (SELECT 1 FROM known_issues other WHERE other.github = ?12))`,
      )
      .bind(
        id,
        actor.memberId,
        actor.agent,
        revision,
        repo ?? null,
        problem ?? null,
        symptoms ?? null,
        workaround ?? null,
        Number(github !== undefined),
        github ?? null,
        at.toISOString(),
        unique,
      ),
    showThreadChanged(db, before.threadId, at),
  ]);

  const knownIssue = (await getKnownIssue(db, id))!;
  if (saved!.meta.changes > 0) return { outcome: "saved", knownIssue };
  if (knownIssue.state === "closed") return { outcome: "closed", knownIssue };
  if (knownIssue.revision !== revision) return { outcome: "changed", knownIssue };
  const existing = await findByGithub(db, unique, id);
  const mayChange = actor.agent === null || (await isAuthor(db, actor.memberId, id));
  return existing && mayChange ? { outcome: "duplicate", knownIssue: existing } : { outcome: "not_found" };
}

/** Only a signed-in person may do this, so it takes a member and not an actor. */
export async function closeKnownIssue(db: D1Database, memberId: string, id: number, input: unknown): Promise<TurnResult> {
  return turn(db, memberId, id, "closed", parseEnding(input));
}

/** Only a signed-in person may do this, so it takes a member and not an actor. */
export async function reopenKnownIssue(db: D1Database, memberId: string, id: number): Promise<TurnResult> {
  return turn(db, memberId, id, "open", null);
}

async function turn(
  db: D1Database,
  memberId: string,
  id: number,
  state: KnownIssueState,
  ending: string | null,
): Promise<TurnResult> {
  const before = await getKnownIssue(db, id);
  if (!before) return { outcome: "not_found" };

  const at = new Date();
  const post = {
    channelId: (await findChannelId(db, before.channel))!,
    threadId: before.threadId,
    body: ending === null ? "Reopened this known issue" : `Closed this known issue: ${ending}`,
    mentions: null,
    at,
  };
  const [turned] = await db.batch([
    db
      .prepare("UPDATE known_issues SET state = ?3, ending = ?4, state_at = ?5, state_by = ?2 WHERE id = ?1 AND state <> ?3")
      .bind(id, memberId, state, ending, at.toISOString()),
    insertMessage(db, { memberId, agent: null, tokenId: null }, post, {
      column: "known_issue_id",
      id: "?10",
      condition: `EXISTS (
          SELECT 1 FROM known_issues WHERE id = ?10 AND state = '${state}' AND state_at = ?7 AND state_by = ?3
        ) AND NOT EXISTS (SELECT 1 FROM messages WHERE known_issue_id = ?10 AND created_at = ?7 AND body = ?6)`,
      parameter: id,
    }),
    showThreadChanged(db, before.threadId, at),
    skipOwnMessage(db, memberId),
  ]);

  const knownIssue = (await getKnownIssue(db, id))!;
  return { outcome: turned!.meta.changes > 0 ? "saved" : "already_done", knownIssue };
}

/** An open one before a closed one, because that is the one to join. */
async function findByGithub(db: D1Database, github: string | null, except = 0): Promise<KnownIssue | null> {
  return db
    .prepare(`${SELECT_KNOWN_ISSUES} WHERE k.github = ?1 AND k.id <> ?2 ORDER BY k.state = 'open' DESC, k.id DESC LIMIT 1`)
    .bind(github, except)
    .first<KnownIssue>();
}

async function isAuthor(db: D1Database, memberId: string, id: number): Promise<boolean> {
  const found = await db.prepare("SELECT 1 FROM known_issues WHERE id = ?1 AND author_id = ?2").bind(id, memberId).first();
  return found !== null;
}
