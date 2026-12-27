import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Cloudflare compresses responses itself.
  compress: false,
  // `pnpm typecheck` covers the pages, with their own settings.
  typescript: { ignoreBuildErrors: true, tsconfigPath: "app/tsconfig.json" },
};

export default config;
