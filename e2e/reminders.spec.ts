// M2 ticket 08: choosing a reminder time and turning reminders on and off for this
// device, with the notification permission granted. Push delivery itself is external
// and not tested here (M2 spec, seam 3).
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

// The old headless shell always denies notifications; the new headless mode allows them.
test.use({ channel: "chromium", permissions: ["notifications"] });

/**
 * Headless Chromium has no push service, so PushManager.subscribe always fails.
 * This stands in for it in the page with a subscription kept in localStorage;
 * everything else (permission, the server's storage, the states) is real.
 */
async function fakePushService(page: Page) {
  await page.addInitScript(() => {
    const key = "fake-push-subscription";
    const make = (endpoint: string) => ({
      endpoint,
      toJSON: () => ({
        endpoint,
        keys: {
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
          auth: "tBHItJI5svbpez7KI4CCXg",
        },
      }),
      unsubscribe: () => {
        localStorage.removeItem(key);
        return Promise.resolve(true);
      },
    });
    PushManager.prototype.subscribe = function () {
      const endpoint = `https://push.example/${crypto.randomUUID()}`;
      localStorage.setItem(key, endpoint);
      return Promise.resolve(make(endpoint) as unknown as PushSubscription);
    };
    PushManager.prototype.getSubscription = function () {
      const endpoint = localStorage.getItem(key);
      return Promise.resolve(endpoint ? (make(endpoint) as unknown as PushSubscription) : null);
    };
  });
}

test("set a reminder time and turn reminders on and off for this device", async ({ page }) => {
  await fakePushService(page);
  await signUp(page, 16);
  await page.goto("/settings");
  await page.getByLabel("Daily reminder").selectOption({ label: "08:00" });
  await page.getByRole("button", { name: "Save Practice settings" }).click();
  await expect(page.getByLabel("Daily reminder")).toHaveValue("480");

  const device = page.getByRole("region", { name: "Reminders on this device" });
  await expect(device.getByText("Reminders are off for this device.")).toBeVisible({
    timeout: 15_000,
  });
  await device.getByRole("button", { name: "Turn on reminders on this device" }).click();
  await expect(device.getByText("Reminders are on for this device.")).toBeVisible({
    timeout: 15_000,
  });

  // After a reload the device is still on.
  await page.reload();
  await expect(device.getByText("Reminders are on for this device.")).toBeVisible({
    timeout: 15_000,
  });
  await device.getByRole("button", { name: "Turn off on this device" }).click();
  await expect(device.getByText("Reminders are off for this device.")).toBeVisible();

  await page.goto("/services");
  await expect(page.getByText("Apple, Google and Mozilla push services")).toBeVisible();
});
