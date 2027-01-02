import type { Actor } from "./handoffs.ts";
import { listAgents, listMembers } from "./members.ts";
import { attachImages, dropImages, hasRoomFor, type NewImage, storeImages } from "./images.ts";
import { assertValid, isBlank } from "./input.ts";
import { findMentions, findReferences, type Reference } from "./mentions.ts";
import { type Channel, type Message, MESSAGE_PAGE, PIN_LIMIT, type Reaction, type ReactionKind, REACTIONS } from "./message.ts";
import { parseChannelName, parseEdit, parseMessage, parseRange, parseReaction } from "./message-input.ts";
import { agentLabel } from "./person.ts";
import { hasEveryWord, SEARCH_LIMIT } from "./search.ts";
import { HOUR_MS } from "./tokens.ts";

export const AGENT_HOURLY_LIMIT = 30;

export type PostResult =
  | { outcome: "posted"; message: Message }
  | { outcome: "channel_not_found" }
  | { outcome: "thread_not_found" }
  | { outcome: "answered_not_found" }
  | { outcome: "no_room" }
  | { outcome: "too_many" };

export const NO_SUCH_MESSAGES = "There is no such channel, or no such thread in it";

export const POST_ERRORS: Record<Exclude<PostResult["outcome"], "posted">, string> = {
  channel_not_found: "There is no such channel",
  thread_not_found: "There is no such thread in this channel; use the id of a message that is not a reply",
  answered_not_found:
    "There is no such message to answer here; it must be in the same thread, or in the channel itself when thread is left out",
  no_room: "There is no room for more images; delete messages that have some",
  too_many: `An agent can post ${AGENT_HOURLY_LIMIT} messages an hour; wait before posting again`,
};

/** Pass `cursor` to `listChanges` to read what changes later. */
export type MessagePage = { messages: Message[]; cursor: number };

/** The state of the decision `d`, in SQL. */
export const DECISION_STATE = `
  CASE WHEN EXISTS (SELECT 1 FROM decisions newer WHERE newer.replaces = d.id AND newer.state = 'decided')
    THEN 'replaced' ELSE d.state END`;

/** The state of the handoff `h`, in SQL. */
export const HANDOFF_STATE = `
  CASE
    WHEN h.publish_order IS NULL THEN 'draft'
    WHEN EXISTS (
      SELECT 1 FROM handoffs newer
      WHERE newer.repo = h.repo AND newer.branch = h.branch AND newer.publish_order > h.publish_order
    ) THEN 'replaced'
    ELSE 'current'
  END`;

const DECISION_JSON = `json_object('id', d.id, 'outcome', d.outcome, 'state', ${DECISION_STATE})`;
const KNOWN_ISSUE_JSON = `json_object(
  'id', k.id, 'problem', k.problem, 'state', k.state, 'hasWorkaround', json(iif(k.workaround = '', 'false', 'true')))`;
/** Long enough to fill the one line it is shown in. */
const START_LENGTH = 200;
/** How many messages answer the one with this alias, in the same place. */
const answerCountOf = (alias: string) => `
  (SELECT COUNT(*) FROM messages y
    WHERE y.reply_to = ${alias}.id AND y.thread_id IS ${alias}.thread_id AND y.deleted_at IS NULL)`;
const HANDOFF_JSON = `json_object(
  'id', h.id, 'number', h.publish_order, 'repo', h.repo, 'branch', h.branch, 'next', h.next, 'state', ${HANDOFF_STATE})`;

