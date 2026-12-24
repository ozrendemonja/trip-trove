import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-continent-pages-add-attraction-addattraction--primary"
  );

  await page.getByRole("heading", { name: "Add Attraction" });
});

test("Save button is disabled when no data is provided", async ({ page }) => {
  await page.getByRole("button").first().waitFor();

  await expect(page).toHaveScreenshot({ fullPage: true });
});

test.describe("Recording dates in a series", () => {
  test.use({ timezoneId: "Europe/Belgrade" });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-06-10T00:30:00+02:00"));
    await page.reload();
    await page.getByLabel("add one attraction").check();
  });

  test("the calendar allows dates through today after five days without reloading", async ({
    page
  }) => {
    const date = page.getByRole("combobox", {
      name: "Date of information recording"
    });
    await date.fill("Jun 10 2026");
    await date.press("Tab");
    await expect(date).toHaveValue("Wed Jun 10 2026");

    await page.clock.setFixedTime(new Date("2026-06-15T00:30:00+02:00"));
    await date.click();
    await expect(date).toHaveValue("Wed Jun 10 2026");
    const today = page.getByRole("gridcell", { name: "15, June, 2026" });
    await expect(today).toBeEnabled();
    await expect(
      page.getByRole("gridcell", { name: "16, June, 2026" })
    ).toBeDisabled();
    await today.click();
    await expect(date).toHaveValue("Mon Jun 15 2026");
  });

  test("typing into the focused field accepts the new local day but not tomorrow", async ({
    page
  }) => {
    const date = page.getByRole("combobox", {
      name: "Date of information recording"
    });
    await date.focus();
    await page.clock.setFixedTime(new Date("2026-06-15T00:30:00+02:00"));
    await date.fill("Jun 15 2026");
    await date.press("Tab");
    await expect(date).toHaveValue("Mon Jun 15 2026");

    await date.fill("Jun 16 2026");
    await date.press("Tab");
    await expect(page.getByText("Date must be today or earlier")).toBeVisible();
  });
});

test("Error is shown when attraction name is too long", async ({ page }) => {
  await page.getByLabel("Attraction name").fill("abcd".repeat(512) + "a");
  await page.getByRole("button", { name: "Cancel" }).focus();

  await expect(page).toHaveScreenshot({ fullPage: true });
});

test("Save button is enabled when only country, region, attraction name, category and type, info from and info recorded are provided", async ({
  page
}) => {
  await page.getByLabel("Select a country").fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();
  await page.getByLabel("Attraction is region level").check();
  await page.getByLabel("Select a region").fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();
  await page.getByLabel("Attraction name").fill("Casino Square");
  await page.getByRole("combobox", { name: "Attraction category" }).click();
  await page
    .getByRole("option", { name: "POINT_OF_INTEREST_AND_LANDMARK" })
    .click();
  await page.getByRole("combobox", { name: "Attraction type" }).click();
  await page.getByRole("option", { name: "STABLE" }).click();
  await page.getByLabel("Where information comes from").fill("Test info");
  await page
    .getByRole("combobox", { name: "Date of information recording" })
    .fill("Mon Feb 17 2025");
  await page.getByRole("button", { name: "Cancel" }).focus();

  await expect(page).toHaveScreenshot({ fullPage: true });
});

test("Suggestions are shown when searching a country", async ({ page }) => {
  await page.getByLabel("Select a country").fill("Mon");
  await expect(page.getByRole("menuitem", { name: "Monaco" })).toBeVisible();

  await expect(page).toHaveScreenshot({ fullPage: true });
});

test("Suggestions are shown when searching a city", async ({ page }) => {
  await page.getByLabel("Select a country").fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();
  await page.getByLabel("Select a city").fill("Mon");
  await expect(
    page.getByRole("menuitem", { name: "Monaco, Monaco, Monaco" })
  ).toBeVisible();

  await expect(page).toHaveScreenshot({ fullPage: true });
});

test("Suggestions are shown when searching where information comes from", async ({
  page
}) => {
  await page.getByLabel("Where information comes from").fill("Lon");
  await expect(
    page.getByRole("menuitem", { name: "Lonely Planet" })
  ).toBeVisible();

  await expect(page).toHaveScreenshot({ fullPage: true });
});
