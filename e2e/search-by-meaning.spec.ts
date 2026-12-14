// M3 ticket 02: search by meaning. The e2e server runs EMBEDDINGS=fake, whose
// stand-in embedder matches on shared words. Word search needs every word of the
// query, so a query with one extra word finds the Discovery by meaning only.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("a search finds a Discovery by meaning, marked as such", async ({ page }) => {
  await signUp(page, 18);
  await page.goto("/capture");
  await page
    .getByLabel("What did you learn?")
    .fill("Short walks after meals keep blood sugar steady and energy high.");
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);

  // The embedding is computed in the background: search until it is there.
  const query = "short walks after meals keep blood sugar steady energy high afternoon";
  await expect
    .poll(
      async () => {
        await page.goto(`/search?q=${encodeURIComponent(query)}`);
        return page.getByText("Close in meaning").count();
      },
      { timeout: 60_000, intervals: [1_000, 2_000, 3_000] }
    )
    .toBe(1);
  await expect(
    page.getByRole("link", { name: /Short walks after meals keep blood sugar steady/ })
  ).toBeVisible();

  // Every word present: a word match, highlighted, not marked.
  await page.goto(`/search?q=${encodeURIComponent("walks meals sugar")}`);
  await expect(page.locator("mark").first()).toBeVisible();
  await expect(page.getByText("Close in meaning")).toHaveCount(0);
});
