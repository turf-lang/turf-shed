import { chmodSync, mkdirSync } from "node:fs";
import { parseTarget, runWrangler, targetArgs } from "./wrangler.ts";

const { remote } = parseTarget(process.argv.slice(2));
const time = new Date().toISOString().replace(/[:.]/g, "-");
const file = `backups/${remote ? "remote" : "local"}-${time}.sql`;

mkdirSync("backups", { recursive: true, mode: 0o700 });
runWrangler(["d1", "export", "turf-shed", ...targetArgs(remote), "--skip-confirmation", "--output", file]);
chmodSync(file, 0o600);
console.log(`Saved ${file}. It includes private drafts and member emails, so keep it somewhere safe.`);
