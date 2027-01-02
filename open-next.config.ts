import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import builtPages from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

export default defineCloudflareConfig({
  incrementalCache: builtPages,
  // Answers with a built page before Next.js is loaded.
  enableCacheInterception: true,
});
