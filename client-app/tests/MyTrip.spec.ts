import { test, expect, type Page } from "@playwright/test";

const openAddAttractions = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Prepare", exact: true }).click();
  await page
    .getByRole("button", { name: "Add attractions", exact: true })
    .click();
};

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2100-01-01T12:00:00Z"));
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--primary"
  );

  await expect(page.getByText("Italy")).toBeVisible();
});

test("Show trip name loaded from API", async ({ page }) => {
  await expect(page.getByText("Italy")).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Show back button to navigate to My Trips", async ({ page }) => {
  await expect(page.getByRole("button", { name: "My Trips" })).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Show search button for adding attractions", async ({ page }) => {
  await expect(
    page.getByRole("button", { name: "Add attractions" })
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Prepare", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add attractions" })
  ).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Show Edit and Plan steps in the header, not on Board", async ({
  page
}) => {
  const header = page.getByRole("region", { name: "Trip overview" });
  await expect(header.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Itinerary" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Plan" })).toBeVisible();
  await expect(
    page
      .locator(".attraction-board-wrapper")
      .getByRole("button", { name: /^(Prepare|Edit|Itinerary|Plan|Review)$/ })
  ).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

test("Show Review step for a loaded trip", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Review/i })).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Switch to Review mode from the trip header", async ({ page }) => {
  await page.getByRole("button", { name: /Review/i }).click();

  await expect(page.getByRole("button", { name: /Review/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
  await expect(page).toHaveScreenshot();
});

test("Switch to Review mode using Alt+5 keyboard shortcut", async ({
  page
}) => {
  await page.keyboard.press("Alt+5");

  await expect(page.getByRole("button", { name: /Review/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
});

test("Switch to Plan mode using Alt+4 keyboard shortcut on MyTrip", async ({
  page
}) => {
  await page.keyboard.press("Alt+4");

  await expect(page.getByRole("button", { name: /Plan/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
});

test("Switch back to Edit mode using Alt+2 keyboard shortcut on MyTrip", async ({
  page
}) => {
  await page.keyboard.press("Alt+5");
  await page.keyboard.press("Alt+2");

  await expect(page.getByRole("button", { name: /Edit/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
});

test("Cycle through all available trip steps using Ctrl+V", async ({
  page
}) => {
  await page.keyboard.press("Alt+2");

  await page.keyboard.press("Control+v");
  await expect(
    page.getByRole("button", { name: "Itinerary", exact: true })
  ).toHaveAttribute("aria-current", "step");
  await page.keyboard.press("Control+v");
  await expect(page.getByRole("button", { name: /Plan/i })).toHaveAttribute(
    "aria-current",
    "step"
  );

  await page.keyboard.press("Control+v");
  await expect(page.getByRole("button", { name: /Review/i })).toHaveAttribute(
    "aria-current",
    "step"
  );

  await page.keyboard.press("Control+v");
  await expect(page.getByRole("button", { name: /Prepare/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
  await page.keyboard.press("Control+v");
  await expect(page.getByRole("button", { name: /Edit/i })).toHaveAttribute(
    "aria-current",
    "step"
  );
});

test("Show search modal when search button is clicked", async ({ page }) => {
  await openAddAttractions(page);

  await expect(page.getByText("Modifying Trip Planner")).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Update button is disabled when no search item is selected", async ({
  page
}) => {
  await openAddAttractions(page);

  await expect(page.getByRole("button", { name: "Update" })).toBeDisabled();
  await expect(page).toHaveScreenshot();
});

test("Show search suggestions when typing in the search field", async ({
  page
}) => {
  await openAddAttractions(page);
  await page.getByRole("textbox", { name: "Search" }).fill("Mon");

  await expect(page.getByRole("menuitem", { name: "Monaco" })).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Attractions are loaded when search item is selected and Update is clicked", async ({
  page
}) => {
  await openAddAttractions(page);
  await page.getByRole("textbox", { name: "Search" }).fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();

  await expect(page.getByRole("button", { name: "Update" })).toBeEnabled();
  await page.getByRole("button", { name: "Update" }).click();

  await expect(page.getByText("Casino of Monte-Carlo")).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Search modal is closed when close icon is clicked", async ({ page }) => {
  await openAddAttractions(page);
  await expect(page.getByText("Modifying Trip Planner")).toBeVisible();

  await page.getByLabel("Close modify popup").click();

  await expect(page.getByText("Modifying Trip Planner")).toHaveCount(0);
  await expect(page).toHaveScreenshot();
});

test("Rate an attraction in Review mode after loading attractions", async ({
  page
}) => {
  await openAddAttractions(page);
  await page.getByRole("textbox", { name: "Search" }).fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();
  await page.getByRole("button", { name: "Update" }).click();

  await expect(page.getByText("Casino of Monte-Carlo")).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit", exact: true })
  ).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: /Review/i }).click();
  const attraction = page.locator(".attraction-item").filter({
    has: page.getByRole("link", { name: "Casino of Monte-Carlo" })
  });
  const excellent = attraction.getByRole("radio", { name: "Excellent" });
  await excellent.click();
  await expect(excellent).toBeChecked();
  await expect(
    attraction.getByRole("button", { name: "Clear rating" })
  ).toBeVisible();
  await expect(page).toHaveScreenshot();
});

test("Clear a rating in Review mode without removing the attraction", async ({
  page
}) => {
  await openAddAttractions(page);
  await page.getByRole("textbox", { name: "Search" }).fill("Mon");
  await page.getByRole("menuitem", { name: "Monaco" }).click();
  await page.getByRole("button", { name: "Update" }).click();

  await expect(page.getByText("Casino of Monte-Carlo")).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit", exact: true })
  ).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: /Review/i }).click();
  const attraction = page.locator(".attraction-item").filter({
    has: page.getByRole("link", { name: "Casino of Monte-Carlo" })
  });
  const excellent = attraction.getByRole("radio", { name: "Excellent" });
  await excellent.click();
  await expect(excellent).toBeChecked();
  await attraction.getByRole("button", { name: "Clear rating" }).click();

  await expect(excellent).not.toBeChecked();
  await expect(attraction.getByRole("status")).toHaveText(
    "If you went, how was it?"
  );
  await expect(page).toHaveScreenshot();
});

for (const scenario of [
  {
    timezone: "UTC",
    onEndDate: "2099-06-24T12:00:00Z",
    afterEndDate: "2099-06-25T00:00:00Z"
  },
  {
    timezone: "America/Los_Angeles",
    onEndDate: "2099-06-24T20:00:00Z",
    afterEndDate: "2099-06-25T07:00:00Z"
  }
]) {
  test.describe(scenario.timezone, () => {
    test.use({ timezoneId: scenario.timezone });

    test("Review becomes available only after the trip's end date", async ({
      page
    }) => {
      await page.clock.setFixedTime(new Date(scenario.onEndDate));
      await page.reload();
      const edit = page.getByRole("button", { name: "Edit", exact: true });
      const review = page.getByRole("button", { name: "Review", exact: true });
      await edit.click();
      await expect(review).toBeDisabled();
      await expect(review).toHaveAccessibleDescription("After the trip");
      await page.keyboard.press("Alt+5");
      await expect(edit).toHaveAttribute("aria-current", "step");

      await page.clock.setFixedTime(new Date(scenario.afterEndDate));
      await page.reload();
      await expect(review).toHaveAttribute("aria-current", "step");
      await expect(review).toBeEnabled();
    });
  });
}

for (const scenario of [
  {
    width: 768,
    story: "long-trip-name",
    tripName: "An Italian journey from the coast to the mountains"
  },
  { width: 1440, story: "header-card-owns-trip-steps", tripName: "Italy" }
]) {
  test(`Trip header fits and stays in place at ${scenario.width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width: scenario.width, height: 900 });
    await page.goto(
      `http://localhost:6006/iframe.html?id=features-my-trip-mytrip--${scenario.story}`
    );
    const header = page.getByRole("region", { name: "Trip overview" });
    const name = header.getByRole("heading", { name: scenario.tripName });
    const steps = header.getByRole("navigation", { name: "Trip steps" });
    await expect(name).toBeVisible();
    await expect(steps.getByRole("button", { name: "Review" })).toHaveAttribute(
      "aria-current",
      "step"
    );
    await steps.getByRole("button", { name: "Prepare", exact: true }).click();

    const nameBounds = await name.evaluate((element) => {
      const { left, right, bottom } = element.getBoundingClientRect();
      return { left, right, bottom };
    });
    const backRight = await header
      .getByRole("button", { name: "My Trips" })
      .evaluate((element) => element.getBoundingClientRect().right);
    const searchLeft = await header
      .getByRole("button", { name: "Add attractions" })
      .evaluate((element) => element.getBoundingClientRect().left);
    const stepsTop = await steps.evaluate(
      (element) => element.getBoundingClientRect().top
    );
    expect(nameBounds.left).toBeGreaterThan(backRight);
    expect(nameBounds.right).toBeLessThan(searchLeft);
    expect(nameBounds.bottom).toBeLessThanOrEqual(stepsTop);
    const headerBottom = await header.evaluate(
      (element) => element.getBoundingClientRect().bottom
    );
    const boardTop = await page
      .locator(".attraction-board-wrapper")
      .evaluate((element) => element.getBoundingClientRect().top);
    expect(boardTop - headerBottom).toBe(12);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      )
    ).toBe(true);

    const headerBounds = await header.boundingBox();
    const stepPositions = await steps
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const { x, y } = button.getBoundingClientRect();
          return { x, y };
        })
      );
    for (const step of ["Prepare", "Edit", "Itinerary", "Plan", "Review"]) {
      await steps.getByRole("button", { name: step, exact: true }).click();
      await expect(
        steps.getByRole("button", { name: step, exact: true })
      ).toHaveAttribute("aria-current", "step");
      expect(await header.boundingBox()).toEqual(headerBounds);
      expect(
        await steps.getByRole("button").evaluateAll((buttons) =>
          buttons.map((button) => {
            const { x, y } = button.getBoundingClientRect();
            return { x, y };
          })
        )
      ).toEqual(stepPositions);
    }

    await page.keyboard.press("Alt+3");
    const pager = header.getByRole("navigation", {
      name: "Itinerary day navigation"
    });
    await expect(pager).toBeVisible();
    const pagerLeft = await pager.evaluate(
      (element) => element.getBoundingClientRect().left
    );
    const nameRight = await name.evaluate(
      (element) => element.getBoundingClientRect().right
    );
    expect(nameRight).toBeLessThan(pagerLeft);
    await expect(
      page.getByRole("region", { name: "Itinerary days" })
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      )
    ).toBe(true);
  });
}

