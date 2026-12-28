import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { generateSigningKey } from "./src/push.ts";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("migrations"),
          // Made for each run, so that no key is in the repository.
          PUSH_KEY: JSON.stringify(await generateSigningKey()),
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./tests/apply-migrations.ts"],
    // Vitest reads stylesheets as empty otherwise.
    css: { include: /themes\.css/ },
    // Each worker starts a Workers runtime. One for every core can use up the memory of a small computer and freeze it.
    maxWorkers: 2,
  },
});