const SELECT_MESSAGES = `
  SELECT
    m.id, c.name AS channel, m.thread_id AS threadId, a.name AS author, m.agent, m.body, m.is_only_images AS isOnlyImages,
    (SELECT json_group_array(json_object('id', i.id, 'width', i.width, 'height', i.height) ORDER BY i.place)
      FROM images i WHERE i.message_id = m.id) AS images,
    (SELECT COUNT(*) FROM messages r
      WHERE r.thread_id = COALESCE(m.thread_id, m.id) AND r.deleted_at IS NULL) AS replyCount,
    (SELECT r.created_at FROM messages r
      WHERE r.thread_id = COALESCE(m.thread_id, m.id) AND r.deleted_at IS NULL
      ORDER BY r.id DESC LIMIT 1) AS lastReplyAt,
    ${answerCountOf("m")} AS answerCount,
    m.created_at AS createdAt, m.edited_at AS editedAt, m.pinned_at AS pinnedAt, p.name AS pinnedBy,
    m.deleted_at AS deletedAt, m.redacted_at AS redactedAt, x.name AS redactedBy, m.change_order AS changeOrder,
    (SELECT ${HANDOFF_JSON} FROM handoffs h
      WHERE h.id = m.handoff_id AND h.publish_order IS NOT NULL AND m.deleted_at IS NULL) AS handoff,
    m.decision_id AS decisionId,
    (SELECT json_group_array(${DECISION_JSON} ORDER BY d.id)
      FROM decisions d WHERE d.thread_id = m.id) AS decisions,
    m.known_issue_id AS knownIssueId,
    (SELECT json_group_array(${KNOWN_ISSUE_JSON} ORDER BY k.id)
      FROM known_issues k WHERE k.thread_id = m.id) AS knownIssues,
    (SELECT ${DECISION_JSON} FROM decisions d WHERE d.id = m.mentioned_decision_id) AS mentionedDecision,
    (SELECT ${KNOWN_ISSUE_JSON} FROM known_issues k WHERE k.id = m.mentioned_known_issue_id) AS mentionedKnownIssue,
    (SELECT ${HANDOFF_JSON} FROM handoffs h WHERE h.publish_order = m.mentioned_handoff) AS mentionedHandoff,
    (SELECT json_object(
        'id', o.id, 'author', n.name, 'agent', o.agent, 'start', substr(o.body, 1, ${START_LENGTH}),
        'quote', (SELECT substr(o.body, q.start, q.length) FROM quotes q WHERE q.message_id = m.id),
        'answerCount', ${answerCountOf("o")}
      )
      FROM messages o JOIN members n ON n.id = o.author_id WHERE o.id = m.reply_to AND m.deleted_at IS NULL) AS replyTo,
    (SELECT json_group_array(n.name) FROM members n
      WHERE n.id IN (SELECT value FROM json_each(m.mentions))) AS mentions,
    (SELECT json_group_array(json_object('name', named.value ->> 'agent', 'owner', n.name))
      FROM json_each(m.mentioned_agents) named JOIN members n ON n.id = named.value ->> 'memberId') AS mentionedAgents,
    (SELECT json_group_array(json_object('kind', e.kind, 'name', n.name) ORDER BY e.created_at, n.name)
      FROM reactions e JOIN members n ON n.id = e.member_id WHERE e.message_id = m.id) AS reactions
  FROM messages m
  JOIN channels c ON c.id = m.channel_id
  JOIN members a ON a.id = m.author_id
  LEFT JOIN members p ON p.id = m.pinned_by
  LEFT JOIN members x ON x.id = m.redacted_by`;

/** For a query with a channel `c`, the member `?1` and their channel_reads row `r`. */
const IS_UNREAD = `
  m.channel_id = c.id AND m.id > COALESCE(r.last_read_id, 0) AND m.deleted_at IS NULL
  AND NOT (m.author_id = ?1 AND m.agent IS NULL)`;

const NEXT_CHANGE = "(SELECT COALESCE(MAX(change_order), 0) + 1 FROM messages)";

type JsonList = "images" | "mentions" | "mentionedAgents" | "decisions" | "knownIssues" | "reactions";
type JsonObject = "replyTo" | "handoff" | "mentionedDecision" | "mentionedKnownIssue" | "mentionedHandoff";

type MessageRow = Omit<Message, JsonList | JsonObject | "isOnlyImages"> & { isOnlyImages: number } &
  Record<JsonList, string> &
  Record<JsonObject, string | null> & { changeOrder: number };

const parseOrNull = (json: string | null) => (json === null ? null : JSON.parse(json));

function groupReactions(rows: { kind: ReactionKind; name: string }[]): Reaction[] {
  return REACTIONS.map((kind) => ({ kind, by: rows.filter((row) => row.kind === kind).map(({ name }) => name) })).filter(
    ({ by }) => by.length > 0,
  );
}

const toMessage = ({ changeOrder, ...row }: MessageRow): Message => ({
  ...row,
  images: JSON.parse(row.images),
  isOnlyImages: row.isOnlyImages === 1,
  mentions: JSON.parse(row.mentions),
  mentionedAgents: JSON.parse(row.mentionedAgents),
  decisions: JSON.parse(row.decisions),
  knownIssues: JSON.parse(row.knownIssues),
  reactions: groupReactions(JSON.parse(row.reactions)),
  replyTo: parseOrNull(row.replyTo),
  handoff: parseOrNull(row.handoff),
  mentionedDecision: parseOrNull(row.mentionedDecision),
  mentionedKnownIssue: parseOrNull(row.mentionedKnownIssue),
  mentionedHandoff: parseOrNull(row.mentionedHandoff),
});

/** SQL for the id of the channel that has the name bound to `parameter`, or had it before. */
const channelNamed = (parameter: string) => `COALESCE(
  (SELECT id FROM channels WHERE name = ${parameter}),
  (SELECT channel_id FROM earlier_channel_names WHERE name = ${parameter})
)`;

/** Returns null when another channel has the name, or had it before. */
export async function createChannel(db: D1Database, name: unknown): Promise<string | null> {
  return db
    .prepare(
      `INSERT INTO channels (name, created_at) SELECT ?1, ?2 WHERE ${channelNamed("?1")} IS NULL
      ON CONFLICT (name) DO NOTHING RETURNING name`,
    )
    .bind(parseChannelName(name), new Date().toISOString())
    .first<string>("name");
}