test("Unscheduled attractions fit beside the days and every card action is tabbable", async ({
  page
}) => {
  await page.setViewportSize({ width: 1120, height: 800 });
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--shows-unscheduled-attractions-in-board-order&viewMode=story&embed=true"
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const unscheduled = page.getByRole("region", {
    name: "Unscheduled attractions"
  });
  const days = page.getByRole("region", { name: "Itinerary days" });
  await expect(unscheduled.getByRole("article")).toHaveCount(6);
  await expect(days.getByRole("article")).toHaveCount(2);
  const dayCards = days.getByRole("article");
  expect(
    await dayCards
      .first()
      .evaluate((element) => element.getBoundingClientRect().bottom)
  ).toBe(
    await dayCards
      .last()
      .evaluate((element) => element.getBoundingClientRect().bottom)
  );
  const pager = page.getByRole("navigation", {
    name: "Itinerary day navigation"
  });
  await expect(
    pager.getByRole("button", { name: "Days 1–2 of 15" })
  ).toBeVisible();
  await pager.getByRole("button", { name: "Next day" }).click();
  await expect(
    pager.getByRole("button", { name: "Days 2–3 of 15" })
  ).toBeVisible();
  await pager.getByRole("button", { name: "Previous day" }).click();
  await pager.getByRole("button", { name: "Days 1–2 of 15" }).click();
  await page.getByRole("menuitem", { name: "Friday, Jun 20, 2025" }).click();
  await expect(
    pager.getByRole("button", { name: "Days 11–12 of 15" })
  ).toBeVisible();

  await page.setViewportSize({ width: 768, height: 800 });
  await expect(dayCards).toHaveCount(1);
  expect(
    await unscheduled.evaluate(
      (element) => element.getBoundingClientRect().right
    )
  ).toBeLessThan(
    await days.evaluate((element) => element.getBoundingClientRect().left)
  );

  await page.getByRole("button", { name: "Review", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Set initial time zone" })
  ).toBeFocused();
  for (const { heading, names } of [
    {
      heading: "Zurich 4 2 Must see",
      names: ["Zurich Zoo", "Arcade", "Greenhouse", "Viewpoint"]
    },
    { heading: "Athens 1", names: ["Temple"] },
    { heading: "Florence 1", names: ["Bistro"] }
  ]) {
    await page.keyboard.press("Tab");
    await expect(
      unscheduled.getByRole("button", { name: heading, exact: true })
    ).toBeFocused();
    for (const name of names) {
      await page.keyboard.press("Tab");
      await expect(
        unscheduled.getByRole("button", { name, exact: true })
      ).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(
        unscheduled.getByRole("button", { name: `Add ${name}`, exact: true })
      ).toBeFocused();
      for (const name of names) {
        const card = group.getByRole("article", { name, exact: true });
        for (const action of [
          card.getByRole("link", { name, exact: true }),
          card.getByRole("button", { name: `Copy name: ${name}` }),
          card.getByRole("button", { name: `Details for ${name}` }),
          card.getByRole("button", { name: `Add ${name}`, exact: true })
        ]) {
          await page.keyboard.press("Tab");
          await expect(action).toBeFocused();
        }
      }
    }
  }
  expect(
    await unscheduled.evaluate(
      (element) => element.scrollWidth <= element.clientWidth
    )
  ).toBe(true);

  await page.setViewportSize({ width: 480, height: 800 });
  await expect(days.getByRole("article")).toHaveCount(1);
  expect(
    await unscheduled.evaluate(
      (element) => element.getBoundingClientRect().bottom
    )
  ).toBeLessThan(
    await days.evaluate((element) => element.getBoundingClientRect().top)
  );
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    )
  ).toBe(true);
});

