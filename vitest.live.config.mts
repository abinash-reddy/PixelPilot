import { defineConfig } from "vitest/config";
import path from "node:path";

// Calls the real Gemini API. Requires GEMINI_API_KEY. Consumes quota.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/helpers/server-only.ts") } },
  test: {
    environment: "node",
    include: ["tests/live/**/*.test.ts"],
    testTimeout: 600_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
