import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

test.use({ timezoneId: "America/Los_Angeles" });

const defaultStorybookUrl = "http://localhost:6006";
const savedHoursStory =
  "/iframe.html?id=features-my-trip-mytrip--reads-working-hours-on-saved-dates";

test("Undated cards show complete hours when they fit and keep the full rules available", async ({
  page,
  baseURL
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(
    `${baseURL ?? defaultStorybookUrl}/iframe.html?id=features-ai-table-components-board--reads-undated-working-hours`
  );
  const card = (name: string) =>
    page.getByRole("listitem").filter({
      has: page.getByRole("link", { name, exact: true })
    });
  const gallery = card("Gallery");
  const fullGalleryHours =
    "Mon 09:00\u201317:00 @16:00; Tue-Sun 09:00\u201317:00 @16:30";
  await expect(
    gallery.getByText(fullGalleryHours, { exact: true })
  ).toBeVisible();
  await expect(
    card("Old Square").getByRole("button", { name: "+ hours" })
  ).toBeVisible();

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(
    gallery.getByText("Varies by day", { exact: true })
  ).toBeVisible();
  await expect(
    gallery.getByText(fullGalleryHours, { exact: true })
  ).toBeHidden();

  const museum = card("Night Museum");
  const summary = "Varies by day \u00b7 Changes 1 Jul \u00b7 1 exception";
  await expect(museum.getByText(summary, { exact: true })).toBeVisible();
  const trigger = museum.getByRole("button", {
    name: `${summary}; Working hours for Night Museum`
  });
  await trigger.press("Enter");
  const rules = page.getByRole("dialog", {
    name: "Working hours for Night Museum"
  });
  await expect(rules.getByText(/Wed Unknown/)).toBeVisible();
  await expect(
    rules.getByText(/Tue 09:00.*@11:30.*14:00.*@17:00/)
  ).toBeVisible();
  await expect(rules.getByText("24 Jun 2027 to 6 Jul 2027")).toBeVisible();
  await expect(rules.getByText("Exception on 2 Jul 2027")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rules).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(
    gallery.getByText(fullGalleryHours, { exact: true })
  ).toBeVisible();
});

test("Dated hours follow the saved entry interval, not the browser date", async ({
  page,
  baseURL
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL ?? defaultStorybookUrl}${savedHoursStory}`);
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const row = (name: string) =>
    page.getByRole("listitem", { name, exact: true });
  const pager = page.getByRole("navigation", {
    name: "Itinerary day navigation"
  });
  const showDay = async (date: string) => {
    await pager.getByRole("button", { name: /^Day \d+ of 13$/ }).click();
    await page.getByRole("menuitem", { name: date, exact: true }).click();
  };
  const tuesday =
    "09:00-12:00 (last admission 11:30); 14:00-18:00 (last admission 17:00)";
  const dates = [
    [
      "Saturday, Jun 26, 2027",
      [
        ["Night Museum", "Fri 20:00 - Sat 02:00 (last admission Sat 01:00)"],
        ["Quiet museum", "Closed"],
        [
          "Late Saturday",
          "Fri 25 Jun 20:00 - Sat 26 Jun 02:00 (last admission Sat 01:00); 27 Jun 00-24"
        ]
      ]
    ],
    ["Sunday, Jun 27, 2027", [["Sunday brief stop", "00-24"]]],
    ["Monday, Jun 28, 2027", [["Closed Monday", "Closed"]]],
    ["Tuesday, Jun 29, 2027", [["Tuesday gallery", tuesday]]],
    ["Wednesday, Jun 30, 2027", [["Wednesday gallery", "Hours unknown"]]],
    ["Saturday, Jul 3, 2027", [["Second Saturday", "Closed"]]],
    [
      "Sunday, Jul 4, 2027",
      [
        [
          "Gallery residency",
          `4 Jul 00-24; 5 Jul 10:00-18:00 (last admission 17:00); 6 Jul ${tuesday}`
        ]
      ]
    ],
    [
      "Monday, Jul 5, 2027",
      [["Seasonal Monday", "10:00-18:00 (last admission 17:00)"]]
    ],
    [
      "Wednesday, Jul 7, 2027",
      [
        ["Exception opening", "11:00-15:00"],
        ["Midnight finish", "11:00-15:00"],
        ["Late visit", "7 Jul 11:00-15:00; 8 Jul hours unconfirmed"]
      ]
    ],
    [
      "Thursday, Jul 8, 2027",
      [
        [
          "Early gallery",
          "Wed 20:00 - Thu 02:00 (last admission Thu 01:00); other openings on 8 Jul unconfirmed"
        ],
        ["Beyond confirmed dates", "Hours unconfirmed for this date"]
      ]
    ]
  ] as const;
  for (const [date, visits] of dates) {
    await showDay(date);
    for (const [name, hours] of visits) {
      await expect(
        row(name).getByText(`Art museum \u00b7 ${hours}`, { exact: true })
      ).toBeVisible();
    }
  }
  await expect(
    row("No calendar").getByText("Art museum", { exact: true })
  ).toBeVisible();
  await expect(row("No calendar").getByText("Cannot verify:")).toBeVisible();
  await expect(
    row("No calendar").getByText("Working hours not recorded for Thu 8 Jul.")
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "10 warnings", exact: true })
  ).toBeVisible();

  await row("No calendar")
    .getByRole("button", { name: "No calendar", exact: true })
    .click();
  const noCalendar = page.getByRole("dialog", { name: "No calendar" });
  await expect(
    noCalendar
      .getByRole("term")
      .filter({ hasText: /^Working hours$/ })
      .locator("xpath=following-sibling::dd[1]")
  ).toHaveText("Not recorded");
  await noCalendar.getByRole("button", { name: "Close", exact: true }).click();

  await showDay("Tuesday, Jun 29, 2027");
  await expect(
    row("Lunch").getByText(/last admission|Working hours/i)
  ).toHaveCount(0);
  const tuesdayFact = row("Tuesday gallery").getByText(
    `Art museum \u00b7 ${tuesday}`,
    { exact: true }
  );
  const lineCount = await tuesdayFact.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element);
    return text.getClientRects().length;
  });
  expect(lineCount).toBeGreaterThan(1);

  await row("Lunch").getByRole("button", { name: "Cafe", exact: true }).click();
  const mealMember = page.getByRole("dialog", { name: "Cafe" });
  await expect(
    mealMember.getByText("Working hours", { exact: true })
  ).toHaveCount(0);
  await expect(mealMember.getByText("Usual week", { exact: true })).toHaveCount(
    0
  );
  await mealMember.getByRole("button", { name: "Close", exact: true }).click();

  await showDay("Wednesday, Jul 7, 2027");
  const alternative = page.getByRole("list", { name: "Alternative path" });
  const late = alternative.getByRole("listitem", { name: "Late visit" });
  await expect(late.getByText(/last admission Thu/)).toHaveCount(0);
  await expect(late.getByText("Definite conflict:")).toBeVisible();
  await expect(
    late.getByText("Closed on Wed 7 Jul, 23:30-24:00.")
  ).toBeVisible();
  await expect(
    late.getByText(
      "Cannot verify: Working hours unconfirmed on Thu 8 Jul, 00:00-00:30."
    )
  ).toBeVisible();
  await late
    .getByRole("button", { name: "Night gallery", exact: true })
    .click();
  const member = page.getByRole("dialog", { name: "Night gallery" });
  await expect(
    member.getByText(
      "Wed 7 Jul 20:00 - Thu 8 Jul 02:00 (last admission Thu 01:00); other openings on 8 Jul unconfirmed",
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    member.getByText("Confirmed dates", { exact: true })
  ).toBeVisible();
  await expect(member.getByText("5 min", { exact: true })).toBeVisible();
  await member.getByRole("button", { name: "Close", exact: true }).click();

  const poolCard = page.getByRole("article", { name: "Unscheduled gallery" });
  await expect(poolCard.getByText(/last admission|Working hours/i)).toHaveCount(
    0
  );
  await poolCard
    .getByRole("button", { name: "Details for Unscheduled gallery" })
    .click();
  const unscheduled = page.getByRole("dialog", { name: "Unscheduled gallery" });
  await expect(unscheduled.getByText(/Wed Unknown/)).toBeVisible();
});

test("A skipped hour preserves saved clocks and shows proven closing before admission uncertainty", async ({
  page,
  baseURL
}) => {
  await page.goto(
    `${baseURL ?? defaultStorybookUrl}/iframe.html?id=features-my-trip-mytrip--working-hours-across-skipped-hour`
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const main = page.getByRole("list", { name: "Main path" });
  await expect(
    main.getByRole("textbox", { name: /^Start clock for / })
  ).toHaveCount(2);
  const morning = main.getByRole("listitem", { name: "Morning gallery" });
  await expect(
    morning.getByRole("textbox", { name: "Start clock for Morning gallery" })
  ).toHaveValue("01:45");
  const morningEnd = morning.getByRole("textbox", {
    name: "End clock for Morning gallery"
  });
  await expect(morningEnd).toHaveValue("03:15");
  await expect(morningEnd).toHaveAccessibleDescription(
    /Planned length: 30 min\./
  );
  await expect(
    morning.getByText(/Definite conflict:|Cannot verify:/)
  ).toHaveCount(0);

  const later = main.getByRole("listitem", {
    name: "Gallery with a skipped cutoff"
  });
  await expect(later.getByText("Definite conflict:")).toHaveCount(1);
  await expect(
    later.getByText("Closes at 04:00. Planned end 04:15.")
  ).toBeVisible();
  await expect(
    later.getByText(
      "Cannot verify: Last admission cannot be verified for 03:20 on Sun 28 Mar."
    )
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("A repeated hour keeps both saved occurrences and only reports proven conflicts", async ({
  page,
  baseURL
}) => {
  await page.goto(
    `${baseURL ?? defaultStorybookUrl}/iframe.html?id=features-my-trip-mytrip--working-hours-across-repeated-hour`
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const main = page.getByRole("list", { name: "Main path" });
  await expect(
    main.getByRole("textbox", { name: /^Start clock for / })
  ).toHaveCount(2);
  const gallery = main.getByRole("listitem", { name: "Clock gallery" });
  await expect(
    gallery.getByRole("textbox", { name: "Start clock for Clock gallery" })
  ).toHaveValue("02:30");
  const galleryEnd = gallery.getByRole("textbox", {
    name: "End clock for Clock gallery"
  });
  await expect(galleryEnd).toHaveValue("02:30");
  await expect(galleryEnd).toHaveAccessibleDescription(
    /Planned length: 60 min\./
  );
  await expect(gallery.getByText("UTC+02:00", { exact: true })).toBeVisible();
  await expect(gallery.getByText("UTC+01:00", { exact: true })).toBeVisible();
  await expect(
    gallery.getByText(
      "Working hours uncertain on Sun 31 Oct, 02:30 UTC+02:00 - 02:30 UTC+01:00."
    )
  ).toBeVisible();

  const annex = main.getByRole("listitem", {
    name: "Annex with a repeated closing"
  });
  await expect(annex.getByText("Definite conflict:")).toHaveCount(1);
  await expect(
    annex.getByText("Entry is not possible at 02:35 on Sun 31 Oct.")
  ).toBeVisible();
  await expect(annex.getByText(/Closes at|Planned start/)).toHaveCount(0);

  const group = gallery.getByRole("list", {
    name: "Grouped attractions on Clock gallery"
  });
  const printRoom = page.getByRole("button", {
    name: "Clockwork print room",
    exact: true
  });
  const uncertain = group.getByRole("listitem").filter({ has: printRoom });
  await expect(uncertain.getByText("Cannot verify:")).toBeVisible();
  await expect(
    uncertain.getByText(/An admitting opening for a 20-minute stay is unconfirmed/)
  ).toBeVisible();
  const conflict = group.getByRole("listitem").filter({
    has: page.getByRole("button", { name: "Clocktower archive", exact: true })
  });
  await expect(conflict.getByText("Definite conflict:")).toBeVisible();
  await expect(conflict.getByText(/Closed throughout the host interval/)).toBeVisible();

  await expect(
    page.getByRole("button", { name: "Sunday, Oct 31, 2027: 4 warnings" })
  ).toBeVisible();
  await page.getByRole("button", { name: "4 warnings", exact: true }).click();
  const warnings = page.getByRole("tabpanel", { name: "Warnings (4)" });
  await expect(warnings.getByRole("listitem")).toHaveCount(4);
  await warnings.getByRole("button", { name: "Go to entry: Clockwork print room" }).click();
  await expect(printRoom).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download itinerary", exact: true }).click();
  const requested = await download;
  const document = unzipSync(await readFile(await requested.path()));
  const xml = strFromU8(document["word/document.xml"]);
  expect(xml).toContain("Clockwork print room");
  expect(xml).toContain("Clocktower archive");
  expect(xml).not.toMatch(/Cannot verify|Definite conflict/);
});

test("A grouped hours warning belongs to its alternative's start day and focuses the member", async ({
  page,
  baseURL
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `${baseURL ?? defaultStorybookUrl}/iframe.html?id=features-my-trip-mytrip--grouped-hours-on-an-overnight-alternative`
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Print Gallery", exact: true })
  ).toHaveCount(0);
  const warningCount = page.getByRole("button", {
    name: "1 warning",
    exact: true
  });
  await expect(warningCount).toBeVisible();
  await warningCount.click();
  const warnings = page.getByRole("tabpanel", { name: "Warnings (1)" });
  const warning = warnings.getByRole("listitem");
  await expect(warning).toHaveCount(1);
  await expect(warning.getByText("Print Gallery")).toBeVisible();
  await expect(warning.getByText("In Night Museum")).toBeVisible();
  const friday = "Friday, Jun 25, 2027";
  await expect(warning.getByText(friday)).toBeVisible();
  const reason =
    "No uninterrupted opening for a 20-minute stay from Fri 25 Jun 23:30 to Sat 26 Jun 00:30.";
  await expect(warning.getByText(reason)).toBeVisible();
  await warning
    .getByRole("button", { name: "Go to entry: Print Gallery" })
    .click();

  const day = page.getByRole("article", { name: friday });
  const alternative = day.getByRole("list", { name: "Alternative path" });
  const group = alternative.getByRole("list", {
    name: "Grouped attractions on Night Museum"
  });
  const member = group.getByRole("listitem").filter({
    has: page.getByRole("button", { name: "Print Gallery", exact: true })
  });
  await expect(
    member.getByRole("button", { name: "Print Gallery", exact: true })
  ).toBeFocused();
  await expect(member.getByText(reason)).toBeVisible();
  const meal = day.getByRole("listitem", { name: "Dinner" });
  await expect(
    meal.getByRole("button", { name: "Cafe", exact: true })
  ).toBeVisible();
  await expect(meal.getByText(/Definite conflict:|Cannot verify:/)).toHaveCount(
    0
  );

  const dayWarning = `${friday}: 1 warning`;
  await day.getByRole("button", { name: dayWarning }).click();
  const dayRows = page
    .getByRole("dialog", { name: dayWarning })
    .getByRole("listitem");
  await expect(dayRows).toHaveCount(1);
  await expect(dayRows.getByText("Print Gallery")).toBeVisible();
  await page.keyboard.press("Escape");

  const saturday = "Saturday, Jun 26, 2027";
  const pager = page.getByRole("navigation", {
    name: "Itinerary day navigation"
  });
  await pager.getByRole("button", { name: /^Day .* of 3$/ }).click();
  await page.getByRole("menuitem", { name: saturday }).click();
  const nextDay = page.getByRole("article", { name: saturday });
  await expect(nextDay).toBeVisible();
  await expect(nextDay.getByRole("button", { name: /warning/ })).toHaveCount(0);
});

test("Keyboard navigation reveals a warning on an off-screen alternative", async ({
  page,
  baseURL
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL ?? defaultStorybookUrl}${savedHoursStory}`);
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const date = "Wednesday, Jul 7, 2027";
  await expect(page.getByRole("article", { name: date })).toHaveCount(0);

  await page
    .getByRole("button", { name: "10 warnings", exact: true })
    .press("Enter");
  const warnings = page.getByRole("tabpanel", { name: "Warnings (10)" });
  await expect(warnings.getByRole("listitem")).toHaveCount(10);
  const jump = warnings.getByRole("button", {
    name: "Go to entry: Late visit"
  });
  await expect(jump).toBeVisible();
  await jump.press("Enter");

  const alternative = page
    .getByRole("article", { name: date })
    .getByRole("list", { name: "Alternative path" });
  await expect(
    alternative.getByRole("listitem", { name: "Late visit" })
  ).toBeFocused();
  await expect(
    page.getByRole("dialog", { name: "Itinerary check details" })
  ).toBeHidden();
});

test.describe("Touch navigation from a day warning", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("opens only that day's warnings and focuses the selected entry", async ({
    page,
    baseURL
  }) => {
    await page.goto(`${baseURL ?? defaultStorybookUrl}${savedHoursStory}`);
    await page.getByRole("button", { name: "Itinerary", exact: true }).tap();
    await page.getByRole("button", { name: "Day 1 of 13" }).tap();
    const date = "Wednesday, Jul 7, 2027";
    await page.getByRole("menuitem", { name: date }).tap();

    const day = page.getByRole("article", { name: date });
    const badge = `${date}: 2 warnings`;
    await day.getByRole("button", { name: badge }).tap();
    const warnings = page.getByRole("dialog", { name: badge });
    await expect(warnings.getByRole("listitem")).toHaveCount(2);
    const jump = warnings.getByRole("button", {
      name: "Go to entry: Late visit"
    });
    await expect(jump).toBeVisible();
    await jump.tap();

    const alternative = day.getByRole("list", { name: "Alternative path" });
    await expect(
      alternative.getByRole("listitem", { name: "Late visit" })
    ).toBeFocused();
    await expect(warnings).toBeHidden();
  });
});