test("The current city stays visible while its rows scroll and the itinerary refreshes", async ({
  page
}) => {
  await page.setViewportSize({ width: 480, height: 640 });
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--shows-unscheduled-attractions-in-board-order&viewMode=story&embed=true"
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const pool = page.getByRole("region", { name: "Unscheduled attractions" });
  const city = pool.getByRole("heading", { name: "Zurich 4 2 Must see" });
  const zoo = pool.getByRole("article", { name: "Zurich Zoo" });
  const cityTop = () => city.evaluate((el) => el.getBoundingClientRect().top);
  const rowOffset = async () =>
    (await zoo.evaluate((el) => el.getBoundingClientRect().top)) -
    (await cityTop());
  await zoo.hover();
  const headingBeforeScroll = await cityTop();
  const rowBeforeScroll = await rowOffset();
  await page.mouse.wheel(0, 100);
  await expect.poll(rowOffset).toBeLessThan(rowBeforeScroll - 50);
  expect(await cityTop()).toBeCloseTo(headingBeforeScroll, 0);

  const scrolledRow = await rowOffset();
  const refresh = page.getByRole("button", { name: "Refresh itinerary" });
  await refresh.click();
  await expect(refresh).toBeEnabled();
  await expect.poll(rowOffset).toBeCloseTo(scrolledRow, 0);
  await expect(city).toBeInViewport();
});

