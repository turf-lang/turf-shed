import { asObject, assertValid, findTextProblems, InputError, isText } from "./input.ts";
import { LISTENING_MS } from "./calls.ts";
import { ABOUT_LIMIT, type AgentProfile, type ChosenStatus, type Person, STATUSES } from "./person.ts";

export type Member = { id: string; name: string };

export async function listMembers(db: D1Database): Promise<Member[]> {
  return (await db.prepare("SELECT id, name FROM members ORDER BY name").all<Member>()).results;
}

export type MentionableAgent = { memberId: string; agent: string; owner: string };

/** The agents with a token that works. */
export async function listAgents(db: D1Database, now = new Date()): Promise<MentionableAgent[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT t.member_id AS memberId, t.agent, m.name AS owner
      FROM tokens t JOIN members m ON m.id = t.member_id
      WHERE t.revoked_at IS NULL AND t.expires_at > ?1`,
    )
    .bind(now.toISOString())
    .all<MentionableAgent>();
  return results;
}

export async function findMemberByEmail(db: D1Database, email: string): Promise<Member | null> {
  return db.prepare("SELECT id, name FROM members WHERE email = ?1").bind(email).first<Member>();
}

/** Every member's profile, in the order they joined, so that a member keeps their place when others join. */
export async function listPeople(db: D1Database, now = new Date()): Promise<Person[]> {
  const [members, agents] = await db.batch([
    db.prepare("SELECT id, name, about, created_at AS joinedAt, status, status_at AS statusAt FROM members ORDER BY created_at, id"),
    db
      .prepare(
        `SELECT t.member_id AS memberId, t.agent AS name,
          MAX((SELECT MAX(created_at) FROM messages WHERE token_id = t.id)) AS lastPostAt,
          MAX(t.revoked_at IS NULL AND t.expires_at > ?1) AS isActive,
          EXISTS (
            SELECT 1 FROM agent_listeners l WHERE l.member_id = t.member_id AND l.agent = t.agent AND l.heard_at > ?2
          ) AS isListening
        FROM tokens t GROUP BY t.member_id, t.agent ORDER BY t.agent`,
      )
      .bind(now.toISOString(), new Date(now.getTime() - LISTENING_MS).toISOString()),
  ]);
  const byMember = Map.groupBy(
    agents!.results as (Omit<AgentProfile, "isActive" | "isListening"> & { memberId: string; isActive: number; isListening: number })[],
    ({ memberId }) => memberId,
  );
  return (members!.results as (Omit<Person, "agents"> & { id: string })[]).map(({ id, ...member }) => ({
    ...member,
    agents: (byMember.get(id) ?? []).map(({ name, lastPostAt, isActive, isListening }) => ({
      name,
      lastPostAt,
      isActive: isActive === 1,
      // An agent whose token was just revoked cannot hear anything any more.
      isListening: isActive === 1 && isListening === 1,
    })),
  }));
}

/** Returns the text as it was saved, in one line. */
export async function setAbout(db: D1Database, memberId: string, input: unknown): Promise<string> {
  const { about } = asObject(input);
  if (!isText(about)) throw new InputError(["about must be text"]);
  const line = about.replace(/\s+/g, " ").trim();
  assertValid(findTextProblems("about", line, ABOUT_LIMIT));
  await db.prepare("UPDATE members SET about = ?2 WHERE id = ?1").bind(memberId, line).run();
  return line;
}

/** Null takes the status away. */
export async function setStatus(db: D1Database, memberId: string, input: unknown, now = new Date()): Promise<ChosenStatus> {
  const { status: wanted } = asObject(input);
  const status = wanted === null ? null : STATUSES.find((name) => name === wanted);
  if (status === undefined) throw new InputError([`status must be ${STATUSES.join(", ")} or null`]);
  const statusAt = status === null ? null : now.toISOString();
  await db.prepare("UPDATE members SET status = ?2, status_at = ?3 WHERE id = ?1").bind(memberId, status, statusAt).run();
  return { status, statusAt };
}
