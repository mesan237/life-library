import { expect, test } from "@playwright/test";

// Fly's health check (fly.toml) needs a 200 without a session (ticket 23).
test("the health check answers ok without signing in", async ({ request }) => {
  const response = await request.get("/health");
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(response.headers()["cache-control"]).toBe("no-store");
});