test("Without unscheduled attractions, a readable keyboard route leads to Prepare at 320px", async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--goes-to-prepare-without-unscheduled-attractions&viewMode=story&embed=true"
  );
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const unscheduled = page.getByRole("region", {
    name: "Unscheduled attractions"
  });
  const prepare = unscheduled.getByRole("button", {
    name: "Find more attractions on the board"
  });
  await expect(prepare).toBeVisible();
  const bounds = await prepare.evaluate((button) => {
    const region = button.closest('[role="region"]');
    const regionBounds = region?.getBoundingClientRect();
    const buttonBounds = button.getBoundingClientRect();
    return {
      labelFits: button.scrollWidth <= button.clientWidth,
      insideRegion:
        regionBounds !== undefined && buttonBounds.right <= regionBounds.right,
      noHorizontalScroll:
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    };
  });
  expect(bounds).toEqual({
    labelFits: true,
    insideRegion: true,
    noHorizontalScroll: true
  });
  await prepare.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Add attractions", exact: true })
  ).toBeFocused();
});

test("Day stamps distinguish closed and selected days beside their hours, above Save", async ({
  page
}) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--saves-a-pasted-week-without-dropping-retained-rules&viewMode=story&embed=true"
  );
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByTitle("Edit working hours").click();
  const draft = page.getByRole("group", { name: "Working hours draft" });
  const line = draft.getByRole("textbox", { name: "Working hours" });
  await line.fill("Monday to Saturday from 9:00 AM to 11:00 PM");
  expect(
    await line.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight
    )
  ).toBe(true);
  await draft.getByRole("button", { name: "Details" }).click();
  const details = draft.getByRole("group", { name: "Working hours details" });
  const saturday = details.getByRole("button", {
    name: "Saturday",
    exact: true
  });
  const sunday = details.getByRole("button", { name: "Sunday" });
  const hours = details.getByRole("button", { name: "09:00\u201323:00" });
  const open = await saturday.evaluate(
    (el) => getComputedStyle(el).backgroundColor
  );
  await expect(sunday).not.toHaveCSS("background-color", open);
  await expect(sunday).toHaveAccessibleDescription(/Closed/);
  expect(await saturday.evaluate((el) => el.getBoundingClientRect().top)).toBe(
    await hours.evaluate((el) => el.getBoundingClientRect().top)
  );
  const save = draft.getByRole("button", { name: /^Save/ });
  await expect(save).toHaveText("Save");
  expect(
    await details.evaluate((el) => el.getBoundingClientRect().bottom)
  ).toBeLessThanOrEqual(
    await save.evaluate((el) => el.getBoundingClientRect().top)
  );

  await saturday.click();
  await expect(saturday).not.toHaveCSS("background-color", open);
  await expect(details.getByRole("button", { pressed: true })).toHaveCount(1);
  await hours.click();
  await expect(
    details.getByRole("button", { name: "Monday", pressed: true })
  ).toBeVisible();
  await expect(sunday).toHaveAttribute("aria-pressed", "false");
});

