import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [sveltekit({ adapter: adapter() })],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // PGlite boots a WebAssembly Postgres per test file; give it time on slow machines.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
