import { execFileSync } from "node:child_process";
import { generateToken, hashToken } from "../src/tokens.ts";

const DEFAULT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const USAGE = `Usage (local database only):
  pnpm admin add-member <name>
  pnpm admin create-token <member> <agent> [days, default ${DEFAULT_DAYS}]
  pnpm admin list-tokens
  pnpm admin revoke-token <token id>`;

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

function query(sql: string): Record<string, unknown>[] {
  const output = execFileSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "turf-shed", "--local", "--json", "--command", sql],
    { encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } },
  );
  return JSON.parse(output.slice(output.indexOf("[")))[0].results;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
const now = new Date();

if (command === "add-member" && args.length === 1) {
  const [name] = args as [string];
  query(`INSERT INTO members VALUES (${quote(crypto.randomUUID())}, ${quote(name)}, ${quote(now.toISOString())})`);
  console.log(`Added ${name}.`);
} else if (command === "create-token" && (args.length === 2 || args.length === 3)) {
  const [member, agent, days = DEFAULT_DAYS] = args as [string, string, string?];
  const expires = new Date(now.getTime() + Number(days) * DAY_MS);
  if (!(expires > now)) fail("Days must be a positive number.");

  const token = generateToken();
  const created = query(
    `INSERT INTO tokens (id, member_id, agent, token_hash, created_at, expires_at)
    SELECT ${quote(crypto.randomUUID())}, id, ${quote(agent)}, ${quote(await hashToken(token))},
      ${quote(now.toISOString())}, ${quote(expires.toISOString())}
    FROM members WHERE name = ${quote(member)}
    RETURNING id`,
  );
  if (created.length === 0) fail(`There is no member called ${member}.`);
  console.log(`${token}\n\nThis is shown only once. It expires on ${expires.toDateString()}.`);
} else if (command === "list-tokens" && args.length === 0) {
  console.table(
    query(
      `SELECT t.id, m.name AS member, t.agent, t.expires_at, t.revoked_at
      FROM tokens t JOIN members m ON m.id = t.member_id ORDER BY t.created_at`,
    ),
  );
} else if (command === "revoke-token" && args.length === 1) {
  const [id] = args as [string];
  const revoked = query(
    `UPDATE tokens SET revoked_at = ${quote(now.toISOString())}
    WHERE id = ${quote(id)} AND revoked_at IS NULL RETURNING id`,
  );
  if (revoked.length === 0) fail("There is no active token with this id.");
  console.log("Revoked.");
} else {
  fail(USAGE);
}
