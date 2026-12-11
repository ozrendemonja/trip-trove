import { test, expect, type Locator, type Page } from "@playwright/test";

const cardFor = (page: Page, name: string): Locator =>
  page
    .locator(".attraction-item")
    .filter({ has: page.getByRole("link", { name }) });

test.beforeEach(async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-ai-table-components-board-review--saved-reviews"
  );
  await expect(page.getByRole("link", { name: "Eiffel Tower" })).toBeVisible();
});

test("A saved rating shows its meaning, review note and revisit choice", async ({
  page
}) => {
  const tower = cardFor(page, "Eiffel Tower");
  await expect(tower.getByRole("radio", { name: "Excellent" })).toBeChecked();
  await expect(tower.getByRole("status")).toContainText(
    "A highlight of the trip. A must see."
  );
  await expect(tower.getByText("Stunning sunset views")).toBeVisible();
  await expect(tower.getByText(/Book summit tickets in advance/)).toBeVisible();
  await expect(
    tower.getByRole("button", { name: "Worth a revisit" })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveScreenshot();
});

test("A saved rating without a note offers to add one", async ({ page }) => {
  const montmartre = cardFor(page, "Montmartre");
  await expect(
    montmartre.getByRole("radio", { name: "Very Good" })
  ).toBeChecked();
  await expect(
    montmartre.getByRole("button", { name: "+ Review note" })
  ).toBeVisible();
  await expect(
    montmartre.getByRole("button", { name: "Edit review note" })
  ).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

test("Clear rating removes only the review, not the trip note or attraction", async ({
  page
}) => {
  const tower = cardFor(page, "Eiffel Tower");
  await expect(tower.getByText("Stunning sunset views")).toBeVisible();
  await tower.getByRole("button", { name: "Clear rating" }).click();

  await expect(tower.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(tower.getByRole("status")).toHaveText(
    "If you went, how was it?"
  );
  await expect(tower.getByText("Stunning sunset views")).toHaveCount(0);
  await expect(tower.getByText(/Book summit tickets in advance/)).toBeVisible();
  await expect(
    tower.getByRole("button", { name: "Worth a revisit" })
  ).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

test("After rating, the review note saves and the revisit chip turns yellow", async ({
  page
}) => {
  const louvre = cardFor(page, "Louvre Museum");
  const star = louvre.getByRole("radio", { name: "Very Good" });
  await star.click();
  await expect(star).toBeChecked();
  const revisit = louvre.getByRole("button", { name: "Worth a revisit" });
  await expect(revisit).toHaveAttribute("aria-pressed", "false");
  await expect(revisit).toHaveCSS("border-top-style", "dashed");

  await louvre.getByRole("button", { name: "+ Review note" }).click();
  const note = louvre.getByRole("textbox", { name: "Review note" });
  await note.fill("  Must see Mona Lisa  ");
  await note.press("Meta+Enter");
  await expect(
    louvre.getByText("Must see Mona Lisa", { exact: true })
  ).toBeVisible();
  await expect(
    louvre.getByRole("button", { name: "Edit review note" })
  ).toBeVisible();
  await revisit.click();
  await page.getByRole("link", { name: "Louvre Museum" }).hover();
  await expect(revisit).toHaveAttribute("aria-pressed", "true");
  await expect(revisit).toHaveCSS("background-color", "rgb(254, 199, 3)");
  await expect(revisit).toHaveCSS("font-weight", "600");
  await expect(page).toHaveScreenshot();
});

test("Clicking Worth a revisit works while leaving an empty review note", async ({
  page
}) => {
  const montmartre = cardFor(page, "Montmartre");
  await montmartre.getByRole("button", { name: "+ Review note" }).click();
  const revisit = montmartre.getByRole("button", { name: "Worth a revisit" });
  await revisit.scrollIntoViewIfNeeded();
  const center = await revisit.evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  try {
    await expect(revisit).toBeFocused();
  } finally {
    await page.mouse.up();
  }

  await expect(revisit).toHaveAttribute("aria-pressed", "true");
  await expect(
    montmartre.getByRole("button", { name: "+ Review note" })
  ).toBeVisible();
});

test("Clicking Clear rating while editing a review note clears the review", async ({
  page
}) => {
  const montmartre = cardFor(page, "Montmartre");
  await montmartre.getByRole("button", { name: "+ Review note" }).click();
  await montmartre
    .getByRole("textbox", { name: "Review note" })
    .fill("Worth the climb");
  await montmartre.getByRole("button", { name: "Clear rating" }).click();

  await expect(montmartre.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(montmartre.getByText("Worth the climb")).toHaveCount(0);
});

test("Clicking a star below an open review note saves both changes", async ({
  page
}) => {
  const tower = cardFor(page, "Eiffel Tower");
  await tower.getByRole("button", { name: "Edit review note" }).click();
  await tower
    .getByRole("textbox", { name: "Review note" })
    .fill("  Go at dusk  ");
  const louvreStar = cardFor(page, "Louvre Museum").getByRole("radio", {
    name: "Very Good"
  });
  await louvreStar.click();

  await expect(tower.getByText("Go at dusk", { exact: true })).toBeVisible();
  await expect(louvreStar).toBeChecked();
});