/** Changes the name, and keeps the old one leading to the channel. Only for a signed-in person. */
export async function renameChannel(
  db: D1Database,
  channel: string,
  name: unknown,
): Promise<{ outcome: "renamed"; name: string } | { outcome: "not_found" | "taken" }> {
  const next = parseChannelName(name);
  const id = await findChannelId(db, channel);
  if (!id) return { outcome: "not_found" };
  const renamed = await db
    .prepare(`UPDATE channels SET name = ?2 WHERE id = ?1 AND COALESCE(${channelNamed("?2")}, ?1) = ?1 RETURNING name`)
    .bind(id, next)
    .first<string>("name");
  return renamed === null ? { outcome: "taken" } : { outcome: "renamed", name: renamed };
}

export async function listChannels(db: D1Database, memberId: string): Promise<Channel[]> {
  const { results } = await db
    .prepare(
      `SELECT
        c.name,
        COALESCE((SELECT MAX(change_order) FROM messages WHERE channel_id = c.id), 0) AS cursor,
        EXISTS (SELECT 1 FROM messages m WHERE ${IS_UNREAD}) AS unread,
        COALESCE(r.last_read_id, 0) AS lastReadId,
        COALESCE((
          SELECT MAX(message_id) FROM message_mentions
          WHERE member_id = ?1 AND channel_id = c.id AND message_id > COALESCE(r.last_read_id, 0)
        ), 0) AS mentionId,
        (SELECT COUNT(*) FROM (
          SELECT 1 FROM message_mentions
          WHERE member_id = ?1 AND channel_id = c.id AND message_id > COALESCE(r.last_read_id, 0)
          LIMIT 100
        )) + (SELECT COUNT(DISTINCT thread_id) FROM (
          SELECT n.thread_id FROM thread_news n
          WHERE n.member_id = ?1 AND n.channel_id = c.id AND n.message_id > COALESCE(r.last_read_id, 0)
            AND NOT EXISTS (
              SELECT 1 FROM message_mentions x
              WHERE x.member_id = ?1 AND x.channel_id = c.id AND x.message_id = n.message_id
            )
          LIMIT 100
        )) AS newsCount,
        (SELECT json_group_array(name) FROM earlier_channel_names WHERE channel_id = c.id) AS earlierNames
      FROM channels c
      LEFT JOIN channel_reads r ON r.channel_id = c.id AND r.member_id = ?1
      ORDER BY c.id`,
    )
    .bind(memberId)
    .all<Omit<Channel, "unread" | "earlierNames"> & { unread: number; earlierNames: string }>();
  return results.map((row) => ({ ...row, unread: row.unread === 1, earlierNames: JSON.parse(row.earlierNames) }));
}

/** Reads later changes, one thread, or the newest messages, depending on the range. Returns null when the channel or
 * the thread does not exist. */
export async function readMessages(db: D1Database, channel: string, input: Record<string, unknown>) {
  const { after, before, thread } = parseRange(input);
  if (after !== undefined) return listChanges(db, channel, after);
  if (thread !== undefined) return readThread(db, channel, thread, before);
  return listMessages(db, channel, before);
}

/** The newest messages outside threads, oldest first. `before` is a message id, for reading further back.
 * Returns null when there is no such channel. */
export async function listMessages(db: D1Database, channel: string, before?: number): Promise<MessagePage | null> {
  // A batch is one transaction, so no message can land between the cursor and the page.
  const [latest, page] = await db.batch<{ cursor: number } | MessageRow>([
    db
      .prepare(
        `SELECT COALESCE((SELECT MAX(change_order) FROM messages WHERE channel_id = c.id), 0) AS cursor
        FROM channels c WHERE c.id = ${channelNamed("?1")}`,
      )
      .bind(channel),
    db
      .prepare(
        `${SELECT_MESSAGES}
        WHERE c.id = ${channelNamed("?1")} AND m.thread_id IS NULL AND (?2 IS NULL OR m.id < ?2)
        ORDER BY m.id DESC LIMIT ${MESSAGE_PAGE}`,
      )
      .bind(channel, before ?? null),
  ]);
  const found = latest!.results[0] as { cursor: number } | undefined;
  return found ? { messages: (page!.results as MessageRow[]).reverse().map(toMessage), cursor: found.cursor } : null;
}

/** Messages and replies posted, edited, pinned, reacted to or deleted after the cursor, in the order that happened. A full
 * page may have more after it. Returns null when there is no such channel. */
export async function listChanges(db: D1Database, channel: string, after: number): Promise<MessagePage | null> {
  if (!(await findChannelId(db, channel))) return null;
  const { results } = await db
    .prepare(
      `${SELECT_MESSAGES}
      WHERE c.id = ${channelNamed("?1")} AND m.change_order > ?2
      ORDER BY m.change_order LIMIT ${MESSAGE_PAGE}`,
    )
    .bind(channel, after)
    .all<MessageRow>();
  return { messages: results.map(toMessage), cursor: results.at(-1)?.changeOrder ?? after };
}

