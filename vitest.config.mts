import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // A few tests read all 120 menus, which is slow while every other file runs beside them.
    testTimeout: 20_000,
    setupFiles: ["tests/db/use-test-database.ts"],
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/db/global-setup.ts"],
  },
});
