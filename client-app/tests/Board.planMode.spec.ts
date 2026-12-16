import { test, expect, type Page } from "@playwright/test";

test("Show board in Plan mode without manual checkboxes", async ({ page }) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-ai-table-components-board--plan-mode"
  );

  await expect(page.getByText("Eiffel Tower")).toBeVisible();
  await expect(page.getByRole("button", { name: /Plan/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

async function boardGeometry(page: Page) {
  const cards = await page.locator(".attraction-item").evaluateAll((items) =>
    items.map((card) => ({
      card: card.getBoundingClientRect().toJSON(),
      name: card
        .querySelector(".attraction-name")!
        .getBoundingClientRect()
        .toJSON()
    }))
  );
  return { cards, scroll: await page.evaluate(() => window.scrollY) };
}

for (const width of [1280, 541, 480, 421, 320]) {
  test(`Plan keeps the filtered board in place at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 440 });
    await page.goto(
      "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--plan-scheduled-cards-layout"
    );
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    const plan = page.getByRole("button", { name: "Plan", exact: true });
    await expect(edit).toBeEnabled();
    await page.keyboard.press("Alt+2");
    await expect(edit).toHaveAttribute("aria-current", "step");

    await page.getByRole("button", { name: "Collapse Nice" }).click();
    const filters = page.getByRole("button", { name: "Filters on demand" });
    await filters.click();
    const mustVisit = page.getByRole("combobox", { name: "Star status" });
    await mustVisit.selectOption({ label: "Starred" });
    await mustVisit.blur();
    const garden = page.getByRole("link", { name: /^Garden of the Royal/ });
    const closedCard = page.locator(".attraction-item").filter({ has: garden });
    const warning = await closedCard.evaluate((card) => {
      const { backgroundColor, boxShadow } = getComputedStyle(card);
      return { backgroundColor, boxShadow };
    });
    const history = page.getByLabel(/^Visited in "Spring visit to Monaco"/);
    await expect(history).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Unscheduled Museum" })
    ).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 180));
    const editGeometry = await boardGeometry(page);
    expect(editGeometry.scroll).toBeGreaterThan(0);
    expect(editGeometry.cards).toHaveLength(2);

    await page.keyboard.press("Alt+4");
    await expect(plan).toHaveAttribute("aria-current", "step");
    await expect(mustVisit).toHaveValue("true");
    await expect(
      page.getByRole("button", { name: "Expand Nice" })
    ).toBeVisible();
    const tag = page.getByRole("link", { name: "In itinerary · Day 11" });
    await expect(tag).toBeVisible();
    expect(await boardGeometry(page)).toEqual(editGeometry);

    await expect(closedCard).toHaveCSS(
      "background-color",
      warning.backgroundColor
    );
    await expect(closedCard).toHaveCSS("box-shadow", warning.boxShadow);
    const casino = page.locator(".attraction-item").filter({
      has: page.getByRole("link", { name: /Casino of Monte-Carlo/ })
    });
    await expect(casino).toHaveCSS("background-color", "rgb(241, 250, 241)");
    await expect(
      casino.getByRole("button", { name: "Copy attraction name" })
    ).toBeVisible();
    await expect(casino.getByTitle("Edit working hours")).toHaveCount(0);
    await expect(tag).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(tag).toHaveCSS("border-right-width", "0px");
    const tagBox = (await tag.boundingBox())!;
    const cardBox = (await closedCard.boundingBox())!;
    expect(tagBox.x + tagBox.width - (cardBox.x + cardBox.width)).toBeCloseTo(
      3
    );
    expect(tagBox.x + tagBox.width).toBeLessThan(width);
    const range = await garden.evaluate((name) => {
      const text = document.createRange();
      text.selectNodeContents(name);
      return [...text.getClientRects()].map((rect) => rect.right);
    });
    expect(range.length).toBeGreaterThan(1);
    expect(Math.max(...range)).toBeLessThan(tagBox.x);
    const historyBox = (await history.boundingBox())!;
    expect(historyBox.x + historyBox.width).toBeLessThan(tagBox.x);
    const summary = page
      .getByRole("status")
      .filter({ hasText: "12 in itinerary" });
    await expect(summary).toHaveText("12 in itinerary · 1 not in itinerary");
    const filterBox = (await filters.boundingBox())!;
    const summaryBox = (await summary.boundingBox())!;
    expect(summaryBox.y + summaryBox.height / 2).toBeCloseTo(
      filterBox.y + filterBox.height / 2
    );

    await page.keyboard.press("Alt+2");
    await expect(edit).toHaveAttribute("aria-current", "step");
    await expect(tag).toHaveCount(0);
    expect(await boardGeometry(page)).toEqual(editGeometry);

    await page.keyboard.press("Alt+4");
    await garden.focus();
    await page.keyboard.press("Tab");
    await expect(tag).toBeFocused();
    await expect(page.getByRole("tooltip")).toHaveText("Fri 20 Jun · 09:00");
  });
}
