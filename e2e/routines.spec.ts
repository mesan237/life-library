// M2 ticket 06: Routines group Today's Habits, in the order the user sets with
// up and down buttons; deleting a Routine keeps its Habits.
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

async function adoptHabit(page: Page, title: string) {
  await page.goto("/practices/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Habit").check();
  await page.getByRole("button", { name: "Add to my queue" }).click();
  await expect(page.getByText("Checking risk…")).toBeHidden({ timeout: 30_000 });
  await page.getByRole("link", { name: "Adopt", exact: true }).click();
  await page.getByRole("button", { name: "Adopt this Habit" }).click();
  await expect(page.getByText("Experiment started.")).toBeVisible();
}

async function addRoutine(page: Page, name: string) {
  await page.goto("/routines");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Add Routine" }).click();
  await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
}

async function putIn(page: Page, habit: string, routine: string) {
  await page.goto("/practices");
  await page.getByRole("link", { name: habit }).click();
  await page.getByLabel("Routine").selectOption({ label: routine });
  await page.getByRole("button", { name: "Save Routine" }).click();
  await expect(page.getByText("Routine saved.")).toBeVisible();
}

/** Today's headings and Habits, top to bottom. */
const todayList = (page: Page) =>
  page.getByRole("region", { name: "Habits" }).locator("h3, [role=checkbox]").allInnerTexts();

test("group Habits into Routines, reorder them, and delete one", async ({ page }) => {
  await signUp(page, 15);
  await adoptHabit(page, "Brush teeth");
  await adoptHabit(page, "Read a chapter");
  await adoptHabit(page, "Drink water");
  await addRoutine(page, "Evening");
  await addRoutine(page, "Morning");
  await putIn(page, "Read a chapter", "Evening");
  await putIn(page, "Brush teeth", "Evening");

  await page.goto("/today");
  expect(await todayList(page)).toEqual([
    "Evening",
    "Read a chapter",
    "Brush teeth",
    "Other Habits",
    "Drink water",
  ]);

  // Reorder: Brush teeth first in Evening, then Morning before Evening.
  await putIn(page, "Drink water", "Morning");
  await page.goto("/routines");
  await page.getByRole("button", { name: "Move Brush teeth up" }).click();
  await page.getByRole("button", { name: "Move Morning up" }).click();
  await expect(page.getByRole("button", { name: "Move Morning up" })).toBeDisabled();
  await page.goto("/today");
  expect(await todayList(page)).toEqual([
    "Morning",
    "Drink water",
    "Evening",
    "Brush teeth",
    "Read a chapter",
  ]);

  // Rename, then delete: its Habits stay, ungrouped.
  await page.goto("/routines");
  await page.getByRole("link", { name: "Rename" }).last().click();
  await expect(page).toHaveURL(/rename=/);
  await page.getByLabel("Name").first().fill("Wind-down");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Wind-down", level: 2 })).toBeVisible();
  await page.getByRole("link", { name: "Delete…" }).last().click();
  await expect(page).toHaveURL(/delete=/);
  await expect(page.getByText("Delete the Routine “Wind-down”? Its Habits stay.")).toBeVisible();
  await page.getByRole("button", { name: "Delete Routine" }).click();
  await expect(page.getByText("Routine deleted. Its Habits stay.")).toBeVisible();

  await page.goto("/today");
  expect(await todayList(page)).toEqual([
    "Morning",
    "Drink water",
    "Other Habits",
    "Brush teeth",
    "Read a chapter",
  ]);
});