/** The message that started a thread and its newest replies, oldest first. Returns null unless `id` started a thread
 * or could start one. */
export async function readThread(
  db: D1Database,
  channel: string,
  id: number,
  before?: number,
): Promise<{ message: Message; replies: Message[] } | null> {
  const message = await db
    .prepare(`${SELECT_MESSAGES} WHERE c.id = ${channelNamed("?1")} AND m.id = ?2 AND m.thread_id IS NULL`)
    .bind(channel, id)
    .first<MessageRow>();
  if (!message) return null;

  const { results } = await db
    .prepare(
      `${SELECT_MESSAGES}
      WHERE m.thread_id = ?1 AND (?2 IS NULL OR m.id < ?2)
      ORDER BY m.id DESC LIMIT ${MESSAGE_PAGE}`,
    )
    .bind(id, before ?? null)
    .all<MessageRow>();
  return { message: toMessage(message), replies: results.reverse().map(toMessage) };
}

/** The newest messages that answer this one in the same place, oldest first. Returns null when there is no such message. */
export async function listAnswers(db: D1Database, id: number): Promise<Message[] | null> {
  const answered = await db
    .prepare("SELECT thread_id AS threadId FROM messages WHERE id = ?1")
    .bind(id)
    .first<{ threadId: number | null }>();
  if (!answered) return null;
  const { results } = await db
    .prepare(
      `${SELECT_MESSAGES}
      WHERE m.reply_to = ?1 AND m.thread_id IS ?2 AND m.deleted_at IS NULL
      ORDER BY m.id DESC LIMIT ${MESSAGE_PAGE}`,
    )
    .bind(id, answered.threadId)
    .all<MessageRow>();
  return results.reverse().map(toMessage);
}

export async function getMessage(db: D1Database, id: number): Promise<Message | null> {
  const row = await db.prepare(`${SELECT_MESSAGES} WHERE m.id = ?1`).bind(id).first<MessageRow>();
  return row && toMessage(row);
}

