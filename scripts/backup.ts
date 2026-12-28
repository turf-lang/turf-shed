import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { IMAGE_BUCKET, parseTarget, query, runWrangler, targetArgs } from "./wrangler.ts";

const { remote } = parseTarget(process.argv.slice(2));
const time = new Date().toISOString().replace(/[:.]/g, "-");
const file = `backups/${remote ? "remote" : "local"}-${time}.sql`;

mkdirSync("backups", { recursive: true, mode: 0o700 });
runWrangler(["d1", "export", "turf-shed", ...targetArgs(remote), "--skip-confirmation", "--output", file]);
chmodSync(file, 0o600);
saveImages();
console.log(`Saved ${file}. It includes private drafts and member emails, so keep it somewhere safe.`);

/** An image never changes, so all backups share one folder, and only new images are loaded. */
function saveImages(): void {
  const folder = `backups/${remote ? "remote" : "local"}-images`;
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // A database can be older than its images table, because a deployment saves it before the migrations.
  const [table] = query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'images'", remote);
  const ids = table ? query("SELECT id FROM images", remote).map(({ id }) => String(id)) : [];
  for (const id of ids.filter((id) => !existsSync(`${folder}/${id}`))) {
    runWrangler(["r2", "object", "get", `${IMAGE_BUCKET}/${id}`, ...targetArgs(remote), "--file", `${folder}/${id}`]);
    chmodSync(`${folder}/${id}`, 0o600);
  }
  console.log(`${folder} has the ${ids.length} images of its messages.`);
}
