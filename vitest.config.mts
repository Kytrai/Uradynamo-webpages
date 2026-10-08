import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // server-only throws outside React Server Components; tests run in Node.
      "server-only": path.resolve(import.meta.dirname, "tests/unit/server-only-stub.ts"),
      // worker.ts imports the build output; tests use a stand-in Next handler.
      "./.open-next/worker.js": path.resolve(import.meta.dirname, "tests/unit/stubs/open-next-worker.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
