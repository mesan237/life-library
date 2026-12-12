// Shared steps for the end-to-end tests.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const invitations = () => readFileSync("e2e/.state/invitations.txt", "utf8").trim().split("\n");

/**
 * Signs up a new account. Each test passes its own slot (0 to 19), so tests running
 * in parallel, repeated or retried never reuse a single-use invitation code.
 */
export async function signUp(
  page: Page,
  slot: number
): Promise<{ email: string; password: string }> {
  const { repeatEachIndex, retry } = test.info();
  const code = invitations()[slot + 20 * repeatEachIndex + 200 * retry] ?? "";
  const email = `e2e-${crypto.randomUUID()}@example.org`;
  await page.goto("/sign-up");
  // Hydration resets fields that have a value= attribute: fill until the values stay.
  await expect(async () => {
    await page.getByLabel("Invitation code").fill(code);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("correct horse battery");
    await page.locator('input[name="acceptedDisclosure"]').check();
    await expect(page.getByLabel("Invitation code")).toHaveValue(code, { timeout: 1_000 });
    await expect(page.getByLabel("Email")).toHaveValue(email, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/library/);
  return { email, password: "correct horse battery" };
}

/** Waits until the service worker controls the page and has kept the offline pages. */
export async function waitForOfflineReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
      });
    }
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open("pages");
        return (await cache.keys()).map((request) => new URL(request.url).pathname).sort();
      })
    )
    .toEqual(["/capture", "/capture/queue"]);
}
