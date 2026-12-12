// M2 ticket 01: Practices made from a Discovery or on their own wait in the
// Adoption Queue, can be edited there, and can be deleted.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("make a Practice from a Discovery, edit it, then delete it", async ({ page }) => {
  await signUp(page, 10);
  await page.goto("/capture");
  await page
    .getByLabel("What did you learn?")
    .fill("A short walk after lunch lifts the afternoon dip.");
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);
  const discoveryPath = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "Make this a Practice" }).click();
  await expect(page.getByText("From the Discovery:")).toBeVisible();
  await page.getByLabel("Title").fill("Walk after lunch");
  // Weekdays only: untick Saturday and Sunday.
  await page.getByLabel("Saturday").uncheck();
  await page.getByLabel("Sunday").uncheck();
  await page.getByLabel("Why").fill("I feel sluggish at 3 pm.");
  await page.getByRole("button", { name: "Add to my queue" }).click();

  await expect(page.getByRole("heading", { name: "Walk after lunch" })).toBeVisible();
  await expect(page.getByText("Habit · In the Adoption Queue")).toBeVisible();
  await expect(page.getByText("Mon, Tue, Wed, Thu, Fri")).toBeVisible();
  await expect(page.getByText("I feel sluggish at 3 pm.")).toBeVisible();

  // The Discovery lists it.
  await page.goto(discoveryPath);
  await expect(page.getByRole("link", { name: "Walk after lunch", exact: true })).toBeVisible();

  // A refused edit keeps what was typed and says why.
  await page.getByRole("link", { name: "Walk after lunch", exact: true }).click();
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Title").fill("Walk after lunch, 10 minutes");
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])
    await page.getByLabel(day).uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("Choose at least one day for this Habit.");
  await expect(page.getByLabel("Title")).toHaveValue("Walk after lunch, 10 minutes");
  await page.getByLabel("Action").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Action · In the Adoption Queue")).toBeVisible();

  await page.goto("/practices");
  await expect(
    page.getByRole("region", { name: /Adoption Queue/ }).getByText("Walk after lunch, 10 minutes")
  ).toBeVisible();

  await page.getByRole("link", { name: /Walk after lunch, 10 minutes/ }).click();
  await page.getByRole("link", { name: "Delete…" }).click();
  await page.getByRole("button", { name: "Delete Practice" }).click();
  await expect(page).toHaveURL(/\/practices\?deleted/);
  await expect(page.getByText("Practice deleted.")).toBeVisible();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
});
