// M2 ticket 04: Today on a phone-sized screen. Marking a Habit done works as a
// plain form post before the page's JavaScript runs, and after it has started.
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

// A low-end phone; the service worker would serve the scripts past the block below.
test.use({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });

async function adopt(page: Page, title: string, kind: "Habit" | "Action") {
  await page.goto("/practices/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel(kind).check();
  await page.getByRole("button", { name: "Add to my queue" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Checking risk…")).toBeHidden({ timeout: 30_000 });
  await page.getByRole("link", { name: "Adopt", exact: true }).click();
  await page.getByRole("button", { name: `Adopt this ${kind}` }).click();
  await expect(
    page.getByText(kind === "Habit" ? "Experiment started." : "Action adopted.")
  ).toBeVisible();
}

test("mark a Habit done on Today, before and after the JavaScript starts", async ({ page }) => {
  await signUp(page, 13);

  await page.goto("/today");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();

  await adopt(page, "Walk after lunch", "Habit");
  await adopt(page, "Book a dentist appointment", "Action");

  // Without JavaScript: the tick is a plain form post.
  const scripts = /\/_app\/immutable\/.*\.js$/;
  await page.route(scripts, (route) => route.abort());
  await page.goto("/today");
  const walk = page.getByRole("checkbox", { name: "Walk after lunch" });
  await expect(walk).not.toBeChecked();
  await expect(page.getByText("Day 1 of 21")).toBeVisible();
  await walk.click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(walk).toBeChecked();

  // With JavaScript.
  await page.unroute(scripts);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(walk).toBeChecked();
  await walk.click();
  await expect(walk).not.toBeChecked();
  await walk.click();
  await expect(walk).toBeChecked();
  await page.reload();
  await expect(walk).toBeChecked();

  const dentist = page.getByRole("checkbox", { name: "Book a dentist appointment" });
  await dentist.click();
  await expect(dentist).toBeChecked();

  // Phone width: nothing scrolls sideways, the tick targets are large, Today is in the bar.
  const box = await walk.locator(".box").boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" })
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Adoption Queue (0)" })).toBeVisible();

  // The Habit was adopted today, so yesterday has nothing to mark.
  await page.getByRole("link", { name: "Yesterday" }).click();
  await expect(page.getByText("No Habits scheduled for this day.")).toBeVisible();
});
