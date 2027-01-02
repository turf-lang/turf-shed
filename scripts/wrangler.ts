import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { experimental_readRawConfig as readRawConfig } from "wrangler";

const SETTINGS_FILE = ".env.deploy";
const REMOTE_CONFIG = "wrangler.deploy.jsonc";

export const IMAGE_BUCKET = "turf-shed-images";

const SETTINGS = {
  CLOUDFLARE_ACCOUNT_ID: /^[0-9a-f]{32}$/,
  SHED_DATABASE_ID: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
  SHED_DOMAIN: /^([a-z0-9-]+\.)+[a-z]{2,}$/,
};

const ACCESS_SETTINGS = {
  ACCESS_TEAM_DOMAIN: /^[a-z0-9-]+\.cloudflareaccess\.com$/,
  ACCESS_AUD: /^[0-9a-f]{64}$/,
};

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Splits `--remote` from the other arguments. Without it, a command only touches the local database. */
export function parseTarget(argv: string[]): { remote: boolean; args: string[] } {
  return { remote: argv.includes("--remote"), args: argv.filter((arg) => arg !== "--remote") };
}

export function runWrangler(args: string[]): void {
  run("wrangler", ["exec", "wrangler", ...args]);
}

export function buildWorker(): void {
  run("opennextjs-cloudflare", ["exec", "opennextjs-cloudflare", "build"]);
  // Puts the built pages among the assets, where only the Worker can read them.
  run("opennextjs-cloudflare", ["exec", "opennextjs-cloudflare", "populateCache", "local"]);
}

/** Runs one of the scripts in package.json. */
export function runScript(name: string, args: string[] = []): void {
  run(`pnpm ${name}`, ["run", name, ...args]);
}

function run(name: string, pnpmArgs: string[]): void {
  try {
    execFileSync("pnpm", pnpmArgs, { stdio: "inherit", env: wranglerEnv() });
  } catch {
    fail(`${name} failed; see its output above.`);
  }
}

export function query(sql: string, remote: boolean): Record<string, unknown>[] {
  const args = ["exec", "wrangler", "d1", "execute", "turf-shed", ...targetArgs(remote), "--json", "--command", sql];
  try {
    const output = execFileSync("pnpm", args, { encoding: "utf8", env: wranglerEnv() });
    return JSON.parse(output.slice(output.indexOf("[")))[0].results;
  } catch (error) {
    // The error itself quotes the SQL, which can hold an email address.
    fail(`The database command failed: ${reasonIn((error as { stdout?: string }).stdout ?? "")}`);
  }
}

const LOCAL_SECRETS = ".dev.vars";

/** Whether the deployed Worker, or the local one, has a secret with this name. */
export function hasSecret(name: string, remote: boolean): boolean {
  if (!remote) return name in readLocalSecrets();
  const args = ["exec", "wrangler", "secret", "list", "--format", "json", ...remoteConfigArgs()];
  try {
    const output = execFileSync("pnpm", args, { encoding: "utf8", env: wranglerEnv(), stdio: ["ignore", "pipe", "inherit"] });
    return (JSON.parse(output.slice(output.indexOf("["))) as { name: string }[]).some((secret) => secret.name === name);
  } catch {
    fail("Could not read which secrets the Worker has. Deploy it first with `pnpm ship --remote`.");
  }
}

/** The value goes through standard input, because other programs can read the arguments of a command. */
export function saveSecret(name: string, value: string, remote: boolean): void {
  if (remote) {
    const args = ["exec", "wrangler", "secret", "put", name, ...remoteConfigArgs()];
    try {
      execFileSync("pnpm", args, { input: value, env: wranglerEnv(), stdio: ["pipe", "inherit", "inherit"] });
    } catch {
      fail("The secret was not saved; see the output above.");
    }
    return;
  }
  const kept = existsSync(LOCAL_SECRETS) ? readFileSync(LOCAL_SECRETS, "utf8").split("\n") : [];
  const others = kept.filter((line) => line.trim() && !line.startsWith(`${name}=`));
  writeFileSync(LOCAL_SECRETS, [...others, `${name}=${value}`, ""].join("\n"), { mode: 0o600 });
}

const readLocalSecrets = () => (existsSync(LOCAL_SECRETS) ? parseEnv(readFileSync(LOCAL_SECRETS, "utf8")) : {});

function reasonIn(output: string): string {
  try {
    return JSON.parse(output.slice(output.indexOf("{"))).error.text;
  } catch {
    return "Wrangler gave no reason";
  }
}

export function targetArgs(remote: boolean): string[] {
  return remote ? ["--remote", ...remoteConfigArgs()] : ["--local"];
}

export function remoteConfigArgs(): string[] {
  if (!existsSync(SETTINGS_FILE)) fail(`Copy .env.example to ${SETTINGS_FILE} and fill it in first.`);
  const settings = parseEnv(readFileSync(SETTINGS_FILE, "utf8"));

  const usesAccess = Object.keys(ACCESS_SETTINGS).some((name) => settings[name]);
  const required = usesAccess ? { ...SETTINGS, ...ACCESS_SETTINGS } : SETTINGS;
  for (const [name, format] of Object.entries(required)) {
    if (!format.test(settings[name] ?? "")) fail(`${name} in ${SETTINGS_FILE} is missing or malformed.`);
  }

  const { rawConfig } = readRawConfig({ config: "wrangler.jsonc" });
  const [database] = rawConfig.d1_databases!;
  const config = {
    ...rawConfig,
    main: "src/worker.ts",
    assets: { directory: ".open-next/assets", binding: "ASSETS" },
    account_id: settings.CLOUDFLARE_ACCOUNT_ID,
    vars: {
      ACCESS_TEAM_DOMAIN: settings.ACCESS_TEAM_DOMAIN ?? "",
      ACCESS_AUD: settings.ACCESS_AUD ?? "",
      LOCAL_LOGIN_EMAIL: "",
      SHED_URL: `https://${settings.SHED_DOMAIN}`,
      // PUSH_KEY is left out, because a variable would replace the secret of the same name.
    },
    routes: [{ pattern: settings.SHED_DOMAIN, custom_domain: true }],
    d1_databases: [{ ...database, database_id: settings.SHED_DATABASE_ID }],
  };
  writeFileSync(REMOTE_CONFIG, JSON.stringify(config, null, 2));
  return ["--config", REMOTE_CONFIG];
}

function wranglerEnv() {
  return { ...process.env, WRANGLER_HIDE_BANNER: "true" };
}
