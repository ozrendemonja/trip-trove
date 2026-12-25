import { expect, test } from "@playwright/test";

const storyUrl = (story: string): string =>
  `http://localhost:6006/iframe.html?id=features-my-trip-mytrip--${story}&viewMode=story&embed=true`;

const attractionFactsStory =
  "attraction-facts-open-from-details-or-scheduled-names";

for (const { item, venue, end } of [
  { item: "Ravioli", venue: "Bar Roma", end: "09:30" },
  { item: "Limoncello", venue: "Luna Cafe", end: "11:30" }
]) {
  test(`Dragging ${item} from Unscheduled onto ${venue} shares the venue's time`, async ({
    page
  }) => {
    await page.goto(storyUrl("food-and-drink-at-venues"));
    await page.getByRole("button", { name: "Itinerary", exact: true }).click();
    const source = page.getByRole("article", { name: item });
    const entry = page.getByRole("listitem", { name: venue, exact: true });
    const target = entry.getByRole("button", { name: venue, exact: true });
    const gap = page.getByText("1h 30m free");
    await source.getByText(/^(Food|Drink)$/).hover();
    await page.mouse.down();
    // After entering each target, move again to dispatch a native dragover.
    await gap.hover();
    await gap.hover();
    await expect(
      page.getByRole("listitem", { name: "Drop before Luna Cafe" })
    ).toBeVisible();
    await target.hover();
    await target.hover();
    await expect(page.getByRole("listitem", { name: /^Drop / })).toHaveCount(0);
    await page.mouse.up();

    const members = entry.getByRole("list", {
      name: `Grouped attractions on ${venue}`
    });
    await expect(
      members.getByRole("button", { name: item, exact: true })
    ).toBeVisible();
    await expect(source).toHaveCount(0);
    await expect(members).not.toContainText(/0 min|brief stop|cannot verify/i);
    await expect(
      entry.getByRole("textbox", { name: `End clock for ${venue}` })
    ).toHaveValue(end);
    await members.getByRole("button", { name: `Actions for ${item}` }).click();
    await expect(
      page.getByRole("menuitem", { name: "Remove from group" })
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: /Edit contribution|Extract to day/ })
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await members.getByRole("button", { name: item, exact: true }).click();
    const facts = page.getByRole("dialog");
    await expect(facts.getByRole("region", { name: "Trip data" })).toBeVisible();
    await expect(facts).not.toContainText(
      /Working hours|Visit duration|Grouped duration contribution/
    );
  });
}

test("Dropping food into a gap still starts a separate visit", async ({
  page
}) => {
  await page.goto(storyUrl("food-and-drink-at-venues"));
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  await page
    .getByRole("article", { name: "Ravioli" })
    .getByText("Food", { exact: true })
    .dragTo(page.getByText("1h 30m free"));

  const draft = page.getByRole("form", { name: "Add Ravioli" });
  await expect(draft.getByLabel("Start clock")).toHaveValue("09:30");
  await expect(draft.getByLabel("Visit duration")).toBeVisible();
});

test("Reveal the gap add button on hover or keyboard focus without moving the gap", async ({
  page
}) => {
  await page.goto(storyUrl(attractionFactsStory));
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const gap = page.getByText("1h 30m free");
  const add = page.getByRole("button", { name: "Add item after Museum" });
  await expect(add).toHaveCSS("opacity", "0");
  const position = await gap.boundingBox();
  await gap.hover();
  await expect(add).toHaveCSS("opacity", "1");
  await expect(gap).toBeInViewport();
  expect(await gap.boundingBox()).toEqual(position);
  const transfer = page.getByRole("button", {
    name: "Add transfer from Museum to Garden"
  });
  await transfer.hover();
  await expect(add).toHaveCSS("opacity", "0");
  await transfer.focus();
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await expect(add).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitem", { name: "Transport..." })
  ).toBeVisible();
});

test("Grouped attraction actions stay on the row and appear on hover or keyboard focus", async ({
  page
}) => {
  await page.goto(
    storyUrl("reorders-grouped-attractions-without-changing-the-host-clock")
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const members = page.getByRole("list", {
    name: "Grouped attractions on Museum"
  });
  const name = members.getByRole("button", { name: "Courtyard", exact: true });
  const actions = members.getByRole("button", {
    name: "Actions for Courtyard"
  });
  await expect(actions).toHaveCSS("opacity", "0");
  await name.hover();
  await expect(actions).toHaveCSS("opacity", "1");
  const nameBottom = await name.evaluate(
    (el) => el.getBoundingClientRect().bottom
  );
  expect(
    await actions.evaluate((el) => el.getBoundingClientRect().top)
  ).toBeLessThan(nameBottom);
  await page.getByRole("button", { name: "Itinerary", exact: true }).hover();
  await expect(actions).toHaveCSS("opacity", "0");
  await name.focus();
  await page.keyboard.press("Tab");
  await expect(actions).toBeFocused();
  await expect(actions).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitem", { name: "Edit contribution..." })
  ).toBeVisible();
});