test.describe("Day stamps on a 320px touch screen", () => {
  test.use({ viewport: { width: 320, height: 800 }, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.goto(
      "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--saves-a-pasted-week-without-dropping-retained-rules&viewMode=story&embed=true"
    );
    await page.getByRole("button", { name: "Edit", exact: true }).tap();
  });

  test("A selected weekday accepts an entire range on its stamp row", async ({
    page
  }) => {
    const edit = page.getByTitle("Edit working hours");
    await edit.tap();
    const draft = page.getByRole("group", { name: "Working hours draft" });
    await draft.getByRole("textbox", { name: "Working hours" }).fill("09-17");
    await draft.getByRole("button", { name: "Details" }).tap();
    const details = draft.getByRole("group", { name: "Working hours details" });
    await details.getByRole("button", { name: "Monday" }).tap();
    const monday = details.getByRole("group", { name: "Edit Monday" });
    const top = (el: Element) => el.getBoundingClientRect().top;
    const hours = monday.getByRole("textbox", { name: "Hours for Monday" });
    const stamp = monday.getByRole("button", { name: "Monday", exact: true });
    const options = monday.getByRole("button", { name: "Options for Monday" });
    await expect(monday.getByRole("textbox")).toHaveCount(1);
    await expect(hours).toHaveValue("09:00\u201317:00");
    const hoursTop = await hours.evaluate(top);
    expect(Math.abs(hoursTop - (await stamp.evaluate(top)))).toBeLessThan(5);
    expect(
      Math.abs(hoursTop - (await options.evaluate(top)))
    ).toBeLessThan(5);

    await hours.fill("10-");
    await expect(hours).toHaveAttribute("aria-invalid", "true");
    await expect(
      draft.getByRole("button", { name: "Save", exact: true })
    ).toBeDisabled();
    await details.getByRole("button", { name: "Tuesday" }).tap();
    await details.getByRole("button", { name: "Monday" }).tap();
    await expect(hours).toHaveValue("10-");
    await hours.fill("10-18");
    await expect(
      draft.getByRole("button", { name: /^Save Mon 10:00.*Tue-Sun 09:00/ })
    ).toBeEnabled();

    await draft.getByRole("button", { name: "More options" }).tap();
    await draft.getByRole("button", { name: "Show all fields" }).tap();
    await expect(monday.getByRole("textbox", { name: "Opens" })).toHaveValue(
      "10:00"
    );
    await expect(
      details.getByRole("textbox", { name: "Last admission" })
    ).toHaveCount(7);
    const mondayClocks = await monday
      .getByRole("textbox")
      .evaluateAll((fields) =>
        fields.map((field) => field.getBoundingClientRect().top)
      );
    expect(new Set(mondayClocks).size).toBe(1);
    await expect(
      details.getByRole("group", { name: "Edit Sunday" })
    ).toBeInViewport();
    expect(await draft.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true
    );

    await draft.getByRole("button", { name: "More options" }).tap();
    await draft.getByRole("button", { name: "Group matching days" }).tap();
    await details.getByRole("button", { name: "Monday", exact: true }).tap();
    await hours.press("Enter");
    await edit.tap();
    await draft.getByRole("button", { name: "Details" }).tap();
    await details.getByRole("button", { name: "Monday", exact: true }).tap();
    await expect(hours).toHaveValue("10:00\u201318:00");
  });

  test("Keyboard and touch can correct the chosen opening without clipping the card", async ({
    page
  }) => {
    const card = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: "Night Museum" })
    });
    const edit = card.getByTitle("Edit working hours");
    await edit.focus();
    await page.keyboard.press("Enter");
    const line = card.getByRole("textbox", { name: "Working hours" });
    await expect(line).toBeFocused();
    await line.fill("Fri 09:00-14:00 @12:00, 13:00-18:00");
    const detailsButton = card.getByRole("button", { name: "Details" });
    await detailsButton.tap();
    const details = card.getByRole("group", { name: "Working hours details" });
    const friday = details.getByRole("button", { name: "Friday" });
    await friday.focus();
    await page.keyboard.press("Space");
    const day = details.getByRole("group", { name: "Edit Friday" });

    const options = day.getByRole("button", { name: "Options for Friday" });
    await options.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Opening details" }).press("Enter");
    await options.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("menuitem", { name: "Add opening" })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(options).toBeFocused();
    await expect(details).toBeVisible();

    const first = day.getByRole("group", { name: "Opening 1" });
    const second = day.getByRole("group", { name: "Opening 2" });
    const firstClockRows = await first
      .getByRole("textbox")
      .evaluateAll((fields) =>
        fields.map((field) => field.getBoundingClientRect().top)
      );
    expect(new Set(firstClockRows).size).toBe(1);
    const cutoff = second.getByRole("textbox", { name: "Last admission" });
    await expect(cutoff).toHaveValue("");
    await cutoff.tap();
    await expect(cutoff).toBeFocused();
    await cutoff.fill("13:30");
    await expect(
      first.getByRole("textbox", { name: "Last admission" })
    ).toHaveValue("12:00");
    await expect(cutoff).toBeInViewport({ ratio: 1 });
    expect(
      await day
        .getByRole("textbox")
        .evaluateAll((clocks) =>
          clocks.every((clock) => clock.scrollWidth <= clock.clientWidth)
        )
    ).toBe(true);
    expect(
      await details.evaluate((el) => {
        const { left, right } = el.getBoundingClientRect();
        return (
          left >= 0 &&
          right <= document.documentElement.clientWidth &&
          el.scrollWidth <= el.clientWidth
        );
      })
    ).toBe(true);

    await detailsButton.tap();
    await expect(details).toBeHidden();
    await expect(
      card.getByRole("button", {
        name: "Save Mon-Thu, Sat-Sun Closed; Fri 09:00\u201314:00 @12:00 \u00b7 13:00\u201318:00 @13:30"
      })
    ).toBeEnabled();
    await line.focus();
    await page.keyboard.press("Escape");
    await expect(edit).toBeFocused();
  });
});

