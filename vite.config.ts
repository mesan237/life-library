import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [sveltekit({ adapter: adapter() })],
  // PGlite (local development only) and its pgvector extension load their WebAssembly and
  // extension files from node_modules, so they must not be bundled.
  ssr: { external: ["@electric-sql/pglite", "@electric-sql/pglite-pgvector"] },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // PGlite boots a WebAssembly Postgres per test file; give it time on slow machines.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
