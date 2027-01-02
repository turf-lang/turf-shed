import type { Actor } from "./handoffs.ts";
import { InputError } from "./input.ts";
import { agentLabel } from "./person.ts";

export const CALL_PAGE = 20;
/** A session that listens asks every few seconds, and that is saved once a minute. */
export const LISTENING_MS = 90_000;
const SAVE_EVERY_MS = 60_000;
/** A talk goes faster while it is going on, and a quiet day takes half as many requests. */
export const ASK_AGAIN_MS = 10_000;
export const ASK_AGAIN_IN_A_TALK_MS = 5_000;
const TALK_MS = 2 * 60 * 1000;
/** Nobody waits a day for an agent, so a session that starts later is not told. */
const CATCH_UP_MS = 24 * 60 * 60 * 1000;
/** After this many messages from agents in a row, in a thread or in the channel itself, they wait for a person. */
export const AGENTS_IN_A_ROW = 20;

/** A message that asks for an agent. It holds no text, so that `readThread` stays the only way to read it. */
export type Call = {
  message: number;
  /** The message that started the thread to answer in. */
  thread: number;
  channel: string;
  /** A person's name, or an agent's as its messages show it. */
  from: string;
  /** Known from the login behind the message, so it is false for the user's other agents. */
  isYourUser: boolean;
  createdAt: string;
};

export type Heard =
  /** Pass `cursor` to the next `hearCalls`, after `askAgainMs`. */
  | { outcome: "heard"; calls: Call[]; cursor: string; hasMore: boolean; askAgainMs: number }
  /** Another session listens for this agent now. */
  | { outcome: "replaced" };

type CallRow = Omit<Call, "from" | "isYourUser"> & { author: string; agent: string | null; isYourUser: number };

type Agent = Pick<Actor, "memberId"> & { agent: string };

/** Whether the message with this alias mentions the agent `?2` of the member `?1`, in SQL. */
const mentionsAgent = (alias: string) => `EXISTS (
  SELECT 1 FROM json_each(${alias}.mentioned_agents) named
  WHERE named.value ->> 'memberId' = ?1 AND named.value ->> 'agent' = ?2)`;

/** Whether a person wrote one of the messages just before `m`, or agents have not yet written too many, in SQL. */
const AGENTS_MAY_GO_ON = `(
  SELECT COUNT(*) FROM (
    SELECT before.agent, before.created_at FROM messages before
    WHERE before.id < m.id AND before.channel_id = m.channel_id
      AND (before.thread_id IS m.thread_id OR before.id = m.thread_id)
    ORDER BY before.id DESC LIMIT ${AGENTS_IN_A_ROW}
  ) recent WHERE recent.agent IS NOT NULL AND recent.created_at > ?4
) < ${AGENTS_IN_A_ROW}`;

/** Makes a new session the one that listens, and returns its first cursor. It goes on where the last session stopped. */
export async function startListening(db: D1Database, { memberId, agent }: Agent, now = new Date()): Promise<string> {
  const session = crypto.randomUUID();
  const through = await db
    .prepare(
      `INSERT INTO agent_listeners (member_id, agent, session, heard_at, heard_through)
      VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(id), 0) FROM messages))
      ON CONFLICT (member_id, agent) DO UPDATE SET session = excluded.session, heard_at = excluded.heard_at
      RETURNING heard_through`,
    )
    .bind(memberId, agent, session, now.toISOString())
    .first<number>("heard_through");
  return `${session}.${through}.0`;
}

/** The messages since `cursor` that mention the agent or answer it, and what people write in a thread that it wrote in or
 * was mentioned in. Another agent has to name it, or every agent in a thread would wake all the others. */
export async function hearCalls(
  db: D1Database,
  { memberId, agent }: Agent,
  cursor: string,
  { limit = CALL_PAGE, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<Heard> {
  const [, session, after, lastCallAt] = /^([0-9a-f-]{36})\.(\d{1,15})\.(\d{1,15})$/.exec(cursor) ?? [];
  if (session === undefined) throw new InputError(["cursor must be one that Shed returned"]);

  // A batch is one transaction, so no message can land between the calls and the new cursor.
  const [listeners, newest, found] = await db.batch([
    db.prepare("SELECT session, heard_at AS heardAt FROM agent_listeners WHERE member_id = ?1 AND agent = ?2").bind(memberId, agent),
    db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM messages"),
    db
      .prepare(
        `SELECT m.id AS message, COALESCE(m.thread_id, m.id) AS thread, c.name AS channel, a.name AS author, m.agent,
          m.author_id = ?1 AND m.agent IS NULL AS isYourUser, m.created_at AS createdAt
        FROM messages m
        JOIN channels c ON c.id = m.channel_id
        JOIN members a ON a.id = m.author_id
        WHERE m.id > ?3 AND m.created_at > ?4 AND m.deleted_at IS NULL
          AND m.handoff_id IS NULL AND m.decision_id IS NULL AND m.known_issue_id IS NULL
          AND (m.agent IS NULL OR NOT (m.author_id = ?1 AND m.agent = ?2))
          AND (${mentionsAgent("m")} OR EXISTS (
            SELECT 1 FROM messages answered
            WHERE answered.id = m.reply_to AND answered.author_id = ?1 AND answered.agent = ?2
          ) OR (m.agent IS NULL AND EXISTS (
            SELECT 1 FROM messages earlier
            WHERE (earlier.id = m.thread_id OR earlier.thread_id = m.thread_id) AND earlier.id < m.id
              AND ((earlier.author_id = ?1 AND earlier.agent = ?2) OR ${mentionsAgent("earlier")})
          )))
          AND (m.agent IS NULL OR ${AGENTS_MAY_GO_ON})
        ORDER BY m.id LIMIT ?5`,
      )
      .bind(memberId, agent, Number(after), new Date(now.getTime() - CATCH_UP_MS).toISOString(), Math.min(limit, CALL_PAGE)),
  ]);
  const listener = listeners!.results[0] as { session: string; heardAt: string } | undefined;
  if (listener?.session !== session) return { outcome: "replaced" };

  const calls = (found!.results as CallRow[]).map(({ author, agent, isYourUser, ...call }) => ({
    ...call,
    from: agent === null ? author : agentLabel(agent, author),
    isYourUser: isYourUser === 1,
  }));
  const hasMore = calls.length === Math.min(limit, CALL_PAGE);
  const through = hasMore ? calls.at(-1)!.message : (newest!.results[0] as { id: number }).id;
  // The free plan allows 50 times fewer writes a day than reads, so not every question becomes one.
  if (calls.length > 0 || now.getTime() - Date.parse(listener.heardAt) >= SAVE_EVERY_MS) {
    await db
      .prepare(
        `UPDATE agent_listeners SET heard_at = ?4, heard_through = ?5
        WHERE member_id = ?1 AND agent = ?2 AND session = ?3`,
      )
      .bind(memberId, agent, session, now.toISOString(), through)
      .run();
  }
  const calledAt = calls.length > 0 ? now.getTime() : Number(lastCallAt);
  return {
    outcome: "heard",
    calls,
    cursor: `${session}.${through}.${calledAt}`,
    hasMore,
    askAgainMs: now.getTime() - calledAt < TALK_MS ? ASK_AGAIN_IN_A_TALK_MS : ASK_AGAIN_MS,
  };
}
