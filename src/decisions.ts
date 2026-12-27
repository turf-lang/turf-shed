import { type Decision, DECISION_LIST_LIMIT, type DecisionState } from "./decision.ts";
import { parseProposal, parseProposalChanges } from "./decision-input.ts";
import type { Actor } from "./handoffs.ts";
import { InputError } from "./input.ts";
import { listMembers } from "./members.ts";
import {
  DECISION_STATE,
  findChannelId,
  insertMessage,
  type PostResult,
  showThreadChanged,
  skipOwnMessage,
  startsThread,
} from "./messages.ts";
import { hasEveryWord } from "./search.ts";
import { countChange } from "./tokens.ts";

export type ProposeResult = { outcome: "saved"; decision: Decision } | Exclude<PostResult, { outcome: "posted" }>;

type Refusal =
  | { outcome: "not_found" }
  /** Someone decided or dropped it first. */
  | { outcome: "already_settled"; decision: Decision }
  /** The proposal has changed since it was read. */
  | { outcome: "changed"; decision: Decision };

export type ChangeResult = { outcome: "saved"; decision: Decision } | Refusal;

export type SettleResult =
  | { outcome: "settled"; decision: Decision }
  /** Another decision replaced the same one first. */
  | { outcome: "conflict"; current: Decision }
  | Refusal;

export const CHANGE_ERRORS: Record<Refusal["outcome"], string> = {
  not_found: "There is no such proposal that you can change",
  already_settled: "This was already decided or dropped, so it cannot change; propose a new decision instead",
  changed: "The proposal has changed since you read it; read it again before you change it",
};

type DecisionRow = Omit<Decision, "replaces" | "replacedBy"> & {
  replacesId: number | null;
  replacesOutcome: string;
  replacesOwner: string;
  replacesSettledAt: string;
  replacedById: number | null;
  replacedByOutcome: string;
  replacedByOwner: string;
  replacedBySettledAt: string;
};

const SELECT_DECISIONS = `
  SELECT
    d.id, d.outcome, d.reason, o.name AS owner, a.name AS author, d.agent,
    ${DECISION_STATE} AS state,
    older.id AS replacesId, older.outcome AS replacesOutcome, older_owner.name AS replacesOwner,
    older.settled_at AS replacesSettledAt,
    newer.id AS replacedById, newer.outcome AS replacedByOutcome, newer_owner.name AS replacedByOwner,
    newer.settled_at AS replacedBySettledAt,
    c.name AS channel, d.thread_id AS threadId, d.revision,
    d.created_at AS createdAt, d.edited_at AS editedAt, e.name AS editedBy, d.edited_agent AS editedAgent,
    d.settled_at AS settledAt, s.name AS settledBy, d.redacted_at AS redactedAt, x.name AS redactedBy
  FROM decisions d
  JOIN members o ON o.id = d.owner_id
  JOIN members a ON a.id = d.author_id
  JOIN messages m ON m.id = d.thread_id
  JOIN channels c ON c.id = m.channel_id
  LEFT JOIN members e ON e.id = d.edited_by
  LEFT JOIN members s ON s.id = d.settled_by
  LEFT JOIN members x ON x.id = d.redacted_by
  LEFT JOIN decisions older ON older.id = d.replaces
  LEFT JOIN members older_owner ON older_owner.id = older.owner_id
  LEFT JOIN decisions newer ON newer.replaces = d.id AND newer.state = 'decided'
  LEFT JOIN members newer_owner ON newer_owner.id = newer.owner_id`;

/** True when a decision can still be replaced, or when there is none to replace. `id` is SQL, and can name a column of the
 * `decisions` row around it. */
const canReplace = (id: string) => `(${id} IS NULL OR (
  EXISTS (SELECT 1 FROM decisions other WHERE other.id = ${id} AND other.state = 'decided')
  AND NOT EXISTS (SELECT 1 FROM decisions other WHERE other.replaces = ${id} AND other.state = 'decided')
))`;

const NEXT_ID = "(SELECT COALESCE(MAX(id), 0) + 1 FROM decisions)";

function toDecision(row: DecisionRow): Decision {
  const {
    replacesId, replacesOutcome, replacesOwner, replacesSettledAt,
    replacedById, replacedByOutcome, replacedByOwner, replacedBySettledAt,
    ...decision
  } = row;
  return {
    ...decision,
    replaces:
      replacesId === null
        ? null
        : { id: replacesId, outcome: replacesOutcome, owner: replacesOwner, settledAt: replacesSettledAt },
    replacedBy:
      replacedById === null
        ? null
        : { id: replacedById, outcome: replacedByOutcome, owner: replacedByOwner, settledAt: replacedBySettledAt },
  };
}