/** In no particular order. */
export async function getMessages(db: D1Database, ids: number[]): Promise<Message[]> {
  const { results } = await db
    .prepare(`${SELECT_MESSAGES} WHERE m.id IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(ids))
    .all<MessageRow>();
  return results.map(toMessage);
}

/** The newest messages and replies that hold every word. Posts that only announce a handoff, a decision or a known issue
 * are left out, and those that are only images, because their words are not anyone's. A `channelId` leaves the other channels unread. */
export async function searchMessages(db: D1Database, words: string[], channelId?: number): Promise<Message[]> {
  const { results } = await db
    .prepare(
      `${SELECT_MESSAGES}
      WHERE m.deleted_at IS NULL AND m.handoff_id IS NULL AND m.decision_id IS NULL AND m.known_issue_id IS NULL
        AND m.is_only_images = 0
        ${channelId === undefined ? "" : "AND m.channel_id = ?2"}
        AND ${hasEveryWord("m.body", "?1")}
      ORDER BY m.id DESC LIMIT ${SEARCH_LIMIT}`,
    )
    .bind(JSON.stringify(words), ...(channelId === undefined ? [] : [channelId]))
    .all<MessageRow>();
  return results.map(toMessage);
}

export async function postMessage(
  db: D1Database,
  actor: Actor,
  channel: string,
  input: unknown,
  attached: { bucket: R2Bucket; images: NewImage[] } | null = null,
): Promise<PostResult> {
  const { body, thread, replyTo, quote } = parseMessage(input, { hasImages: attached !== null });
  const channelId = await findChannelId(db, channel);
  if (!channelId) return { outcome: "channel_not_found" };
  if (thread !== undefined && !(await startsThread(db, channelId, thread))) return { outcome: "thread_not_found" };
  if (replyTo !== undefined && !(await canAnswer(db, channelId, thread ?? null, replyTo))) return { outcome: "answered_not_found" };
  if (quote !== undefined) await assertQuoted(db, replyTo!, quote);

  const reference = await referenceIn(db, body);
  const mentioned = await mentionedIn(db, body);
  const post = { channelId, threadId: thread ?? null, replyTo, quote, body, ...mentioned, reference, at: new Date() };
  if (attached) return postWithImages(db, actor, post, attached.bucket, attached.images);
  const [inserted] = await db.batch<{ id: number }>([
    insertMessage(db, actor, post),
    ...attachQuote(db, actor, post),
    ...(actor.agent === null ? [skipOwnMessage(db, actor.memberId)] : []),
  ]);
  const id = inserted!.results[0]?.id;
  if (id === undefined) return { outcome: "too_many" };

  return { outcome: "posted", message: (await getMessage(db, id))! };
}

/** Only for a person, whose messages have no limit that could leave the images without one. */
async function postWithImages(
  db: D1Database,
  actor: Actor,
  post: NewMessage,
  bucket: R2Bucket,
  images: NewImage[],
): Promise<PostResult> {
  if (!(await hasRoomFor(db, images))) return { outcome: "no_room" };
  const isOnlyImages = isBlank(post.body);
  const body = isOnlyImages ? (images.length === 1 ? "Image" : `${images.length} images`) : post.body;
  await storeImages(bucket, images);
  try {
    const [inserted] = await db.batch<{ id: number }>([
      insertMessage(db, actor, { ...post, body, isOnlyImages }),
      ...attachImages(db, images),
      ...attachQuote(db, actor, post),
      skipOwnMessage(db, actor.memberId),
    ]);
    return { outcome: "posted", message: (await getMessage(db, inserted!.results[0]!.id))! };
  } catch (error) {
    await dropImages(bucket, images);
    throw error;
  }
}

/** At most one of them has a number. */
type StoredReference = Record<Reference["kind"], number | null>;

const NO_REFERENCE: StoredReference = { decision: null, issue: null, handoff: null };

const REFERENCED: Record<Reference["kind"], { name: string; find: string }> = {
  decision: { name: "decision", find: "SELECT 1 FROM decisions WHERE id = ?1" },
  issue: { name: "known issue", find: "SELECT 1 FROM known_issues WHERE id = ?1" },
  handoff: { name: "handoff", find: "SELECT 1 FROM handoffs WHERE publish_order = ?1" },
};

type NewMessage = {
  channelId: number;
  threadId: number | null;
  replyTo?: number;
  quote?: string;
  body: string;
  isOnlyImages?: boolean;
  mentions: string | null;
  mentionedAgents?: string | null;
  reference?: StoredReference;
  at: Date;
};

/** What a post is about. `id` and `condition` are SQL, and both can use `?10`, which is the parameter. */
type Subject = {
  column: "decision_id" | "known_issue_id";
  id: string;
  condition: string;
  parameter: number | string | null;
};

const NO_SUBJECT: Subject = { column: "decision_id", id: "?10", condition: "TRUE", parameter: null };

/** Saves nothing when the condition is false, or when an agent has reached its limit. */
export function insertMessage(
  db: D1Database,
  actor: Actor,
  { channelId, threadId, replyTo, body, isOnlyImages = false, mentions, mentionedAgents = null, reference = NO_REFERENCE, at }: NewMessage,
  { column, id, condition, parameter }: Subject = NO_SUBJECT,
): D1PreparedStatement {
  // The limit is part of the insert, so messages sent at the same moment cannot all pass it.
  return db
    .prepare(
      `INSERT INTO messages
        (channel_id, thread_id, author_id, agent, token_id, body, created_at, mentions, ${column},
          mentioned_decision_id, mentioned_known_issue_id, mentioned_handoff, mentioned_agents, reply_to, is_only_images,
          change_order)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?9, ${id}, ?11, ?12, ?13, ?14, ?15, ?16, ${NEXT_CHANGE}
      WHERE (${condition}) AND (
        ?5 IS NULL OR (SELECT COUNT(*) FROM messages WHERE token_id = ?5 AND created_at > ?8) < ${AGENT_HOURLY_LIMIT}
      )
      RETURNING id`,
    )
    .bind(
      channelId,
      threadId,
      actor.memberId,
      actor.agent,
      actor.tokenId,
      body,
      at.toISOString(),
      new Date(at.getTime() - HOUR_MS).toISOString(),
      mentions,
      parameter,
      reference.decision,
      reference.issue,
      reference.handoff,
      mentionedAgents,
      replyTo ?? null,
      isOnlyImages ? 1 : 0,
    );
}

/** Belongs in the batch that inserts the message, which an agent's limit can refuse. Nothing is quoted when the words went
 * from the answered message in the meantime. */
function attachQuote(db: D1Database, actor: Actor, { replyTo, quote, at }: NewMessage): D1PreparedStatement[] {
  if (replyTo === undefined || quote === undefined) return [];
  return [
    db
      .prepare(
        `INSERT INTO quotes (message_id, start, length)
        SELECT m.id, instr(o.body, ?1), length(?1)
        FROM messages m JOIN messages o ON o.id = m.reply_to
        WHERE m.id = (SELECT MAX(id) FROM messages) AND m.reply_to = ?2 AND m.author_id = ?3 AND m.token_id IS ?4
          AND m.created_at = ?5 AND instr(o.body, ?1)`,
      )
      .bind(quote, replyTo, actor.memberId, actor.tokenId, at.toISOString()),
  ];
}

/** Belongs in the batch that deletes a message at `at`, after the deletion. It gives the message that the deleted one
 * answered the next number, so that open pages count its answers again. */
function showAnswerGone(db: D1Database, id: number, at: string): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE messages SET change_order = ${NEXT_CHANGE}
      WHERE deleted_at IS NULL AND id = (SELECT reply_to FROM messages WHERE id = ?1 AND deleted_at = ?2)`,
    )
    .bind(id, at);
}

