export const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Returns nothing when there is no such member. */
export function renameMember(member: string, name: string): string {
  return `UPDATE members SET name = ${quote(name)} WHERE name = ${quote(member)} RETURNING name`;
}

/** One string, so that D1 runs it all or not at all. The first statement returns the member, or nothing when there is no
 * such member, with how many tokens still worked. */
export function removeAccess(member: string, now: Date): string {
  const time = quote(now.toISOString());
  const id = `(SELECT id FROM members WHERE name = ${quote(member)})`;
  return `
    SELECT name, (
      SELECT COUNT(*) FROM tokens WHERE member_id = members.id AND revoked_at IS NULL AND expires_at > ${time}
    ) AS tokens
    FROM members WHERE id = ${id};
    UPDATE members SET email = NULL, status = NULL, status_at = NULL, github = NULL, real_name = NULL WHERE id = ${id};
    UPDATE tokens SET revoked_at = ${time} WHERE member_id = ${id} AND revoked_at IS NULL;
    DELETE FROM pictures WHERE member_id = ${id};
    DELETE FROM devices WHERE member_id = ${id};`;
}
