// Ticket 21: "Export my data" in Settings downloads one JSON file.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { signUp } from "./helpers";

test("Export my data downloads the user's library as JSON", async ({ page }) => {
  await signUp(page, 5);
  const text = `Exported thought ${String(Date.now())}`;
  await page.goto("/capture");
  await page.getByLabel("What did you learn?").fill(text);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page).toHaveURL(/\/discoveries\//);

  await page.goto("/settings");
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export my data" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toMatch(/^life-library-export-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), "utf8")) as {
    format: string;
    formatVersion: number;
    captures: Array<{ text: string | null }>;
  };
  expect(file).toMatchObject({ format: "life-library-export", formatVersion: 1 });
  expect(file.captures.map((capture) => capture.text)).toEqual([text]);
});

test("the export needs a signed-in user", async ({ request }) => {
  const response = await request.get("/settings/export", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toBe("/sign-in");
});
