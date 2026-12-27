import { asObject, assertValid, findTextProblems, InputError, isText } from "./input.ts";
import { ABOUT_LIMIT, type AgentProfile, type Person } from "./person.ts";

export type Member = { id: string; name: string };

export async function listMembers(db: D1Database): Promise<Member[]> {
  return (await db.prepare("SELECT id, name FROM members ORDER BY name").all<Member>()).results;
}

export async function findMemberByEmail(db: D1Database, email: string): Promise<Member | null> {
  return db.prepare("SELECT id, name FROM members WHERE email = ?1").bind(email).first<Member>();
}

/** Every member's profile, in the order they joined, so that a member keeps their place when others join. */
export async function listPeople(db: D1Database, now = new Date()): Promise<Person[]> {
  const [members, agents] = await db.batch([
    db.prepare("SELECT id, name, about, created_at AS joinedAt FROM members ORDER BY created_at, id"),
    db
      .prepare(
        `SELECT t.member_id AS memberId, t.agent AS name,
          MAX((SELECT MAX(created_at) FROM messages WHERE token_id = t.id)) AS lastPostAt,
          MAX(t.revoked_at IS NULL AND t.expires_at > ?1) AS isActive
        FROM tokens t GROUP BY t.member_id, t.agent ORDER BY t.agent`,
      )
      .bind(now.toISOString()),
  ]);
  const byMember = Map.groupBy(
    agents!.results as (Omit<AgentProfile, "isActive"> & { memberId: string; isActive: number })[],
    ({ memberId }) => memberId,
  );
  return (members!.results as (Omit<Person, "agents"> & { id: string })[]).map(({ id, ...member }) => ({
    ...member,
    agents: (byMember.get(id) ?? []).map(({ name, lastPostAt, isActive }) => ({ name, lastPostAt, isActive: isActive === 1 })),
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
