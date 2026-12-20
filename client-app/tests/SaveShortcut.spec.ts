import { test, expect } from "@playwright/test";

const LIST_CONTINENT_STORY =
  "http://localhost:6006/iframe.html?id=features-continent-pages-list-continent-listcontinent--primary";

// Fluent dialogs portal outside the story canvas, so scope queries to the
// dialog to avoid clashing with the list behind it.
const MODAL = '[role="dialog"]';

test.beforeEach(async ({ page }) => {
  await page.goto(LIST_CONTINENT_STORY);
  // Wait for the list to finish loading (spinner -> rows) before interacting.
  await expect(
    page.getByRole("button", {
      name: "Change value for Australia",
      exact: true
    })
  ).toBeVisible({ timeout: 15000 });
});

for (const { label, keys } of [
  { label: "Ctrl+S", keys: "Control+s" },
  { label: "Cmd+S", keys: "Meta+s" }
]) {
  test(`Saves the edited name when ${label} is pressed in the edit dialog`, async ({
    page
  }) => {
    await page
      .getByRole("button", { name: "Change value for Australia", exact: true })
      .click();

    const modal = page.locator(MODAL);
    await expect(
      modal.getByRole("heading", { name: "Modifying Australia" })
    ).toBeVisible();

    await modal.getByRole("textbox").fill("Australia updated");
    await expect(modal.getByRole("button", { name: "Update" })).toBeEnabled();

    await page.keyboard.press(keys);

    await expect(
      page.getByRole("button", {
        name: "Change value for Australia updated",
        exact: true
      })
    ).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByRole("button", {
        name: "Change value for Australia",
        exact: true
      })
    ).toBeHidden();
  });

  test(`Does not submit the edit dialog when ${label} is pressed with an invalid name`, async ({
    page
  }) => {
    await page
      .getByRole("button", { name: "Change value for Europe", exact: true })
      .click();
    const modal = page.locator(MODAL);
    await expect(
      modal.getByRole("heading", { name: "Modifying Europe" })
    ).toBeVisible();

    await modal.getByRole("textbox").fill("");
    await modal.getByRole("textbox").blur();
    await expect(modal.getByRole("button", { name: "Update" })).toBeDisabled();

    await page.keyboard.press(keys);

    await expect(
      modal.getByRole("heading", { name: "Modifying Europe" })
    ).toBeVisible();
    await expect(modal.getByRole("button", { name: "Update" })).toBeDisabled();
  });
}
