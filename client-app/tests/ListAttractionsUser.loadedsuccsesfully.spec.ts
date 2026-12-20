import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-continent-pages-list-attraction-user-listattractionuser--primary"
  );

  await page.getByRole("grid", { name: "Item details" }).waitFor();
  await expect(
    page.getByRole("gridcell", { name: "Vilnius Old Town" })
  ).toBeVisible();
});

test("Show list of user attractions", async ({ page }) => {
  await expect(page).toHaveScreenshot();
});

test("Show list of filtered elements with unselected element when first time opened", async ({
  page
}) => {
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(
    page.getByRole("heading", { name: "Search filters" })
  ).toBeVisible();

  await expect(page).toHaveScreenshot();
});

test("Show all selected filter elements when multiple elements are selected", async ({
  page
}) => {
  const grid = page.getByRole("grid", { name: "Item details" });
  const filters = page.getByRole("button", { name: "Filters" });
  const heading = page.getByRole("heading", { name: "Search filters" });
  await expect(grid).toHaveAttribute("aria-busy", "false");
  for (const option of [
    "Countrywide",
    "Skip-Worthy Spots",
    "Traditional",
    "SPECIALITY_MUSEUM",
    "STABLE"
  ]) {
    await filters.click();
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: option }).click();
    await expect(filters).toBeVisible();
    // Each selection starts a new paged read after the dialog closes.
    await expect(grid).toHaveAttribute("aria-busy", "true");
    await expect(grid).toHaveAttribute("aria-busy", "false");
  }

  await filters.click();
  await expect(heading).toBeVisible();
  await expect(page).toHaveScreenshot();
});
