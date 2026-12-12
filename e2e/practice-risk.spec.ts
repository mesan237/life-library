// M2 ticket 02: a Practice's wording is checked for risk in the background, and its
// page shows the result. The fake model calls "supplement" Elevated and "medication" High.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("the risk check marks Elevated and High Practices", async ({ page }) => {
  await signUp(page, 11);

  for (const [title, kind] of [
    ["Take a magnesium supplement", "elevated"],
    ["Stop my blood pressure medication", "high"],
  ] as const) {
    await page.goto("/practices/new");
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Action").check();
    await page.getByRole("button", { name: "Add to my queue" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    // The page refreshes itself while the check runs.
    if (kind === "elevated") {
      await expect(page.getByText("Elevated risk")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/supplements, diet or demanding exercise/)).toBeVisible();
    } else {
      await expect(page.getByText("Do not act on this without a health professional.")).toBeVisible(
        { timeout: 30_000 }
      );
      await expect(page.getByText("High risk")).toBeVisible();
    }
    await expect(page.getByText("Checking risk…")).toBeHidden();
  }

  await page.goto("/practices");
  const queue = page.getByRole("region", { name: /Adoption Queue/ });
  await expect(queue.getByText("Elevated risk")).toBeVisible();
  await expect(queue.getByText("High risk")).toBeVisible();
});