/** Belongs in the batch that edits or deletes a message at `at`. It gives the replies to it the next numbers, so that open
 * pages stop showing the old text above them. It does nothing when that batch did not change the message. */
function showAnsweredChanged(db: D1Database, id: number, at: string): D1PreparedStatement {
  return db
    .prepare(
      `WITH found AS MATERIALIZED (
        SELECT id, (SELECT MAX(change_order) FROM messages) + ROW_NUMBER() OVER (ORDER BY id) AS change
        FROM messages WHERE reply_to = ?1 AND deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM messages WHERE id = ?1 AND (edited_at = ?2 OR deleted_at = ?2))
      )
      UPDATE messages SET change_order = found.change FROM found WHERE found.id = messages.id`,
    )
    .bind(id, at);
}

/** Belongs in the batch that changes a decision or a known issue at `at`. It gives the message that started the thread the
 * next number, so that open pages read it again. It does nothing when that batch changed none that the thread shows. */
export function showThreadChanged(db: D1Database, threadId: number, at: Date): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE messages SET change_order = ${NEXT_CHANGE}
      WHERE id = ?1 AND deleted_at IS NULL AND (EXISTS (
        SELECT 1 FROM decisions d
        WHERE ?2 IN (d.created_at, d.edited_at, d.settled_at)
          AND (d.thread_id = ?1 OR d.replaces IN (SELECT id FROM decisions WHERE thread_id = ?1))
      ) OR EXISTS (
        SELECT 1 FROM known_issues k WHERE k.thread_id = ?1 AND ?2 IN (k.created_at, k.edited_at, k.state_at)
      ))`,
    )
    .bind(threadId, at.toISOString());
}

/** Belongs in the batch that publishes the handoff at `publishedAt`. It posts nothing when that batch did not publish it,
 * or when no channel has been chosen for handoffs. */
export function announceHandoff(
  db: D1Database,
  memberId: string,
  handoffId: string,
  publishedAt: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO messages (channel_id, author_id, handoff_id, body, created_at, change_order)
      SELECT chosen.channel_id, h.author_id, h.id, 'Published a handoff', h.published_at, ${NEXT_CHANGE}
      FROM handoffs h JOIN handoff_channel chosen
      WHERE h.id = ?1 AND h.author_id = ?2 AND h.published_at = ?3
        AND NOT EXISTS (SELECT 1 FROM messages WHERE handoff_id = h.id)`,
    )
    .bind(handoffId, memberId, publishedAt);
}

/** Belongs at the end of a batch in which a member posts. It moves their read mark past that message, unless something
 * unread comes before it. Otherwise `listChannels` would step over all their own messages each time. */
