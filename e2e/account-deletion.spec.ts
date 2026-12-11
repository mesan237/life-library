// Ticket 22: delete the account from Settings, then cancel by signing in.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("deleting the account signs out, and signing in during the grace period can cancel it", async ({
  page,
}) => {
  const account = await signUp(page, 6);
  const text = `Kept through a cancelled deletion ${String(Date.now())}`;
  await page.goto("/capture");
  await page.getByLabel("What did you learn?").fill(text);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);

  // Settings offers the export, then asks for DELETE.
  await page.goto("/settings");
  const panel = page.getByRole("region", { name: "Delete my account" });
  await expect(panel.getByRole("link", { name: "export your data" })).toBeVisible();
  await panel.getByLabel("Type DELETE to confirm").fill("delete it");
  await panel.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Type DELETE to confirm.");

  await panel.getByLabel("Type DELETE to confirm").fill("DELETE");
  await panel.getByRole("button", { name: "Delete my account" }).click();

  // Signed out, with the date.
  await expect(page).toHaveURL(/\/sign-in\?deletion=/);
  await expect(page.getByRole("status")).toContainText("Your account will be deleted on");
  await expect(page.getByRole("status")).toContainText("Sign in before then to cancel.");
  await page.goto("/library");
  await expect(page).toHaveURL(/\/sign-in$/);

  // Signing in leads to the deletion page, and only there.
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/deletion$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your account is scheduled for deletion"
  );
  await page.goto("/capture");
  await expect(page).toHaveURL(/\/deletion$/);
  expect((await page.request.post("/api/captures", { data: { text: "x" } })).status()).toBe(401);

  // Cancel: back to normal, with everything still there.
  await page.getByRole("button", { name: "Cancel deletion" }).click();
  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByRole("status").filter({ hasText: "Deletion cancelled" })).toBeVisible();
  await expect(page.getByText(text)).toHaveCount(1);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings$/);
});
