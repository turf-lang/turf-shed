import { buildWorker, parseTarget, remoteConfigArgs, runWrangler, targetArgs } from "./wrangler.ts";

const { remote } = parseTarget(process.argv.slice(2));

const config = remoteConfigArgs();
buildWorker();

if (remote) {
  runWrangler(["d1", "migrations", "apply", "turf-shed", ...targetArgs(true)]);
  runWrangler(["deploy", ...config]);
} else {
  runWrangler(["deploy", "--dry-run", ...config]);
  console.log("\nNothing was deployed. Run `pnpm ship --remote` to deploy.");
}
