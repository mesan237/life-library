// M2 ticket 03: adopting a Practice through its warnings, the High block, and the
// time zone detected from the browser. The fake model calls "supplement" Elevated
// and "medication" High.
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

test.use({ timezoneId: "Africa/Douala" });

async function addPractice(page: Page, title: string, kind: "Habit" | "Action") {
  await page.goto("/practices/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel(kind).check();
  await page.getByRole("button", { name: "Add to my queue" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  // Wait for the background risk check, so the page shows its final state.
  await expect(page.getByText("Checking risk…")).toBeHidden({ timeout: 30_000 });
}

test("adopt a Habit through the Elevated warning; a High Practice can't be adopted", async ({
  page,
}) => {
  await signUp(page, 12);

  // The app stored the browser's time zone.
  await expect
    .poll(async () => {
      await page.goto("/settings");
      return page.getByLabel("Time zone").inputValue();
    })
    .toBe("Africa/Douala");

  await addPractice(page, "Take a magnesium supplement in the evening", "Habit");
  await page.getByRole("link", { name: "Adopt", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Adopt this Habit?" })).toBeVisible();
  await expect(page.getByText(/supplements, diet or demanding exercise/)).toBeVisible();
  await expect(page.getByLabel("Experiment length (days)")).toHaveValue("21");
  await page.getByLabel("Experiment length (days)").fill("14");

  // The browser won't send the form until "I understand" is ticked.
  await page.getByRole("button", { name: "Adopt this Habit" }).click();
  await expect(page).toHaveURL(/\/adopt$/);
  await page.getByLabel("I understand").check();
  await page.getByRole("button", { name: "Adopt this Habit" }).click();

  await expect(page.getByText("Experiment started.")).toBeVisible();
  await expect(page.getByText("Habit · In an Experiment")).toBeVisible();
  await expect(page.getByText("Experiment", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Adopt", exact: true })).toHaveCount(0);
  await expect(
    page.getByText("You can change the title when you review the Experiment.")
  ).toBeVisible();

  await addPractice(page, "Stop my blood pressure medication", "Action");
  await page.getByRole("link", { name: "Adopt", exact: true }).click();
  await expect(page.getByText(/This can't be adopted in Life Library/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Adopt this/ })).toHaveCount(0);

  await page.goto("/practices");
  await expect(
    page.getByRole("region", { name: /In an Experiment/ }).getByText(/magnesium supplement/)
  ).toBeVisible();
});
