import { expect, test, type Locator } from "@playwright/test";

const story =
  "http://localhost:6006/iframe.html?id=features-ai-table-components-board--explains-columns-in-every-expanded-location&viewMode=story&embed=true";

async function expectTextToFit(text: Locator, minimumLines = 1) {
  await expect(text).toBeInViewport({ ratio: 1 });
  const { fits, lines } = await text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const bounds = element.getBoundingClientRect();
    const rects = Array.from(range.getClientRects());
    return {
      fits: rects.every(
        ({ left, right, top, bottom }) =>
          left >= Math.max(0, bounds.left) - 1 &&
          right <=
            Math.min(document.documentElement.clientWidth, bounds.right) + 1 &&
          top >= bounds.top - 1 &&
          bottom <= bounds.bottom + 1
      ),
      lines: new Set(rects.map(({ top }) => top)).size
    };
  });
  expect(fits).toBe(true);
  expect(lines).toBeGreaterThanOrEqual(minimumLines);
}

test("Column help opens with Enter and Space and Escape returns focus", async ({
  page
}) => {
  await page.goto(story);
  const name = "About Top Attractions in Monaco";
  const button = page.getByRole("button", { name });
  const help = page.getByRole("dialog", { name });
  await button.waitFor();
  await expectTextToFit(
    page.getByText("These take priority over Secondary Spots.").first()
  );
  await page
    .getByRole("button", { name: "Remove all attractions from Monaco" })
    .focus();
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(help).toBeHidden();

  await page.keyboard.press("Enter");
  await expect(help).toBeVisible();
  const rows = help.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await expectTextToFit(row);
  }
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(button).toBeFocused();

  await page.keyboard.press("Space");
  await expect(help).toBeVisible();
  await page.getByRole("heading", { name: "Monaco", exact: true }).click();
  await expect(help).toBeHidden();
});

test.describe("Column help on a 320px touch screen", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test("Both explanations fit and an outside tap closes help", async ({
    page
  }) => {
    await page.goto(story);
    const name = "About Top Attractions in Bavaria";
    const button = page.getByRole("button", { name });
    const sentence = page
      .getByText("These take priority over Secondary Spots.")
      .last();
    await sentence.scrollIntoViewIfNeeded();
    await expectTextToFit(sentence, 2);
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.tap();

    const help = page.getByRole("dialog", { name });
    await expect(help).toBeInViewport({ ratio: 1 });
    const rows = help.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expectTextToFit(rows.nth(0));
    await expectTextToFit(rows.nth(1), 2);

    await page.getByRole("heading", { name: "Bavaria", exact: true }).tap();
    await expect(help).toBeHidden();
    await expect(button).toBeVisible();
  });
});
