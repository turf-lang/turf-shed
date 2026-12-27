import type { Message, News } from "./message.ts";
import { getMessages } from "./messages.ts";

export const NEWS_LIMIT = 50;
/** Enough replies to find that many threads in, unless a few threads are very busy. */
const REPLIES_READ = 200;

type Row = { messageId: number; threadId: number | null; newCount: number };

/** What was said to a member, latest first: each message that mentions them or answers one of theirs, and each
 * thread they wrote in that someone else replied in, with its latest reply. What is new follows from how far they have
 * read each channel. */
export async function listNews(db: D1Database, memberId: string): Promise<News[]> {
  const [mentions, threads] = await db.batch<Row>([
    db
      .prepare(
        `SELECT x.message_id AS messageId, NULL AS threadId, x.message_id > COALESCE(r.last_read_id, 0) AS newCount
        FROM message_mentions x
        LEFT JOIN channel_reads r ON r.channel_id = x.channel_id AND r.member_id = ?1
        WHERE x.member_id = ?1
        ORDER BY x.message_id DESC LIMIT ${NEWS_LIMIT}`,
      )
      .bind(memberId),
    db
      .prepare(
        `WITH recent AS (
          SELECT * FROM thread_news WHERE member_id = ?1 ORDER BY message_id DESC LIMIT ${REPLIES_READ}
        )
        SELECT MAX(n.message_id) AS messageId, n.thread_id AS threadId,
          SUM(n.message_id > COALESCE(r.last_read_id, 0)) AS newCount
        FROM recent n
        LEFT JOIN channel_reads r ON r.channel_id = n.channel_id AND r.member_id = ?1
        WHERE NOT EXISTS (
          SELECT 1 FROM message_mentions x
          WHERE x.member_id = ?1 AND x.channel_id = n.channel_id AND x.message_id = n.message_id
        )
        GROUP BY n.thread_id
        ORDER BY messageId DESC LIMIT ${NEWS_LIMIT}`,
      )
      .bind(memberId),
  ]);
  const rows = [...mentions!.results, ...threads!.results]
    .sort((a, b) => b.messageId - a.messageId)
    .slice(0, NEWS_LIMIT);
  const ids = rows.flatMap(({ messageId, threadId }) => (threadId === null ? [messageId] : [messageId, threadId]));
  const [found, subjects] = await Promise.all([getMessages(db, ids), findSubjects(db, ids)]);
  const messages = new Map(found.map((message): [number, Message] => [message.id, message]));
  return rows.flatMap(({ messageId, threadId, newCount }) => {
    const message = messages.get(messageId);
    const start = threadId === null ? null : (messages.get(threadId) ?? null);
    return message ? [{ message, subject: subjects.get(messageId) ?? null, start, newCount }] : [];
  });
}

async function findSubjects(db: D1Database, ids: number[]): Promise<Map<number, string>> {
  const { results } = await db
    .prepare(
      `SELECT m.id, COALESCE(d.outcome, k.problem) AS subject
      FROM messages m
      LEFT JOIN decisions d ON d.id = m.decision_id
      LEFT JOIN known_issues k ON k.id = m.known_issue_id
      WHERE m.id IN (SELECT value FROM json_each(?1)) AND subject IS NOT NULL`,
    )
    .bind(JSON.stringify(ids))
    .all<{ id: number; subject: string }>();
  return new Map(results.map(({ id, subject }) => [id, subject]));
}
