import { test, expect } from "@playwright/test";

test("Show spinner while city is loading", async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-continent-pages-list-attraction-listattraction--primary"
  );

  // The loading spinner is a second, labelled main until the list arrives.
  await page.getByRole("main", { name: "", exact: true }).waitFor();

  await expect(page).toHaveScreenshot();
});
