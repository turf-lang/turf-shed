export type Member = { id: string; name: string };

export async function findMemberByEmail(db: D1Database, email: string): Promise<Member | null> {
  return db.prepare("SELECT id, name FROM members WHERE email = ?1").bind(email).first<Member>();
}