export function skipOwnMessage(db: D1Database, memberId: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO channel_reads (member_id, channel_id, last_read_id)
      SELECT ?1, c.id, own.id
      FROM messages own
      JOIN channels c ON c.id = own.channel_id
      LEFT JOIN channel_reads r ON r.channel_id = c.id AND r.member_id = ?1
      WHERE own.id = (SELECT MAX(id) FROM messages) AND own.author_id = ?1 AND own.agent IS NULL
        AND NOT EXISTS (SELECT 1 FROM messages m WHERE ${IS_UNREAD})
      ON CONFLICT (member_id, channel_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`,
    )
    .bind(memberId);
}

/** Replaces the text and keeps no copy of the old one. Returns null unless the member typed the message themselves. */
export async function editMessage(db: D1Database, memberId: string, id: number, input: unknown): Promise<Message | null> {
  const body = parseEdit(input);
  const { decision, issue, handoff } = await referenceIn(db, body);
  const { mentions, mentionedAgents } = await mentionedIn(db, body);
  const at = new Date().toISOString();
  const edit = db
    .prepare(
      `UPDATE messages SET body = ?3, is_only_images = 0, edited_at = ?4, mentions = ?5, mentioned_decision_id = ?6,
        mentioned_known_issue_id = ?7, mentioned_handoff = ?8, mentioned_agents = ?9, change_order = ${NEXT_CHANGE}
      WHERE id = ?1 AND author_id = ?2 AND agent IS NULL AND handoff_id IS NULL
        AND decision_id IS NULL AND known_issue_id IS NULL AND deleted_at IS NULL`,
    )
    .bind(id, memberId, body, at, mentions, decision, issue, handoff, mentionedAgents);
  const [edited] = await db.batch([edit, showAnsweredChanged(db, id, at)]);
  if (edited!.meta.changes === 0) return null;
  return getMessage(db, id);
}

export type PinResult = { outcome: "done"; message: Message } | { outcome: "not_found" } | { outcome: "too_many" };

/** Any member can pin or unpin any message. Repeating either changes nothing, and keeps who pinned it first. */
export async function setPinned(db: D1Database, memberId: string, id: number, isPinned: boolean): Promise<PinResult> {
  const change = isPinned
    ? db
        .prepare(
          `UPDATE messages SET pinned_at = ?2, pinned_by = ?3, change_order = ${NEXT_CHANGE}
          WHERE id = ?1 AND deleted_at IS NULL AND pinned_at IS NULL AND (
            SELECT COUNT(*) FROM messages other
            WHERE other.channel_id = messages.channel_id AND other.pinned_at IS NOT NULL
          ) < ${PIN_LIMIT}`,
        )
        .bind(id, new Date().toISOString(), memberId)
    : db
        .prepare(
          `UPDATE messages SET pinned_at = NULL, pinned_by = NULL, change_order = ${NEXT_CHANGE}
          WHERE id = ?1 AND pinned_at IS NOT NULL`,
        )
        .bind(id);
  await change.run();

  const message = await db
    .prepare(`${SELECT_MESSAGES} WHERE m.id = ?1 AND m.deleted_at IS NULL`)
    .bind(id)
    .first<MessageRow>();
  if (!message) return { outcome: "not_found" };
  if (isPinned && message.pinnedAt === null) return { outcome: "too_many" };
  return { outcome: "done", message: toMessage(message) };
}

/** Gives the member's only reaction to any message that is not deleted, in place of an earlier one. Only a person reacts,
 * so it takes a member and not an actor. Repeating it changes nothing. Returns null when there is no such message. */
export async function react(db: D1Database, memberId: string, id: number, input: unknown): Promise<Message | null> {
  const kind = parseReaction(input);
  return changeReaction(
    db,
    id,
    // The message changes first, because only the old reaction tells whether there is anything to change.
    showReactionChanged(db, memberId, id, "NOT EXISTS", kind),
    db
      .prepare(
        `INSERT INTO reactions (message_id, member_id, kind, created_at)
        SELECT id, ?2, ?3, ?4 FROM messages WHERE id = ?1 AND deleted_at IS NULL
        ON CONFLICT (message_id, member_id) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at
        WHERE kind <> excluded.kind`,
      )
      .bind(id, memberId, kind, new Date().toISOString()),
  );
}

/** Takes the member's reaction away, if there is one. Returns null when there is no such message. */
export async function takeReactionBack(db: D1Database, memberId: string, id: number): Promise<Message | null> {
  return changeReaction(
    db,
    id,
    showReactionChanged(db, memberId, id, "EXISTS", null),
    db.prepare("DELETE FROM reactions WHERE message_id = ?1 AND member_id = ?2").bind(id, memberId),
  );
}

/** Gives the message the next number when the member has, or has not, a reaction of this kind. Null stands for any kind. */
function showReactionChanged(
  db: D1Database,
  memberId: string,
  id: number,
  condition: "EXISTS" | "NOT EXISTS",
  kind: ReactionKind | null,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE messages SET change_order = ${NEXT_CHANGE}
      WHERE id = ?1 AND deleted_at IS NULL AND ${condition} (
        SELECT 1 FROM reactions WHERE message_id = ?1 AND member_id = ?2 AND (?3 IS NULL OR kind = ?3)
      )`,
    )
    .bind(id, memberId, kind);
}

async function changeReaction(db: D1Database, id: number, ...changes: D1PreparedStatement[]): Promise<Message | null> {
  const results = await db.batch<MessageRow>([
    ...changes,
    db.prepare(`${SELECT_MESSAGES} WHERE m.id = ?1 AND m.deleted_at IS NULL`).bind(id),
  ]);
  const row = results.at(-1)!.results[0];
  return row ? toMessage(row) : null;
}

/** The latest pin first. Returns null when there is no such channel. */
export async function listPins(db: D1Database, channel: string): Promise<Message[] | null> {
  if (!(await findChannelId(db, channel))) return null;
  const { results } = await db
    .prepare(`${SELECT_MESSAGES} WHERE c.id = ${channelNamed("?1")} AND m.pinned_at IS NOT NULL ORDER BY m.pinned_at DESC, m.id DESC`)
    .bind(channel)
    .all<MessageRow>();
  return results.map(toMessage);
}

/** Erases the text and the images, and leaves the message's place. Returns false unless the member or one of their agents
 * wrote it. */
