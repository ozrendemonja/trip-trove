import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("Day plans can be moved by tap and trip dates open from the submenu", async ({
  page
}) => {
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--day-move-planning"
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).tap();
  const actions = page.getByRole("button", {
    name: /Actions for .*Jun 10, 2099/
  });
  await expect(actions).toHaveCSS("opacity", "1");
  await actions.tap();
  await page.getByRole("menuitem", { name: "Move plans to" }).tap();
  await page.getByRole("menuitem", { name: "Change trip dates..." }).tap();

  const dates = page.getByRole("dialog", { name: "Edit Italy" });
  await expect(dates.getByRole("textbox", { name: "Trip name" })).toHaveValue(
    "Italy"
  );
  await dates.getByRole("button", { name: "Cancel" }).tap();

  await actions.tap();
  await page.getByRole("menuitem", { name: "Move plans to" }).tap();
  await page.getByRole("menuitem", { name: /Jun 13, 2099.*Empty/ }).tap();
  await expect(
    page.getByRole("heading", { name: /Jun 13, 2099/ })
  ).toBeFocused();
  await expect(page.getByRole("note", { name: "Day note" })).toHaveText(
    "Bring the tickets."
  );
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1600, height: 900 }, hasTouch: false });

  test("The quiet day menu stays visible only on hover, focus, or while open", async ({
    page
  }) => {
    await page.goto(
      "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--day-move-planning"
    );
    await page.getByRole("button", { name: "Itinerary", exact: true }).click();
    const source = page.getByRole("heading", { name: /Jun 10, 2099/ });
    const actions = page.getByRole("button", {
      name: /Actions for .*Jun 10, 2099/
    });
    await expect(actions).toHaveCSS("opacity", "0");
    await source.hover();
    await expect(actions).toHaveCSS("opacity", "1");
    await page.mouse.move(0, 0);
    await actions.focus();
    await expect(actions).toHaveCSS("opacity", "1");
    await expect(
      page.getByRole("heading", { name: /Jun 12, 2099/ })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Actions for .*Jun 12, 2099/ })
    ).toHaveCount(0);
    await actions.press("Enter");
    await expect(
      page.getByRole("menuitem", { name: "Move plans to" })
    ).toBeFocused();
    await expect(actions).toHaveCSS("opacity", "1");
  });
});
