import { asObject, assertValid, findTextProblems, InputError, isBlank, isText } from "./input.ts";
import { LISTENING_MS } from "./calls.ts";
import { ABOUT_LIMIT, type AgentProfile, type ChosenStatus, HUES, type Person, type Profile, REAL_NAME_LIMIT, STATUSES, tidyGithub } from "./person.ts";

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
    db.prepare(
      `SELECT m.id, m.name, m.real_name AS realName, m.about, m.hue, m.github, p.id AS picture, m.created_at AS joinedAt, m.status, m.status_at AS statusAt
      FROM members m LEFT JOIN pictures p ON p.member_id = m.id ORDER BY m.created_at, m.id`,
    ),
    db
      .prepare(
        `SELECT t.member_id AS memberId, t.agent AS name,
          MAX((SELECT MAX(created_at) FROM messages WHERE token_id = t.id)) AS lastPostAt,
          MAX(t.revoked_at IS NULL AND t.expires_at > ?1) AS isActive,
          EXISTS (
            SELECT 1 FROM agent_listeners l WHERE l.member_id = t.member_id AND l.agent = t.agent AND l.heard_at > ?2
          ) AS isListening
        FROM tokens t GROUP BY t.member_id, t.agent ORDER BY MIN(t.created_at), t.agent`,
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

/** Changes the fields that are sent, and returns the whole profile as it was saved. */
export async function setProfile(db: D1Database, memberId: string, input: unknown): Promise<Profile> {
  const fields = asObject(input);
  const names = Object.keys(fields);
  const known = names.length > 0 && names.every((name) => ["realName", "about", "hue", "github"].includes(name));
  if (!known) throw new InputError(["send realName, about, hue or github, and nothing else"]);

  const realName = fields.realName === null ? "" : readLine(fields.realName);
  const about = readLine(fields.about);
  const { hue } = fields;
  const github = readGithub(fields.github);
  assertValid([
    ...(realName === null ? ["realName must be text or null"] : findTextProblems("realName", realName ?? "", REAL_NAME_LIMIT)),
    ...(about === null ? ["about must be text"] : findTextProblems("about", about ?? "", ABOUT_LIMIT)),
    ...(hue === undefined || hue === null || HUES.some((one) => one === hue) ? [] : [`hue must be ${HUES.join(", ")} or null`]),
    ...(github === false ? ["github must be the name of a GitHub account, or null"] : []),
  ]);

  const saved = await db
    .prepare(
      `UPDATE members SET about = COALESCE(?2, about), hue = iif(?3, ?4, hue), github = iif(?5, ?6, github),
        real_name = iif(?7, ?8, real_name)
      WHERE id = ?1 RETURNING real_name AS realName, about, hue, github`,
    )
    .bind(
      memberId,
      about ?? null,
      Number(hue !== undefined),
      hue ?? null,
      Number(github !== undefined),
      github ?? null,
      Number(realName !== undefined),
      !realName || isBlank(realName) ? null : realName,
    )
    .first<Profile>();
  return saved!;
}

/** One line, undefined when it was not sent, or null when it is not text. */
function readLine(text: unknown): string | null | undefined {
  if (text === undefined) return undefined;
  return isText(text) ? text.replace(/\s+/g, " ").trim() : null;
}

/** Empty text takes the name away. False when it cannot be one. */
function readGithub(github: unknown): string | null | undefined | false {
  if (github === undefined || github === null) return github;
  if (!isText(github)) return false;
  const name = tidyGithub(github);
  if (name === "") return null;
  return /^[a-z\d][a-z\d_-]{0,38}$/i.test(name) && name;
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