test("Each Prepare save confirmation lasts exactly six seconds", async ({
  page
}) => {
  await openAddAttractions(page);
  const modal = page.getByRole("dialog", { name: "Modifying Trip Planner" });
  await modal.getByRole("textbox").fill("Lith");
  await modal.getByRole("menuitem", { name: "Lithuania" }).click();
  await modal.getByRole("button", { name: "Update", exact: true }).click();
  const header = page.getByRole("region", { name: "Trip overview" });
  const save = header.getByRole("button", { name: "Save to trip (1)" });
  await expect(save).toBeEnabled();

  await page.evaluate(() => {
    window.fetch = async () => new Response(null, { status: 204 });
  });
  await page.clock.install({ time: new Date("2100-01-01T12:00:00Z") });
  await page.clock.pauseAt(new Date("2100-01-01T12:00:01Z"));
  await save.click();
  await expect(
    header.getByText("1 change saved", { exact: true })
  ).toBeVisible();
  await page.clock.runFor(1000);

  const attraction = page.locator("li.attraction").filter({
    has: page.getByRole("link", { name: "Vilnius Old Town" })
  });
  const secondary = page.locator(".attraction-board-column").filter({
    has: page.getByRole("heading", { name: "Secondary Spots" })
  });
  await attraction.dragTo(secondary);
  await expect(save).toBeEnabled();
  await save.click();
  const confirmation = header.getByText("1 change saved", { exact: true });
  await expect(confirmation).toBeVisible();
  await page.clock.runFor(5999);
  await expect(confirmation).toBeVisible();
  await page.clock.runFor(1);
  await expect(confirmation).toHaveCount(0);
  await expect(
    header.getByText("All changes saved", { exact: true })
  ).toBeVisible();
});

