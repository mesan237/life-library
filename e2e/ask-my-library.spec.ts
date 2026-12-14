// M3 ticket 04: Ask My Library. The development model answers from the first
// Discovery sent and cites it; the e2e server finds Discoveries by meaning with
// the stand-in embedder, and by any of the question's words.
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("ask a question, read the Answer with its citation, and delete it", async ({ page }) => {
  await signUp(page, 20);
  await page.goto("/capture");
  await page
    .getByLabel("What did you learn?")
    .fill("Magnesium in the evening may help people fall asleep faster.");
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);
  const discoveryPath = new URL(page.url()).pathname;

  await page.goto("/search");
  const ask = page.getByRole("region", { name: "Ask your library" });
  await ask.getByLabel("Ask your library").fill("Does magnesium help me fall asleep?");
  await ask.getByRole("button", { name: "Ask" }).click();
  await expect(page).toHaveURL(/question=/);

  // The page refreshes while the worker answers.
  await expect(ask.getByText(/A stand-in Answer from the development model/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(ask.getByText("From your library:")).toBeVisible();
  await expect(ask.getByRole("link", { name: "1", exact: true })).toHaveAttribute(
    "href",
    discoveryPath
  );
  await expect(
    ask.getByRole("link", { name: /Magnesium in the evening may help people fall asleep/ })
  ).toBeVisible();

  // Another question, then the earlier one is listed.
  await ask.getByLabel("Ask your library").fill("What about the weather on Mars?");
  await ask.getByRole("button", { name: "Ask" }).click();
  await expect(ask.getByText("Nothing in your library matches this question yet.")).toBeVisible({
    timeout: 30_000,
  });
  await ask.getByText("Earlier questions").click();
  await expect(
    ask.getByRole("link", { name: "Does magnesium help me fall asleep?" })
  ).toBeVisible();

  // Delete one, then all.
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/deleted/);
  await expect(ask.getByText("Does magnesium help me fall asleep?")).toBeVisible();
  await ask.getByRole("link", { name: "Delete all questions…" }).click();
  await expect(ask.getByText("Delete all your questions and Answers?")).toBeVisible();
  await ask.getByRole("button", { name: "Delete all questions" }).click();
  await expect(ask.getByText("Does magnesium help me fall asleep?")).toHaveCount(0);
});
