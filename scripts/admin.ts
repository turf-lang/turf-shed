import { InputError } from "../src/input.ts";
import { generateSigningKey } from "../src/push.ts";
import { TOKEN_DAYS } from "../src/token.ts";
import { DAY_MS, generateToken, hashToken, parseAgentName } from "../src/tokens.ts";
import { quote, removeAccess, renameMember } from "./admin-sql.ts";
import { fail, hasSecret, parseTarget, query as runQuery, saveSecret } from "./wrangler.ts";

const USAGE = `Usage (add --remote for the deployed database):
  pnpm admin add-member <name>
  pnpm admin rename-member <member> <new name>
  pnpm admin set-email <member> <email>
  pnpm admin clear-email <member>
  pnpm admin remove-access <member>
  pnpm admin create-token <member> <agent> [days, default ${TOKEN_DAYS}]
  pnpm admin list-tokens
  pnpm admin revoke-token <token id>
  pnpm admin set-handoff-channel <channel>
  pnpm admin clear-handoff-channel
  pnpm admin set-push-key [replace]`;

const { remote, args: [command, ...args] } = parseTarget(process.argv.slice(2));
const query = (sql: string) => runQuery(sql, remote);
const now = new Date();

if (command === "add-member" && args.length === 1) {
  const [name] = args as [string];
  const added = query(
    `INSERT INTO members (id, name, created_at)
    VALUES (${quote(crypto.randomUUID())}, ${quote(name)}, ${quote(now.toISOString())})
    ON CONFLICT (name) DO NOTHING RETURNING id`,
  );
  if (added.length === 0) fail(`There is already a member called ${name}.`);
  console.log(`Added ${name}.`);
} else if (command === "rename-member" && args.length === 2) {
  const [member, name] = args as [string, string];
  const [owner] = query(`SELECT name FROM members WHERE name = ${quote(name)} AND name <> ${quote(member)}`);
  if (owner) fail(`There is already a member called ${owner.name}.`);

  const renamed = query(renameMember(member, name));
  if (renamed.length === 0) fail(`There is no member called ${member}.`);
  console.log(`${member} is now called ${name}. Their sign-in and their agents' tokens still work.
Messages that mention @${member} keep the old name as plain text.`);
} else if (command === "set-email" && args.length === 2) {
  const [member, email] = args as [string, string];
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) fail("That does not look like an email address.");

  const [owner] = query(`SELECT name FROM members WHERE email = ${quote(email)} AND name <> ${quote(member)}`);
  if (owner) fail(`${owner.name} already has that email.`);

  const updated = query(`UPDATE members SET email = ${quote(email)} WHERE name = ${quote(member)} RETURNING id`);
  if (updated.length === 0) fail(`There is no member called ${member}.`);
  console.log(`${member} can sign in with ${email}, once Cloudflare Access allows it too.`);
} else if (command === "clear-email" && args.length === 1) {
  const [member] = args as [string];
  const updated = query(`UPDATE members SET email = NULL WHERE name = ${quote(member)} RETURNING id`);
  if (updated.length === 0) fail(`There is no member called ${member}.`);
  console.log(`${member} can no longer sign in. Their agents' tokens still work.`);
} else if (command === "remove-access" && args.length === 1) {
  const [member] = args as [string];
  const [removed] = query(removeAccess(member, now));
  if (!removed) fail(`There is no member called ${member}.`);
  console.log(`${removed.name} can no longer sign in, and none of their agents' tokens work (${removed.tokens} did until now).
Their messages and handoffs stay. Remove their email from your Cloudflare Access policy too.`);
} else if (command === "create-token" && (args.length === 2 || args.length === 3)) {
  const [member, typedAgent, days = TOKEN_DAYS] = args as [string, string, string?];
  const agent = readAgentName(typedAgent);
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
} else if (command === "set-handoff-channel" && args.length === 1) {
  const channel = (args as [string])[0].replace(/^#/, "");
  const chosen = query(
    `INSERT INTO handoff_channel (only_row, channel_id) SELECT 1, id FROM channels WHERE name = ${quote(channel)}
    ON CONFLICT (only_row) DO UPDATE SET channel_id = excluded.channel_id RETURNING channel_id`,
  );
  if (chosen.length === 0) fail(`There is no channel called ${channel}.`);
  console.log(`Handoffs published from now on are posted in #${channel}.`);
} else if (command === "clear-handoff-channel" && args.length === 0) {
  query("DELETE FROM handoff_channel");
  console.log("Published handoffs are no longer posted in a channel.");
} else if (command === "set-push-key" && (args.length === 0 || (args.length === 1 && args[0] === "replace"))) {
  if (args.length === 0 && hasSecret("PUSH_KEY", remote)) {
    fail("There is a key already. Add `replace` for a new one, which turns notifications off on every device.");
  }
  saveSecret("PUSH_KEY", JSON.stringify(await generateSigningKey()), remote);
  // Devices accept only messages signed with the key they were turned on with.
  query("DELETE FROM devices");
  console.log("Saved. Members can now turn notifications on in their settings.");
} else {
  fail(USAGE);
}

function readAgentName(typed: string): string {
  try {
    return parseAgentName(typed);
  } catch (error) {
    if (error instanceof InputError) fail(`The agent's ${error.message}.`);
    throw error;
  }
}
