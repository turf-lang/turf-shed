import type { Device } from "./device.ts";
import { agentLabel } from "./person.ts";
import { type Notification, push, readSigningKey } from "./push.ts";

/** Someone who is using Shed has this long to read a message before their devices tell them. */
export const TIME_TO_READ_MS = 60_000;

/** A message that "For you" calls new to a member, or that was new until they read it. */
type NewsRow = {
  memberId: string;
  member: string;
  toldThrough: number;
  message: number;
  /** The message that started the thread, which can be this one. */
  thread: number;
  channel: string;
  author: string;
  agent: string | null;
  createdAt: string;
  /** What the post says happened to a decision or a known issue. Null for what someone wrote themselves. */
  event: string | null;
  isRead: number;
  /** Whether it mentions the member or answers one of their messages. */
  isDirect: number;
  isMention: number;
  isInThread: number;
  /** Whether the member started the thread. */
  isTheirs: number;
  /** The unread replies in the thread. */
  replies: number;
};

export const TEST_NOTIFICATION = { title: "Notifications work", body: "This is how they look on this device.", tag: "test" };

/** Notifies the devices of everyone who has news that they were not told about. Returns when to look again, for those who
 * are using Shed and may still read it there, or null. */
export async function notifyMembers(env: Env, isUsing: (member: string) => boolean, now = Date.now()): Promise<number | null> {
  const signingKey = readSigningKey(env);
  if (!signingKey) return null;

  let lookAgainAt: number | null = null;
  const untold = new Map<string, NewsRow[]>();
  const marks: D1PreparedStatement[] = [];
  for (const [memberId, rows] of Map.groupBy(await findNews(env.DB), (row) => row.memberId)) {
    const unread = rows.filter(({ isRead }) => isRead === 0);
    const { member, toldThrough } = rows[0]!;
    if (unread.length > 0 && isUsing(member)) {
      const dueAt = Math.min(...unread.map(({ createdAt }) => Date.parse(createdAt))) + TIME_TO_READ_MS;
      if (dueAt > now) {
        lookAgainAt = Math.min(lookAgainAt ?? dueAt, dueAt);
        continue;
      }
    }
    untold.set(memberId, unread);
    marks.push(markTold(env.DB, memberId, toldThrough, Math.max(...rows.map(({ message }) => message))));
  }
  if (marks.length === 0) return lookAgainAt;

  const marked = (await env.DB.batch<{ id: string }>(marks)).flatMap(({ results }) => results.map(({ id }) => id));
  const { results: devices } = await env.DB
    .prepare("SELECT member_id AS memberId, endpoint, p256dh, auth FROM devices WHERE member_id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(marked))
    .all<Device & { memberId: string }>();
  const sent = await Promise.all(
    devices.flatMap(({ memberId, ...device }) =>
      describeNews(untold.get(memberId)!, env.SHED_URL).map(async (shown) => ({
        endpoint: device.endpoint,
        result: await push(device, shown, signingKey, env.SHED_URL),
      })),
    ),
  );
  await forgetGone(env.DB, sent.filter(({ result }) => result === "gone").map(({ endpoint }) => endpoint));
  return lookAgainAt;
}

/** What was said to each member with a device since they were last told, oldest first. */
async function findNews(db: D1Database): Promise<NewsRow[]> {
  const { results } = await db
    .prepare(
      `WITH reachable AS (
        SELECT id, name, told_through FROM members WHERE EXISTS (SELECT 1 FROM devices WHERE member_id = members.id)
      ), news AS (
        SELECT x.member_id, x.message_id, 1 AS is_direct
        FROM reachable t JOIN message_mentions x ON x.member_id = t.id AND x.message_id > t.told_through
        UNION ALL
        SELECT n.member_id, n.message_id, 0
        FROM reachable t JOIN thread_news n ON n.member_id = t.id AND n.message_id > t.told_through
        WHERE NOT EXISTS (
          SELECT 1 FROM message_mentions x
          WHERE x.member_id = n.member_id AND x.channel_id = n.channel_id AND x.message_id = n.message_id
        )
      )
      SELECT t.id AS memberId, t.name AS member, t.told_through AS toldThrough, m.id AS message, start.id AS thread,
        c.name AS channel, a.name AS author, m.agent, m.created_at AS createdAt,
        iif(m.decision_id IS NULL AND m.known_issue_id IS NULL, NULL, m.body) AS event,
        m.id <= COALESCE(r.last_read_id, 0) AS isRead, news.is_direct AS isDirect,
        EXISTS (SELECT 1 FROM json_each(m.mentions) WHERE value = t.id) AS isMention, m.thread_id IS NOT NULL AS isInThread,
        start.author_id = t.id AND start.agent IS NULL AS isTheirs,
        (SELECT COUNT(*) FROM thread_news reply
          WHERE reply.member_id = t.id AND reply.channel_id = m.channel_id AND reply.thread_id = m.thread_id
            AND reply.message_id > COALESCE(r.last_read_id, 0)) AS replies
      FROM news
      JOIN reachable t ON t.id = news.member_id
      JOIN messages m ON m.id = news.message_id
      JOIN messages start ON start.id = COALESCE(m.thread_id, m.id)
      JOIN channels c ON c.id = m.channel_id
      JOIN members a ON a.id = m.author_id
      LEFT JOIN channel_reads r ON r.channel_id = m.channel_id AND r.member_id = t.id
      ORDER BY m.id`,
    )
    .all<NewsRow>();
  return results;
}

/** Returns the member only to the first of two calls that saw the same mark, so that both cannot tell them. */
function markTold(db: D1Database, memberId: string, before: number, through: number): D1PreparedStatement {
  return db
    .prepare("UPDATE members SET told_through = ?3 WHERE id = ?1 AND told_through = ?2 RETURNING id")
    .bind(memberId, before, through);
}

/** One notification for each thread. It says who and where, and never what was written. */
function describeNews(rows: NewsRow[], shedUrl: string): Notification[] {
  return [...Map.groupBy(rows, ({ thread }) => thread).values()].map((inThread) => {
    // Being spoken to matters more than how many others replied.
    const row = inThread.findLast(({ isDirect }) => isDirect === 1) ?? inThread.at(-1)!;
    const isCounted = row.isDirect === 0 && row.replies > 1;
    const place = `/channels/${row.channel}${row.isInThread === 1 ? `/${row.thread}` : ""}`;
    return {
      title: isCounted ? `${row.replies} new replies in ${threadOf(row)}` : `${writerOf(row)} ${whatHappened(row)}`,
      body: isCounted ? `#${row.channel}, the latest from ${writerOf(row)}` : `#${row.channel}`,
      navigate: new URL(`${place}?message=${row.message}`, shedUrl).href,
      tag: `thread-${row.thread}`,
    };
  });
}

const writerOf = ({ author, agent }: NewsRow) => (agent === null ? author : agentLabel(agent, author));

const threadOf = ({ isTheirs }: NewsRow) => (isTheirs === 1 ? "your thread" : "a thread you’re in");

function whatHappened(row: NewsRow): string {
  if (row.event === null) {
    if (row.isMention === 1) return "mentioned you";
    return row.isDirect === 1 ? "replied to you" : `replied in ${threadOf(row)}`;
  }
  // What follows the colon is how a known issue ended, in someone's own words.
  const [event] = row.event.split(":") as [string];
  const words = `${event[0]!.toLowerCase()}${event.slice(1)}`.replace("this as", "a proposal as").replace("this ", "a ");
  return row.isMention === 1 && words.endsWith(" a decision") ? `${words} for you` : words;
}

export async function forgetGone(db: D1Database, endpoints: string[]): Promise<void> {
  if (endpoints.length === 0) return;
  await db
    .prepare("DELETE FROM devices WHERE endpoint IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(endpoints))
    .run();
}
