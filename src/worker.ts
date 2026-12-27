// @ts-ignore: OpenNext generates this file when `pnpm ship` runs.
import pages from "../.open-next/worker.js";
import { createApp } from "./index.ts";

export { LiveUpdates } from "./live.ts";

export default createApp((request, env, ctx) => pages.fetch(request, env, ctx));
