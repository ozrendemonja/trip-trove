import { test, expect, type Locator, type Page } from "@playwright/test";

const cardFor = (page: Page, name: string): Locator =>
  page
    .locator(".attraction-item")
    .filter({ has: page.getByRole("link", { name }) });

test.beforeEach(async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-ai-table-components-board--review-mode"
  );
  await expect(
    page.getByRole("button", { name: "Review", exact: true })
  ).toHaveAttribute("aria-current", "step");
});

test("Attractions outside the Excluded column offer a rating and start unrated", async ({
  page
}) => {
  const tower = cardFor(page, "Eiffel Tower");
  await expect(tower.getByRole("radio")).toHaveCount(5);
  await expect(tower.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(tower.getByRole("status")).toHaveText(
    "If you went, how was it?"
  );

  const excluded = cardFor(page, "La Défense Grande Arche");
  await expect(excluded).toBeVisible();
  await expect(excluded.getByRole("radiogroup")).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

test("Meaning and actions fit a 274px card without moving it during preview", async ({
  page
}) => {
  await page.setViewportSize({ width: 1019, height: 900 });
  const tower = cardFor(page, "Eiffel Tower");
  const stars = tower.getByRole("radiogroup", { name: "Rating" });
  const meaning = tower.getByRole("status");
  const before = await tower.boundingBox();
  expect(before?.width).toBeCloseTo(274, 0);

  const meanings = [
    { name: "Disliked", text: "I didn't like it. Skip it." },
    { name: "Below Average", text: "It fell short. Not worth the time." },
    { name: "Average", text: "It was fine. Worth it if passing by." },
    { name: "Very Good", text: "I really enjoyed it. Worth seeing." },
    { name: "Excellent", text: "A highlight of the trip. A must see." }
  ];
  for (const { name, text } of meanings) {
    await stars.getByRole("radio", { name, exact: true }).hover();
    await expect(meaning).toContainText(text);
    expect(await tower.boundingBox()).toEqual(before);
  }
  await expect(stars.getByRole("radio", { checked: true })).toHaveCount(0);
  const rightOfStars = await stars.evaluate(
    (element) => element.getBoundingClientRect().right
  );
  const meaningLeft = await meaning.evaluate(
    (element) => element.getBoundingClientRect().left
  );
  expect(meaningLeft).toBeGreaterThan(rightOfStars);
  const starRows = await stars
    .getByRole("radio")
    .evaluateAll((radios) => [
      ...new Set(radios.map((radio) => radio.getBoundingClientRect().top))
    ]);
  expect(starRows).toHaveLength(1);

  const excellent = stars.getByRole("radio", { name: "Excellent" });
  await excellent.click();
  await expect(excellent).toBeChecked();
  await expect(tower).toHaveClass(/in-trip/);
  const actions = await tower
    .getByRole("button", {
      name: /^(Worth a revisit|\+ Review note|Clear rating)$/
    })
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const { left, right, top, height } = button.getBoundingClientRect();
        return { left, right, top, centerY: Math.round(top + height / 2) };
      })
    );
  expect(actions).toHaveLength(3);
  const [revisit, note, clear] = actions;
  expect(revisit.centerY).toBe(note.centerY);
  expect(clear.centerY).toBe(note.centerY);
  expect(revisit.right).toBeLessThan(note.left);
  expect(note.right).toBeLessThan(clear.left);
  const meaningBottom = await meaning.evaluate(
    (element) => element.getBoundingClientRect().bottom
  );
  expect(revisit.top).toBeGreaterThan(meaningBottom);
  const cardRight = await tower.evaluate(
    (element) => element.getBoundingClientRect().right
  );
  expect(clear.right).toBeLessThan(cardRight);
  await expect(tower).toHaveScreenshot();
});

test("One tap records each of the five ratings", async ({ page }) => {
  const ratings = [
    { attraction: "Eiffel Tower", rating: "Disliked" },
    { attraction: "Louvre Museum", rating: "Below Average" },
    { attraction: "Tower of London", rating: "Average" },
    { attraction: "Borough Market", rating: "Very Good" },
    { attraction: "Seine River Cruise", rating: "Excellent" }
  ];

  for (const { attraction, rating } of ratings) {
    const star = cardFor(page, attraction).getByRole("radio", {
      name: rating,
      exact: true
    });
    await star.click();
    await expect(star).toBeChecked();
  }
  for (const { attraction, rating } of ratings) {
    await expect(cardFor(page, attraction).getByRole("status")).toContainText(
      rating
    );
  }
  await expect(page).toHaveScreenshot({ fullPage: true });
});
