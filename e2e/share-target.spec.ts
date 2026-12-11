// Ticket 20: the Android share target. Android opens the manifest's share
// target as GET /capture?title=…&text=…&url=…; these tests open that address
// on an emulated Android phone, as the share sheet would.
import { devices, expect, test } from "@playwright/test";
import { signUp, waitForOfflineReady } from "./helpers";

// A device descriptor's browser type can't be set inside a test file; Pixel 7 is Chromium anyway.
const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
test.use(pixel);

// ".invalid" never resolves: extraction fails fast, with no request leaving the machine.
const sharePath = (text: string, title = "Why we sleep") =>
  `/capture?${new URLSearchParams({ title, text }).toString()}`;

test("the manifest declares a share target for links and text", async ({ request }) => {
  const manifest = (await (await request.get("/manifest.webmanifest")).json()) as {
    share_target?: unknown;
  };
  expect(manifest.share_target).toEqual({
    action: "/capture",
    method: "GET",
    params: { title: "title", text: "text", url: "url" },
  });
});

test("a shared link opens Capture filled in, keyboard closed, and captures it as a URL", async ({
  page,
}) => {
  await signUp(page, 3);

  await page.goto(sharePath("Why we sleep — a long read https://example.invalid/sleep?ref=app."));

  const box = page.getByLabel("What did you learn?");
  await expect(box).toHaveValue("https://example.invalid/sleep?ref=app");
  await expect(box).not.toBeFocused();
  await page.getByRole("button", { name: "Capture", exact: true }).tap();

  // A URL Capture goes to its new Source (UX spec §3.3).
  await expect(page).toHaveURL(/\/sources\/[^/]+\?new$/);
});

test("a share made offline is queued and sent once when back online", async ({ page, context }) => {
  await signUp(page, 4);
  await waitForOfflineReady(page);

  await context.setOffline(true);
  await page.goto(sharePath("https://example.invalid/offline-share"));
  await expect(page.getByLabel("What did you learn?")).toHaveValue(
    "https://example.invalid/offline-share"
  );
  await page.getByRole("button", { name: "Capture", exact: true }).tap();
  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" })).toBeVisible();
  // The share's address is left, so the box doesn't fill again.
  await expect(page).toHaveURL(/\/capture$/);

  await context.setOffline(false);
  await page.goto("/capture/queue");
  await expect(page.getByText("Nothing is waiting.")).toBeVisible({ timeout: 30_000 });

  await page.goto("/sources");
  await expect(page.getByText("example.invalid/offline-share")).toHaveCount(1);
});