export async function deleteMessage(db: D1Database, bucket: R2Bucket, memberId: string, id: number): Promise<boolean> {
  const { results: images } = await db
    .prepare(
      `SELECT i.id FROM images i JOIN messages m ON m.id = i.message_id
      WHERE m.id = ?1 AND m.author_id = ?2 AND m.deleted_at IS NULL`,
    )
    .bind(id, memberId)
    .all<{ id: string }>();
  // The files go first. If one failed after the message was gone, nothing would lead to it any more.
  await dropImages(bucket, images);
  const at = new Date().toISOString();
  const erase = db
    .prepare(
      `UPDATE messages SET body = '', is_only_images = 0, deleted_at = ?3, pinned_at = NULL, pinned_by = NULL, mentions = NULL,
        mentioned_decision_id = NULL, mentioned_known_issue_id = NULL, mentioned_handoff = NULL, mentioned_agents = NULL,
        change_order = ${NEXT_CHANGE}
      WHERE id = ?1 AND author_id = ?2 AND deleted_at IS NULL`,
    )
    .bind(id, memberId, at);
  const [erased] = await db.batch([erase, showAnsweredChanged(db, id, at), showAnswerGone(db, id, at)]);
  return erased!.meta.changes > 0;
}

/** Marks everything a reader had seen at `cursor` as read, and never moves the mark back. Returns false when there was
 * nothing in the channel to read. */
export async function markRead(db: D1Database, memberId: string, channel: string, cursor: number): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `INSERT INTO channel_reads (member_id, channel_id, last_read_id)
      SELECT ?1, c.id, m.id FROM channels c JOIN messages m ON m.channel_id = c.id
      WHERE c.id = ${channelNamed("?2")} AND m.change_order <= ?3
      ORDER BY m.id DESC LIMIT 1
      ON CONFLICT (member_id, channel_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`,
    )
    .bind(memberId, channel, cursor)
    .run();
  return meta.changes > 0;
}

/** What to store with a message about the members and agents it mentions. Each is null when there are none. */
async function mentionedIn(db: D1Database, body: string): Promise<Pick<NewMessage, "mentions" | "mentionedAgents">> {
  if (!body.includes("@")) return { mentions: null, mentionedAgents: null };
  const [members, agents] = await Promise.all([listMembers(db), listAgents(db)]);
  const labelled = agents.map(({ memberId, agent, owner }) => ({ memberId, agent, label: agentLabel(agent, owner) }));
  // All names are looked for together, so that a member called Claude is not found in "@Claude via alice".
  const names = [...members.map(({ name }) => name), ...labelled.map(({ label }) => label)];
  const found = new Set(findMentions(body, names).map(({ name }) => name));
  const listOrNull = (list: unknown[]) => (list.length > 0 ? JSON.stringify(list) : null);
  return {
    mentions: listOrNull(members.filter(({ name }) => found.has(name)).map(({ id }) => id)),
    mentionedAgents: listOrNull(
      labelled.filter(({ label }) => found.has(label)).map(({ memberId, agent }) => ({ memberId, agent })),
    ),
  };
}

/** Refuses a second reference and one that leads nowhere, because a link that does nothing would mislead. */
async function referenceIn(db: D1Database, body: string): Promise<StoredReference> {
  const found = new Map(findReferences(body).map((reference) => [`${reference.kind} ${reference.id}`, reference]));
  assertValid(found.size > 1 ? ["a message can mention only one decision, known issue or handoff; take the others out"] : []);
  const [reference] = found.values();
  if (!reference) return NO_REFERENCE;

  const { kind, id } = reference;
  const { name, find } = REFERENCED[kind];
  const exists = await db.prepare(find).bind(id).first();
  assertValid(exists ? [] : [`there is no ${name} ${id}`]);
  return { ...NO_REFERENCE, [kind]: id };
}

/** Takes the name a channel has, or one it had before. */
export async function findChannelId(db: D1Database, name: string): Promise<number | null> {
  return db.prepare(`SELECT ${channelNamed("?1")} AS id`).bind(name).first<number>("id");
}

export async function startsThread(db: D1Database, channelId: number, id: number): Promise<boolean> {
  const found = await db
    .prepare("SELECT 1 FROM messages WHERE id = ?1 AND channel_id = ?2 AND thread_id IS NULL")
    .bind(id, channelId)
    .first();
  return found !== null;
}

/** Whether a message in this thread, or in the channel itself when it is null, can answer the message with this id. */
async function canAnswer(db: D1Database, channelId: number, threadId: number | null, id: number): Promise<boolean> {
  const found = await db
    .prepare(
      `SELECT 1 FROM messages
      WHERE id = ?1 AND channel_id = ?2 AND deleted_at IS NULL AND (thread_id IS ?3 OR id = ?3)`,
    )
    .bind(id, channelId, threadId)
    .first();
  return found !== null;
}

/** Nobody can be quoted with words that they did not write. */
async function assertQuoted(db: D1Database, id: number, quote: string) {
  const found = await db
    .prepare("SELECT 1 FROM messages WHERE id = ?1 AND is_only_images = 0 AND instr(body, ?2)")
    .bind(id, quote)
    .first();
  assertValid(found ? [] : ["quote must be a part of the message you answer, exactly as it is written there"]);
}
