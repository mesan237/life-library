// M3 ticket 03: Related Discoveries. The e2e server runs EMBEDDINGS=fake, whose
// stand-in embedder makes two Discoveries that differ by one word very close.
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

async function capture(page: Page, text: string): Promise<string> {
  await page.goto("/capture");
  await page.getByLabel("What did you learn?").fill(text);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);
  return new URL(page.url()).pathname;
}

test("two Discoveries close in meaning list each other", async ({ page }) => {
  await signUp(page, 19);
  const first = await capture(
    page,
    "Morning daylight outside within the first hour after waking sets the body clock."
  );
  const second = await capture(
    page,
    "Morning daylight outside within the first hour after waking sets the body rhythm."
  );
  await capture(page, "Taxes on sugary drinks reduced how much people bought in Mexico.");

  // The embeddings are computed in the background: reload until the section shows.
  const related = page.getByRole("region", { name: "Related Discoveries" });
  await expect
    .poll(
      async () => {
        await page.goto(first);
        return related.getByRole("link").count();
      },
      { timeout: 60_000, intervals: [1_000, 2_000, 3_000] }
    )
    .toBe(1);
  await expect(related.getByRole("link", { name: /sets the body rhythm/ })).toBeVisible();

  await related.getByRole("link", { name: /sets the body rhythm/ }).click();
  await expect(page).toHaveURL(second);
  await expect(
    page.getByRole("region", { name: "Related Discoveries" }).getByRole("link", {
      name: /sets the body clock/,
    })
  ).toBeVisible();
});
