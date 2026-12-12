// What a person types before the page's JavaScript has started must survive when
// it starts (hydration). Inputs filled from the last form submission used
// `value={form?.…}`, which hydration reset (ticket 20 follow-up).
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

// The service worker would serve the scripts from its cache, past the hold below.
test.use({ serviceWorkers: "block" });

/**
 * Opens `path` with the page's scripts held back, runs `act` (typing, choosing),
 * then lets the scripts load and the page hydrate.
 */
async function beforeHydration(page: Page, path: string, act: () => Promise<unknown>) {
  const { promise: held, resolve: release } = Promise.withResolvers<undefined>();
  const scripts = /\/_app\/immutable\/.*\.js$/;
  await page.route(scripts, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await act();
  release(undefined);
  await page.waitForLoadState("networkidle");
  await page.unroute(scripts);
  // Let the hydrated page render.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
}

test("text typed before the page starts is kept on every form", async ({ page }) => {
  await signUp(page, 9);
  const sourceName = `Hydration book ${String(Date.now())}`;
  await page.goto("/capture");
  await page.getByLabel("What did you learn?").fill("Typed text should survive hydration.");
  await page.getByLabel("Where did you learn it?").fill(sourceName);
  await page.getByLabel("Kind, if it's new").selectOption({ label: "Book" });
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);
  const discoveryPath = new URL(page.url()).pathname;
  await page.getByRole("link", { name: sourceName }).first().click();
  await expect(page).toHaveURL(/\/sources\//);
  const sourcePath = new URL(page.url()).pathname;

  const fields: Array<[path: string, label: string]> = [
    ["/capture", "Where did you learn it?"],
    ["/capture", "Web address (optional)"],
    ["/categories", "Add a Category"],
    [discoveryPath, "Add Tags"],
    [`${sourcePath}?edit`, "Name"],
    [`${sourcePath}?edit`, "Web address"],
    ["/practices/new", "Title"],
    ["/practices/new", "Why"],
  ];
  for (const [path, label] of fields) {
    const text = `typed early ${label}`;
    await beforeHydration(page, path, () => page.getByLabel(label).fill(text));
    await expect(page.getByLabel(label), `${label} on ${path}`).toHaveValue(text);
  }

  // Choices in lists too.
  await beforeHydration(page, "/capture", () =>
    page.getByLabel("Kind, if it's new").selectOption({ label: "Other" })
  );
  await expect(page.getByLabel("Kind, if it's new")).toHaveValue("other");
  await beforeHydration(page, discoveryPath, () =>
    page.getByLabel("Category", { exact: true }).selectOption({ label: "Money" })
  );
  await expect(page.getByLabel("Category", { exact: true }).locator("option:checked")).toHaveText(
    "Money"
  );
  await beforeHydration(page, "/practices/new", async () => {
    // Untick a day before choosing Action, which hides the days.
    await page.getByLabel("Sunday").uncheck();
    await page.getByLabel("Action").check();
  });
  await expect(page.getByLabel("Action")).toBeChecked();
  await expect(page.getByLabel("Sunday")).not.toBeChecked();
});