export async function getDecision(db: D1Database, id: number): Promise<Decision | null> {
  const row = await db.prepare(`${SELECT_DECISIONS} WHERE d.id = ?1`).bind(id).first<DecisionRow>();
  return row && toDecision(row);
}

/** Those that hold every word, in the outcome or the reason. Proposals come first, then the latest settled.
 * A word can also be a decision's number. */
export async function listDecisions(
  db: D1Database,
  states: readonly DecisionState[],
  words: string[] = [],
  limit = DECISION_LIST_LIMIT,
): Promise<Decision[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (${SELECT_DECISIONS}) WHERE state IN (SELECT value FROM json_each(?1))
        AND ${hasEveryWord("'decision ' || id || ' ' || outcome || ' ' || reason", "?2")}
      ORDER BY state = 'proposed' DESC, settledAt DESC, id DESC LIMIT ?3`,
    )
    .bind(JSON.stringify(states), JSON.stringify(words), limit)
    .all<DecisionRow>();
  return results.map(toDecision);
}

/** How many open proposals wait for the member who owns them. */
export async function countProposals(db: D1Database, memberId: string): Promise<number> {
  const count = await db
    .prepare("SELECT COUNT(*) AS count FROM decisions WHERE owner_id = ?1 AND state = 'proposed'")
    .bind(memberId)
    .first<number>("count");
  return count!;
}

/** Starts a thread in the channel, unless the input names one. The owner is the actor's member, unless it names one. */
export async function proposeDecision(
  db: D1Database,
  actor: Actor,
  channel: string,
  input: unknown,
): Promise<ProposeResult> {
  return create(db, actor, channel, input, "proposed");
}

/** For what the team has already agreed: proposes and decides in one step. */
export async function recordDecision(
  db: D1Database,
  memberId: string,
  channel: string,
  input: unknown,
): Promise<ProposeResult> {
  return create(db, { memberId, agent: null, tokenId: null }, channel, input, "decided");
}

async function create(
  db: D1Database,
  actor: Actor,
  channel: string,
  input: unknown,
  state: "proposed" | "decided",
): Promise<ProposeResult> {
  const { outcome, reason, owner, replaces = null, thread } = parseProposal(input);
  const ownerId = owner === undefined ? actor.memberId : await findOwner(db, owner);
  const channelId = await findChannelId(db, channel);
  if (!channelId) return { outcome: "channel_not_found" };
  if (thread !== undefined && !(await startsThread(db, channelId, thread))) return { outcome: "thread_not_found" };

  const at = new Date();
  const settled = state === "decided" ? [at.toISOString(), actor.memberId] : [null, null];
  const post = {
    channelId,
    threadId: thread ?? null,
    body: state === "decided" ? "Recorded a decision" : "Proposed a decision",
    mentions: mentionOwner(actor, ownerId),
    at,
  };
  const results = await db.batch<{ id: number }>([
    insertMessage(db, actor, post, { column: "decision_id", id: NEXT_ID, condition: canReplace("?10"), parameter: replaces }),
    // Saves nothing when the post above was refused, because then no message is waiting for this id.
    db
      .prepare(
        `INSERT INTO decisions
          (id, thread_id, author_id, agent, owner_id, outcome, reason, replaces, state, created_at, settled_at, settled_by)
        SELECT decision_id, COALESCE(thread_id, id), author_id, agent, ?1, ?2, ?3, ?4, ?5, created_at, ?6, ?7
        FROM messages WHERE decision_id = ${NEXT_ID}
        RETURNING id`,
      )
      .bind(ownerId, outcome, reason, replaces, state, ...settled),
    ...(await threadsToShow(db, thread, state === "decided" ? replaces : null)).map((id) => showThreadChanged(db, id, at)),
    ...(actor.agent === null ? [skipOwnMessage(db, actor.memberId)] : []),
  ]);

  const id = results[1]!.results[0]?.id;
  if (id !== undefined) return { outcome: "saved", decision: (await getDecision(db, id))! };
  await assertReplaceable(db, replaces);
  return { outcome: "too_many" };
}

/** A person can change any proposal, and an agent only its own member's. */
export async function changeProposal(db: D1Database, actor: Actor, id: number, input: unknown): Promise<ChangeResult> {
  const { revision, outcome, reason, owner, replaces } = parseProposalChanges(input);
  await countChange(db, actor);
  const ownerId = owner === undefined ? null : await findOwner(db, owner);
  if (replaces !== undefined) await assertReplaceable(db, replaces);
  const before = await getDecision(db, id);
  if (!before) return { outcome: "not_found" };

  const at = new Date();
  const [saved] = await db.batch([
    db
      .prepare(
        `UPDATE decisions SET
          outcome = COALESCE(?5, outcome), reason = COALESCE(?6, reason), owner_id = COALESCE(?7, owner_id),
          replaces = CASE WHEN ?8 THEN ?9 ELSE replaces END,
          edited_at = ?10, edited_by = ?2, edited_agent = ?3, revision = revision + 1
        WHERE id = ?1 AND state = 'proposed' AND revision = ?4 AND (?3 IS NULL OR author_id = ?2)`,
      )
      .bind(
        id,
        actor.memberId,
        actor.agent,
        revision,
        outcome ?? null,
        reason ?? null,
        ownerId,
        Number(replaces !== undefined),
        replaces ?? null,
        at.toISOString(),
      ),
    showThreadChanged(db, before.threadId, at),
  ]);

  const decision = (await getDecision(db, id))!;
  return saved!.meta.changes > 0 ? { outcome: "saved", decision } : explainRefusal(decision, revision);
}

/** Only a signed-in person may do this, so it takes a member and not an actor. `revision` is the revision they read. */
export async function settleProposal(
  db: D1Database,
  memberId: string,
  id: number,
  state: "decided" | "dropped",
  revision: number,
): Promise<SettleResult> {
  const before = await getDecision(db, id);
  if (!before) return { outcome: "not_found" };

  const actor: Actor = { memberId, agent: null, tokenId: null };
  const at = new Date();
  const post = {
    channelId: (await findChannelId(db, before.channel))!,
    threadId: before.threadId,
    body: state === "decided" ? "Marked this as decided" : "Dropped this proposal",
    mentions: mentionOwner(actor, await findOwner(db, before.owner)),
    at,
  };
  const replaced = state === "decided" ? (before.replaces?.id ?? null) : null;
  const [settled] = await db.batch([
    db
      .prepare(
        `UPDATE decisions SET state = ?3, settled_at = ?4, settled_by = ?2
        WHERE id = ?1 AND state = 'proposed' AND revision = ?5 AND (?3 = 'dropped' OR ${canReplace("decisions.replaces")})`,
      )
      .bind(id, memberId, state, at.toISOString(), revision),
    insertMessage(db, actor, post, {
      column: "decision_id",
      id: "?10",
      condition: `EXISTS (SELECT 1 FROM decisions WHERE id = ?10 AND settled_at = ?7 AND settled_by = ?3)
        AND NOT EXISTS (SELECT 1 FROM messages WHERE decision_id = ?10 AND created_at = ?7)`,
      parameter: id,
    }),
    ...(await threadsToShow(db, before.threadId, replaced)).map((thread) => showThreadChanged(db, thread, at)),
    skipOwnMessage(db, memberId),
  ]);

  const decision = (await getDecision(db, id))!;
  if (settled!.meta.changes > 0) return { outcome: "settled", decision };
  const refusal = explainRefusal(decision, revision);
  if (refusal.outcome !== "not_found") return refusal;
  const older = await getDecision(db, decision.replaces!.id);
  return { outcome: "conflict", current: (await getDecision(db, older!.replacedBy!.id))! };
}

/** `not_found` when neither its state nor its revision explains why nothing was saved. */
function explainRefusal(decision: Decision, revision: number): Refusal {
  if (decision.state !== "proposed") return { outcome: "already_settled", decision };
  return decision.revision === revision ? { outcome: "not_found" } : { outcome: "changed", decision };
}

async function findOwner(db: D1Database, name: string): Promise<string> {
  const member = (await listMembers(db)).find((one) => one.name.toLowerCase() === name.trim().toLowerCase());
  if (!member) throw new InputError(["owner must be the name of a member"]);
  return member.id;
}

async function assertReplaceable(db: D1Database, id: number | null) {
  const found = await db.prepare(`SELECT ${canReplace("?1")} AS ok`).bind(id).first<number>("ok");
  if (!found) throw new InputError(["replaces must be the id of a decision that nothing has replaced yet"]);
}

/** The owner hears about what others do, their own agents included. */
function mentionOwner(actor: Actor, ownerId: string): string | null {
  return actor.agent === null && actor.memberId === ownerId ? null : JSON.stringify([ownerId]);
}

/** The threads whose decisions now read differently: this one, and that of the decision being replaced. */
async function threadsToShow(db: D1Database, thread: number | undefined, replaced: number | null): Promise<number[]> {
  const older = replaced === null ? null : await getDecision(db, replaced);
  return [...new Set([thread, older?.threadId].filter((id) => id !== undefined))];
}
