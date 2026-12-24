import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Runs the hidden-test checklist against a deployed site. Needs no local database. */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/mcp/readiness.test.ts"],
    env: { LIVE_URL: process.env.LIVE_URL ?? "https://twiggy-genie-seven-omega.vercel.app" },
    testTimeout: 90_000,
    reporters: ["verbose"],
  },
});
