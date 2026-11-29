import { test, expect } from "@playwright/test";

test("public marketplace loads without a client-side crash", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await expect(page.locator("body")).toContainText(/OreConnect|Mining|Marketplace/i);
  await expect(page.locator("body")).not.toContainText(/Internal Server Error/i);
  expect(pageErrors).toEqual([]);
});

test("main navigation remains usable on a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("body")).toContainText(/OreConnect|Mining|Marketplace/i);
  const horizontalOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(horizontalOverflow).toBe(false);
});


test("launch copy does not advertise postponed jobs or escrow", async ({ page }) => {
  await page.goto("/");
  const body = page.locator("body");
  await expect(body).not.toContainText(/Jobs & recruitment/i);
  await expect(body).not.toContainText(/escrow-protected|escrow is enabled/i);
  await expect(body).toContainText(/logistics|transport/i);
});
