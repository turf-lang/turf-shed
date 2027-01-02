// @ts-ignore: OpenNext generates this file when `pnpm ship` runs.
import pages from "../.open-next/worker.js";
import { serveBuiltPages } from "./built-pages.ts";
import { createApp } from "./index.ts";

export { LiveUpdates } from "./live.ts";

export default createApp(serveBuiltPages((request, env, ctx) => pages.fetch(request, env, ctx)));
