// M2 ticket 05: an Experiment reaches its end (the test server moves this
// user's clock forward), is reviewed and kept; the Habit is then stopped and put
// back in the Adoption Queue.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("review an Experiment at its end, then stop the Habit and queue it again", async ({
  page,
}) => {
  await signUp(page, 14);

  await page.goto("/practices/new");
  await page.getByLabel("Title").fill("Stretch before bed");
  await page.getByLabel("Habit").check();
  await page.getByLabel("Why").fill("To sleep better.");
  await page.getByRole("button", { name: "Add to my queue" }).click();
  await expect(page.getByText("Checking risk…")).toBeHidden({ timeout: 30_000 });
  await page.getByRole("link", { name: "Adopt", exact: true }).click();
  await page.getByLabel("Experiment length (days)").fill("7");
  await page.getByRole("button", { name: "Adopt this Habit" }).click();
  await expect(page.getByText("Day 1 of 7 · done on 0 of 1 scheduled days")).toBeVisible();
  await expect(page.getByRole("link", { name: "Review now" })).toBeVisible();

  await page.goto("/today");
  await page.getByRole("checkbox", { name: "Stretch before bed" }).click();
  await expect(page.getByRole("checkbox", { name: "Stretch before bed" })).toBeChecked();

  // Six days later: the Experiment's last day.
  const moved = await page.request.post("/api/test/clock", { data: { days: 6 } });
  expect(moved.status()).toBe(204);
  await page.goto("/today");
  await expect(
    page.getByText("Your Experiment with “Stretch before bed” has ended.")
  ).toBeVisible();
  await expect(page.getByText("Day 7 of 7")).toBeVisible();
  await page.getByRole("link", { name: "Review it" }).click();

  await expect(
    page.getByRole("heading", { name: "How did “Stretch before bed” go?" })
  ).toBeVisible();
  await expect(page.getByText("done on 1 of 7 scheduled days")).toBeVisible();
  await expect(page.getByText("To sleep better.")).toBeVisible();
  // The adjust fields appear only for "Adjust and try again".
  await expect(page.getByLabel("Title", { exact: true })).toBeHidden();
  await page.getByLabel(/Adjust and try again/).check();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  await page.getByLabel(/Keep it/).check();
  await expect(page.getByLabel("Title", { exact: true })).toBeHidden();
  await page.getByLabel("What did you notice?").fill("Easy once it was a routine.");
  await page.getByRole("button", { name: "Save review" }).click();

  await expect(page.getByText("It's now an Established Habit.")).toBeVisible();
  await expect(page.getByText("Habit · Established")).toBeVisible();
  await expect(page.getByText("Done on 1 of the last 7 scheduled days")).toBeVisible();
  await page.goto("/today");
  await expect(page.getByText(/has ended/)).toHaveCount(0);

  // Established Habits stay on Today.
  await expect(page.getByRole("checkbox", { name: "Stretch before bed" })).toBeVisible();
  await page.goto("/practices");
  await page.getByRole("link", { name: "Stretch before bed" }).click();
  await page.getByRole("button", { name: "Stop this Habit" }).click();
  await expect(page.getByText("Stopped. It no longer appears on Today.")).toBeVisible();
  await page.getByRole("button", { name: "Put back in the Adoption Queue" }).click();
  await expect(page.getByText("Back in the Adoption Queue.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Adopt", exact: true })).toBeVisible();
});
