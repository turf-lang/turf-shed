import { parseTarget, remoteConfigArgs, runWrangler, targetArgs } from "./wrangler.ts";

const { remote } = parseTarget(process.argv.slice(2));

if (remote) {
  runWrangler(["d1", "migrations", "apply", "turf-shed", ...targetArgs(true)]);
  runWrangler(["deploy", ...remoteConfigArgs()]);
} else {
  runWrangler(["deploy", "--dry-run", ...remoteConfigArgs()]);
  console.log("\nNothing was deployed. Run `pnpm ship --remote` to deploy.");
}