test("An unscheduled attraction's add button appears on hover or keyboard focus and stays while its menu is open", async ({
  page
}) => {
  await page.goto(storyUrl(attractionFactsStory));
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const cafe = page.getByRole("article", { name: "Luna Cafe" });
  const add = cafe.getByRole("button", { name: "Add Luna Cafe" });
  await cafe.scrollIntoViewIfNeeded();
  await expect(add).toHaveCSS("opacity", "0");
  const name = cafe.getByRole("button", { name: "Luna Cafe", exact: true });
  const namePosition = await name.boundingBox();
  await cafe.getByText("Visit duration: 30m").hover();
  await expect(add).toHaveCSS("opacity", "1");
  expect(await name.boundingBox()).toEqual(namePosition);
  const itinerary = page.getByRole("button", {
    name: "Itinerary",
    exact: true
  });
  await itinerary.hover();
  await expect(add).toHaveCSS("opacity", "0");
  await cafe.getByRole("button", { name: "Details for Luna Cafe" }).focus();
  await name.focus();
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await expect(add).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  const day = page.getByRole("menuitem", { name: "Jun 10, 2099" });
  await expect(day).toBeFocused();
  await day.hover();
  await expect(add).toHaveCSS("opacity", "1");
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await itinerary.hover();
  await page.keyboard.press("Tab");
  await expect(add).toHaveCSS("opacity", "0");
});

test("After scheduling on a narrow screen, the traveller returns to the same city", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto(
    storyUrl("schedules-four-attractions-without-reselecting-poznan")
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const pool = page.getByRole("region", { name: "Unscheduled attractions" });
  const city = pool.getByRole("heading", { name: /^Pozna/ });
  await pool.getByRole("button", { name: "Add Bamberka Fountain" }).click();
  await page.getByRole("menuitem", { name: /Jun 10, 2099/ }).click();
  const day = page.getByRole("article", { name: /Jun 10, 2099/ });
  const clock = day
    .getByRole("form", { name: "Add Bamberka Fountain" })
    .getByLabel("Start clock");
  await expect(clock).toBeFocused();
  await clock.fill("09:00");
  await clock.press("Enter");

  await expect(
    day.getByRole("listitem", { name: "Bamberka Fountain" })
  ).toHaveCount(1);
  await expect(city).toHaveAccessibleName(/9 4 Must see$/);
  await expect(city).toBeInViewport();
  await expect(city.getByRole("button")).toBeFocused();
});

