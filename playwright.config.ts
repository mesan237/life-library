import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the production build (`npm run build` first).
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: "http://localhost:4173",
    serviceWorkers: "allow",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node --import tsx e2e/serve.ts",
    url: "http://localhost:4173/sign-in",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
