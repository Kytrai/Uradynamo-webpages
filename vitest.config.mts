import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      'cloudflare:workers': path.resolve(import.meta.dirname, 'tests/unit/stubs/cloudflare-workers.ts'),
      "@": path.resolve(import.meta.dirname, "src"),
      // server-only throws outside React Server Components; tests run in Node.
      "server-only": path.resolve(import.meta.dirname, "tests/unit/server-only-stub.ts"),
      // worker.ts imports the build output; tests use a stand-in Next handler.
      "./.open-next/worker.js": path.resolve(import.meta.dirname, "tests/unit/stubs/open-next-worker.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // Many "unit" tests drive a real Miniflare D1 (1-3 s each when idle). Under CPU
    // load they exceeded Vitest's 5 s default and failed with "Test timed out"
    // although every assertion holds. A per-test budget, not a correctness gate;
    // explicit longer timeouts in a test still apply.
    testTimeout: 20_000,
    environment: "node",
  },
});
