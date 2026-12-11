// Ticket 19: capture offline, go back online, and find exactly one Discovery.
import { expect, test } from "@playwright/test";
import { signUp, waitForOfflineReady } from "./helpers";

test("a capture made offline is sent once when the connection returns", async ({
  page,
  context,
}) => {
  const text = `Offline thought ${String(Date.now())}`;
  await signUp(page, 0);
  await waitForOfflineReady(page);

  await context.setOffline(true);
  // A fresh load while offline: the service worker serves the kept Capture page.
  await page.goto("/capture");
  await expect(page.getByText("You're offline.")).toBeVisible();
  await page.getByLabel("What did you learn?").fill(text);
  await page.getByRole("button", { name: "Capture", exact: true }).click();

  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" })).toBeVisible();
  await expect(page.getByLabel("What did you learn?")).toHaveValue("");
  await expect(page.getByRole("link", { name: "1 capture waiting to be sent" })).toBeVisible();

  // The queue screen also opens offline and lists it.
  await page.getByRole("link", { name: "1 capture waiting to be sent" }).click();
  await expect(page.getByRole("heading", { name: "Waiting to be sent" })).toBeVisible();
  await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText("Waiting", { exact: true })).toBeVisible();

  // Back online: the queue sends itself and empties.
  await context.setOffline(false);
  await expect(page.getByText("Nothing is waiting.")).toBeVisible({ timeout: 15_000 });

  await page.goto("/library");
  await expect(page.getByText(text)).toHaveCount(1);
});

test("a capture whose send fails while the device seems online is kept and sent", async ({
  page,
  context,
}) => {
  const text = `Flaky network thought ${String(Date.now())}`;
  await signUp(page, 2);
  await waitForOfflineReady(page);

  // The device reports a connection, but the Capture form's request never arrives.
  await context.route("**/capture", (route) =>
    route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback()
  );
  await page.goto("/capture");
  await page.getByLabel("What did you learn?").fill(text);
  await page.getByRole("button", { name: "Capture", exact: true }).click();

  // The service worker kept it and showed Capture again; the app then sends it.
  await expect(page).toHaveURL(/\/capture\?saved/);
  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" })).toBeVisible();
  await page.goto("/capture/queue");
  await expect(page.getByText("Nothing is waiting.")).toBeVisible({ timeout: 15_000 });

  await page.goto("/library");
  await expect(page.getByText(text)).toHaveCount(1);
});

test("a capture replayed with the same key is stored once", async ({ page }) => {
  const text = `Replayed thought ${String(Date.now())}`;
  await signUp(page, 1);

  const body = {
    text,
    note: "",
    transcript: "",
    idempotencyKey: crypto.randomUUID(),
    sourceId: "",
    sourceName: "",
    sourceKind: "",
    sourceUrl: "",
  };
  const first = await page.request.post("/api/captures", { data: body });
  const replay = await page.request.post("/api/captures", { data: body });
  expect(first.status()).toBe(200);
  expect(await replay.json()).toEqual(await first.json());

  await page.goto("/library");
  await expect(page.getByText(text)).toHaveCount(1);
});

test("the queue endpoint asks for a sign-in when there is no session", async ({ request }) => {
  const response = await request.post("/api/captures", {
    data: { text: "x", idempotencyKey: crypto.randomUUID() },
  });
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ ok: false, reason: "signed_out" });
});
