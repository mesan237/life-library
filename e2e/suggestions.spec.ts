// M2 ticket 07: AI Practice suggestions on a Discovery. The development model
// suggests one Habit from the first Claim; "Add to my queue" opens the form
// pre-filled, and saving queues a Practice linked to the Discovery.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("ask for suggestions on a Discovery and add one to the queue", async ({ page }) => {
  // The Claim comes from a normal processing step, which can wait behind other tests' slow
  // Evaluations (they search real research databases) when the suite runs in parallel.
  test.setTimeout(150_000);
  await signUp(page, 17);
  await page.goto("/capture");
  await page
    .getByLabel("What did you learn?")
    .fill("Short walks after meals help keep blood sugar steady. People felt more awake.");
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);
  const discoveryPath = new URL(page.url()).pathname;

  // The Claim comes first; suggestions are built on it.
  await expect(
    page.getByRole("link", { name: "Short walks after meals help keep blood sugar steady." })
  ).toBeVisible({ timeout: 100_000 });
  await page.getByRole("button", { name: "Suggest Practices" }).click();
  await expect(page.getByText("AI suggestions")).toBeVisible({ timeout: 30_000 });
  const title = "Try this: Short walks after meals help keep blood sugar steady.";
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText("Habit · Every day")).toBeVisible();
  await expect(page.getByRole("button", { name: "Suggest again" })).toBeVisible();

  await page.getByRole("link", { name: "Add to my queue" }).click();
  await expect(page.getByText("Filled in from an AI suggestion.")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByLabel("Title").fill("Walk for ten minutes after dinner");
  await page.getByRole("button", { name: "Add to my queue" }).click();

  await expect(
    page.getByRole("heading", { name: "Walk for ten minutes after dinner" })
  ).toBeVisible();
  await expect(page.getByText("Habit · In the Adoption Queue")).toBeVisible();
  await page.goto(discoveryPath);
  await expect(
    page.getByRole("link", { name: "Walk for ten minutes after dinner", exact: true })
  ).toBeVisible();
});
