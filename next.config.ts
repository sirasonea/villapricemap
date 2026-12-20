import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Keep Next.js from writing its own block into AGENTS.md (rules live in CLAUDE.md).
  agentRules: false,
  experimental: {
    // ...and its upgrade-reminder block too.
    agentUpgrade: false,
  },
  // firebase-admin uses Node APIs; load it from node_modules at runtime instead of bundling.
  serverExternalPackages: ["firebase-admin"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