test("Dragging an attraction to a day also keeps the traveller in its city", async ({
  page
}) => {
  await page.setViewportSize({ width: 1120, height: 640 });
  await page.goto(
    storyUrl("schedules-four-attractions-without-reselecting-poznan")
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const pool = page.getByRole("region", { name: "Unscheduled attractions" });
  const day = page.getByRole("article", { name: /Jun 10, 2099/ });
  await pool
    .getByRole("article", { name: "Old Market Square" })
    .dragTo(day.getByText("Drag attractions here"));
  const clock = day
    .getByRole("form", { name: "Add Old Market Square" })
    .getByLabel("Start clock");
  await expect(clock).toBeFocused();
  await clock.fill("09:00");
  await clock.press("Enter");

  const city = pool.getByRole("heading", { name: /9 3 Must see$/ });
  await expect(city.getByRole("button")).toBeFocused();
  await expect(city).toBeInViewport();
});

test("An entry's start lock and actions appear on hover or keyboard focus while a fixed start stays visible", async ({
  page
}) => {
  await page.goto(storyUrl(attractionFactsStory));
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const museum = page.getByRole("listitem", { name: "Museum", exact: true });
  const lock = museum.getByRole("button", { name: "Lock start for Museum" });
  const actions = museum.getByRole("button", { name: "Actions for Museum" });
  const fixed = page.getByRole("button", { name: "Fixed start for Garden" });
  await expect(lock).toHaveCSS("opacity", "0");
  await expect(actions).toHaveCSS("opacity", "0");
  await expect(fixed).toHaveText("Fixed");
  await expect(fixed).toHaveCSS("opacity", "1");

  await museum.getByRole("button", { name: "Museum", exact: true }).hover();
  await expect(lock).toHaveText("Lock");
  await expect(lock).toHaveCSS("opacity", "1");
  await expect(actions).toHaveCSS("opacity", "1");
  const lockBox = await lock.boundingBox();
  const markerBox = await museum.getByTitle("Drag Museum").boundingBox();
  expect(lockBox!.x + lockBox!.width).toBeLessThanOrEqual(markerBox!.x);

  await page.getByRole("button", { name: "Itinerary", exact: true }).hover();
  await expect(lock).toHaveCSS("opacity", "0");
  await expect(actions).toHaveCSS("opacity", "0");
  await museum.getByRole("textbox", { name: "End clock for Museum" }).focus();
  await page.keyboard.press("Tab");
  await expect(lock).toBeFocused();
  await expect(lock).toHaveCSS("opacity", "1");
  await expect(actions).toHaveCSS("opacity", "1");
});

test.describe("Touch-only itinerary", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 }
  });

  for (const { title, story, button, menuItem } of [
    {
      title: "Tap the visible gap add button without hovering",
      story: attractionFactsStory,
      button: "Add item after Museum",
      menuItem: "Other item..."
    },
    {
      title: "Tap a grouped attraction's actions without hovering",
      story: "reorders-grouped-attractions-without-changing-the-host-clock",
      button: "Actions for Courtyard",
      menuItem: "Edit contribution..."
    },
    {
      title: "Tap an unscheduled attraction's add button without hovering",
      story: attractionFactsStory,
      button: "Add Luna Cafe",
      menuItem: "Jun 10, 2099"
    }
  ]) {
    test(title, async ({ page }) => {
      await page.goto(storyUrl(story));
      await page.getByRole("button", { name: "Itinerary", exact: true }).tap();
      const trigger = page.getByRole("button", { name: button });
      await expect(trigger).toHaveCSS("opacity", "1");
      await trigger.tap();
      await expect(
        page.getByRole("menuitem", { name: menuItem })
      ).toBeVisible();
    });
  }

  test("Tap an entry's start lock without hovering", async ({ page }) => {
    await page.goto(storyUrl("locks-and-unlocks-the-start-from-the-keyboard"));
    await page.getByRole("button", { name: "Itinerary", exact: true }).tap();
    const lock = page.getByRole("button", { name: "Lock start for Museum" });
    await expect(lock).toHaveCSS("opacity", "1");
    await expect(
      page.getByRole("button", { name: "Actions for Museum" })
    ).toHaveCSS("opacity", "1");
    await lock.tap();
    const fixed = page.getByRole("button", { name: "Fixed start for Museum" });
    await expect(fixed).toHaveAttribute("aria-pressed", "true");
    await expect(fixed).toHaveText("Fixed");
  });
});

test("Drag an unscheduled attraction card into a gap in the scaled comparison frame", async ({
  page
}) => {
  const url = storyUrl(attractionFactsStory);
  // Storybook 11 requires a local parent origin instead of about:blank.
  const comparison = new URL("/comparison.html", url).href;
  await page.route(comparison, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<iframe title="Current app" src="${url}"
        style="width:1440px;height:1100px;border:0;transform-origin:top left;transform:scale(.55)"></iframe>`
    })
  );
  await page.goto(comparison);
  const app = page.getByTitle("Current app").contentFrame();
  await app.getByRole("button", { name: "Itinerary", exact: true }).click();
  const cafe = app.getByRole("article", { name: "Luna Cafe" });
  const body = cafe.getByText("Visit duration: 30m");
  await body.click();
  await expect(app.getByRole("dialog")).toHaveCount(0);

  const details = cafe.getByRole("button", { name: "Details for Luna Cafe" });
  await details.click();
  const facts = app.getByRole("dialog", { name: "Luna Cafe" });
  await expect(facts.getByText("Eatery", { exact: true })).toBeVisible();
  await expect(facts).toHaveCSS("opacity", "1");
  await facts.getByRole("button", { name: "Close", exact: true }).click();
  await expect(details).toBeFocused();

  await body.dragTo(app.getByText("1h 30m free"));
  const draft = app.getByRole("form", { name: "Add Luna Cafe" });
  await expect(draft.getByLabel("Start clock")).toHaveValue("09:30");
  await expect(draft.getByLabel("Start clock")).toBeFocused();
  await expect(app.getByRole("dialog")).toHaveCount(0);
  await expect(app.getByRole("menu")).toHaveCount(0);
});

test("Drag a scheduled attraction by its name to another day without activating the name", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    storyUrl("reorders-by-keyboard-and-drags-to-another-day-with-focus")
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const firstDay = page.getByRole("article", { name: /Jun 10, 2099/ });
  const nextDay = page.getByRole("article", { name: /Jun 11, 2099/ });
  await firstDay
    .getByRole("button", { name: "Museum", exact: true })
    .dragTo(nextDay.getByText("Drag attractions here"));

  await expect(nextDay.getByRole("listitem", { name: "Museum" })).toBeFocused();
  await expect(firstDay.getByRole("listitem", { name: "Museum" })).toHaveCount(
    0
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);
});
