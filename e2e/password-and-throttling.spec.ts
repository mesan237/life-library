// Ticket 03: "Forgot your password?", repeated sign-in attempts, and the Google
// buttons, which stay hidden while Google isn't configured (as in this test server).
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("the reset request answers the same whether or not the email has an account", async ({
  page,
}) => {
  const account = await signUp(page, 7);
  await page.context().clearCookies();

  for (const email of [account.email, `nobody-${crypto.randomUUID()}@example.org`]) {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "If an account uses this email, we've sent it a link to choose a new password. The link works for 1 hour."
    );
  }
});

test("a reset link that doesn't work says so and offers a new one", async ({ page }) => {
  await page.goto("/reset-password?token=not-a-real-token");
  await page.getByLabel("New password").fill("a brand new passphrase");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "This link has expired or has already been used."
  );
  await expect(page.getByRole("link", { name: "Ask for a new link" })).toBeVisible();
});

test("repeated failed sign-ins are throttled, even with the right password", async ({ page }) => {
  // This test's own client address, so other tests' attempts don't count.
  const octet = () => String(Math.floor(Math.random() * 254) + 1);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
  const account = await signUp(page, 8);
  await page.context().clearCookies();

  const attempt = async (password: string) => {
    await page.goto("/sign-in");
    await expect(async () => {
      await page.getByLabel("Email").fill(account.email);
      await expect(page.getByLabel("Email")).toHaveValue(account.email, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
  };

  for (let i = 0; i < 5; i++) {
    await attempt("wrong password!");
    await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
  }
  await attempt(account.password);
  await expect(page.getByRole("alert")).toHaveText(
    "Too many attempts. Try again in a few minutes."
  );
  await expect(page).toHaveURL(/\/sign-in/);
});

test("the Google buttons are hidden while Google sign-in isn't configured", async ({ page }) => {
  for (const path of ["/sign-in", "/sign-up"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  }
});
