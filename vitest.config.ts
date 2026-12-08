import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.spec.ts"],
    // Each test file starts its own PGlite database (and some start pg-boss); with
    // every file running in parallel, start-up can take longer than the 10 s default.
    hookTimeout: 30_000,
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
    },
  },
});