test("Trip header stays put when a step adds the vertical scrollbar", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--header-card-owns-trip-steps"
  );
  const header = page.getByRole("region", { name: "Trip overview" });
  const edit = header.getByRole("button", { name: "Edit", exact: true });
  const review = header.getByRole("button", { name: "Review", exact: true });
  const attraction = page.locator(".attraction-item").filter({
    has: page.getByRole("link", { name: "Casino of Monte-Carlo" })
  });

  // Give Review real content tall enough to scroll, independently of form height.
  await review.click();
  await attraction.getByRole("radio", { name: "Excellent" }).click();
  await attraction.getByRole("button", { name: "+ Review note" }).click();
  const note = attraction.getByRole("textbox", { name: "Review note" });
  await note.fill("A useful observation from this visit.\n".repeat(7));
  await note.press("Control+Enter");
  const editNote = attraction.getByRole("button", { name: "Edit review note" });
  await expect(editNote).toBeVisible();

  await edit.click();
  await expect(edit).toHaveAttribute("aria-current", "step");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollHeight >
        document.documentElement.clientHeight
    )
  ).toBe(false);
  const before = await header.boundingBox();

  await review.click();
  await expect(editNote).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollHeight >
        document.documentElement.clientHeight
    )
  ).toBe(true);
  await expect(page.locator("html")).toHaveCSS("scrollbar-gutter", "stable");
  expect(await header.boundingBox()).toEqual(before);

  await edit.click();
  await expect(edit).toHaveAttribute("aria-current", "step");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollHeight >
        document.documentElement.clientHeight
    )
  ).toBe(false);
  expect(await header.boundingBox()).toEqual(before);
});
