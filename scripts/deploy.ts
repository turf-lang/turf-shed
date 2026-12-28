import { buildWorker, IMAGE_BUCKET, parseTarget, remoteConfigArgs, runScript, runWrangler, targetArgs } from "./wrangler.ts";

const { remote } = parseTarget(process.argv.slice(2));

const config = remoteConfigArgs();
if (remote) {
  // A deployment without the bucket would fail only after the migrations.
  runWrangler(["r2", "bucket", "info", IMAGE_BUCKET, ...config]);
  runScript("check");
}
buildWorker();

if (remote) {
  // Migrations cannot be undone, so nothing remote changes without a fresh copy.
  runScript("backup", ["--remote"]);
  runWrangler(["d1", "migrations", "apply", "turf-shed", ...targetArgs(true)]);
  runWrangler(["deploy", ...config]);
} else {
  runWrangler(["deploy", "--dry-run", ...config]);
  console.log("\nNothing was deployed. Run `pnpm ship --remote` to deploy.");
}
