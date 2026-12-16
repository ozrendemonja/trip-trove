import { expect, test, type Page } from "@playwright/test";

const gallery = "Galleria Borghese";
const cafe = "Caffè & Musée des Arts et Traditions de Rome";
const google = "https://www.google.com/search?q=";
const storybook = "http://localhost:6006";

async function openUnscheduled(page: Page) {
  await page.goto(
    `${storybook}/iframe.html?id=features-my-trip-mytrip--unscheduled-lookup`,
    { waitUntil: "domcontentloaded" }
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  return page.getByRole("region", { name: "Unscheduled attractions" });
}

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route("https://www.google.com/**", (route) =>
      route.fulfill({ body: "Intercepted Google search" })
    );
});

test("the attraction names open encoded Google searches in a new tab", async ({
  page
}) => {
  const pool = await openUnscheduled(page);
  await expect(
    pool.getByText("Names open Google in a new tab.", { exact: true })
  ).toHaveCount(1);
  const link = pool.getByRole("link", { name: gallery });
  const href = `${google}Galleria%20Borghese%20Rome`;
  await expect(link).toHaveAttribute("href", href);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(pool.getByRole("link", { name: cafe })).toHaveAttribute(
    "href",
    `${google}Caff%C3%A8%20%26%20Mus%C3%A9e%20des%20Arts%20et%20Traditions%20de%20Rome%20Rome`
  );

  const opened = page.waitForEvent("popup");
  await link.click();
  const search = await opened;
  await expect(search).toHaveURL(href);
  await search.close();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pool.getByRole("article", { name: gallery })).toHaveAttribute(
    "aria-current",
    "true"
  );
});

test("the keyboard Copy action writes the exact name before announcing success", async ({
  page
}) => {
  const pool = await openUnscheduled(page);
  const requested = Promise.withResolvers<string>();
  const written = Promise.withResolvers<void>();
  await page.exposeFunction("writeAttractionName", (value: string) => {
    requested.resolve(value);
    return written.promise;
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: Reflect.get(window, "writeAttractionName") }
    });
  });

  const row = pool.getByRole("article", { name: gallery });
  const copy = row.getByRole("button", { name: `Copy name: ${gallery}` });
  await row.getByRole("link", { name: gallery }).focus();
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await requested.promise).toBe("Galleria Borghese");
  const status = pool.getByRole("status");
  await expect(status).toBeEmpty();

  written.resolve();
  await expect(status).toHaveText("Copied Galleria Borghese.");
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(copy).toBeFocused();
  expect(page.context().pages()).toEqual([page]);
  await expect(status).toBeEmpty();
  await expect(row).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Tab");
  await expect(
    row.getByRole("button", { name: `Details for ${gallery}` })
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    row.getByRole("button", { name: `Add ${gallery}` })
  ).toBeFocused();
});

for (const { problem, setupClipboard } of [
  {
    problem: "missing",
    setupClipboard: () => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
    }
  },
  {
    problem: "denied",
    setupClipboard: () => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: () =>
            Promise.reject(
              new DOMException("Permission denied", "NotAllowedError")
            )
        }
      });
    }
  }
]) {
  test(`a ${problem} clipboard offers the exact name for manual copying`, async ({
    page
  }) => {
    const pool = await openUnscheduled(page);
    await page.evaluate(setupClipboard);
    const copy = pool.getByRole("button", { name: `Copy name: ${cafe}` });
    await copy.click();

    const fallback = page.getByRole("dialog", { name: "Copy attraction name" });
    await expect(
      fallback.getByText(/clipboard access is unavailable/i)
    ).toBeVisible();
    const name = fallback.getByRole("textbox", { name: "Attraction name" });
    await expect(name).toHaveValue(cafe);
    await expect(name).toHaveJSProperty("readOnly", true);
    await expect(name).toBeFocused();
    await expect(name).toHaveJSProperty("selectionStart", 0);
    await expect(name).toHaveJSProperty("selectionEnd", cafe.length);
    expect(page.context().pages()).toEqual([page]);

    await page.keyboard.press("Escape");
    await expect(fallback).toBeHidden();
    await expect(copy).toBeFocused();
    await expect(pool.getByRole("status")).toBeEmpty();
    await expect(pool.getByRole("article", { name: cafe })).not.toHaveAttribute(
      "aria-current",
      "true"
    );
  });
}

for (const { layout, width, hasTouch } of [
  { layout: "desktop sidebar", width: 1280, hasTouch: false },
  { layout: "phone", width: 390, hasTouch: true }
]) {
  test.describe(layout, () => {
    test.use({ viewport: { width, height: 640 }, hasTouch });

    test("Copy stays beside the first line of a wrapped name without overflow", async ({
      page
    }) => {
      const pool = await openUnscheduled(page);
      const row = pool.getByRole("article", { name: cafe });
      const link = row.getByRole("link", { name: cafe });
      const copy = row.getByRole("button", { name: `Copy name: ${cafe}` });
      await expect(link).toHaveCSS("text-decoration-line", "underline");
      await expect(copy).toBeVisible();
      await expect(copy).toHaveCSS("opacity", "1");
      const name = await link.evaluate((element) => {
        const text = element.ownerDocument.createRange();
        text.selectNodeContents(element);
        const lines = [...text.getClientRects()];
        return {
          lineCount: lines.length,
          firstLineTop: lines[0].top,
          firstLineBottom: lines[0].bottom,
          right: element.getBoundingClientRect().right
        };
      });
      const button = await copy.evaluate((element) => {
        const { left, top, bottom } = element.getBoundingClientRect();
        return { left, top, bottom };
      });
      expect(name.lineCount).toBeGreaterThan(1);
      expect(button.left - name.right).toBeGreaterThanOrEqual(0);
      expect(button.left - name.right).toBeLessThanOrEqual(8);
      expect(button.top).toBeLessThanOrEqual(name.firstLineTop);
      expect(button.bottom).toBeGreaterThanOrEqual(name.firstLineBottom);
      for (const container of [row, pool]) {
        expect(
          await container.evaluate((el) => el.scrollWidth - el.clientWidth)
        ).toBeLessThanOrEqual(0);
      }
    });
  });
}

test.describe("touch actions", () => {
  test.use({ viewport: { width: 390, height: 640 }, hasTouch: true });

  test("tapping the four actions keeps search, copy, facts and Add independent", async ({
    page
  }) => {
    const pool = await openUnscheduled(page);
    const city = pool.getByRole("button", { name: "Rome 4 1 Must see" });
    const cityList = pool.locator(".fui-Accordion");
    const row = pool.getByRole("article", { name: cafe });
    const link = row.getByRole("link", { name: cafe });
    await link.scrollIntoViewIfNeeded();
    const scrollBefore = await cityList.evaluate(
      (element) => element.scrollTop
    );
    expect(scrollBefore).toBeGreaterThan(0);
    const opened = page.waitForEvent("popup");
    await link.tap();
    const search = await opened;
    await expect(search).toHaveURL(/^https:\/\/www\.google\.com\/search\?q=/);
    await search.close();
    await expect(city).toHaveAttribute("aria-expanded", "true");
    expect(await cityList.evaluate((element) => element.scrollTop)).toBe(
      scrollBefore
    );
    await expect(link).toBeInViewport();

    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: storybook
      });
    await row.getByRole("button", { name: `Copy name: ${cafe}` }).tap();
    await expect(pool.getByRole("status")).toHaveText(`Copied ${cafe}.`);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      cafe
    );
    const details = row.getByRole("button", { name: `Details for ${cafe}` });
    await details.tap();
    const facts = page.getByRole("dialog", { name: cafe });
    await expect(facts.getByText("Ask for a table outside.")).toBeVisible();
    await expect(facts.getByText("11:00-20:00")).toBeVisible();
    await facts.getByRole("button", { name: "Close" }).tap();
    await expect(details).toBeFocused();
    await row.getByRole("button", { name: `Add ${cafe}` }).tap();
    await expect(
      page.getByRole("menuitem", { name: /Jun 10, 2099/ })
    ).toBeVisible();
    expect(page.context().pages()).toEqual([page]);
  });
});

test("dragging the row body still starts scheduling and both groups can add and reorder", async ({
  page
}) => {
  const pool = await openUnscheduled(page);
  const row = pool.getByRole("article", { name: gallery });
  const day = page.getByRole("article", { name: /Jun 10, 2099/ });
  await row.dragTo(day, { sourcePosition: { x: 5, y: 8 } });
  const dragged = page.getByRole("form", { name: `Add ${gallery}` });
  await expect(dragged).toBeVisible();
  await dragged.getByRole("button", { name: "Cancel" }).click();
  expect(page.context().pages()).toEqual([page]);
  await expect(pool.getByRole("status")).toBeEmpty();
  await expect(row).not.toHaveAttribute("aria-current", "true");

  for (const { name, order } of [
    {
      name: gallery,
      order: ["Villa Borghese", gallery, "Pincio Terrace", cafe]
    },
    {
      name: "Pincio Terrace",
      order: ["Villa Borghese", gallery, cafe, "Pincio Terrace"]
    }
  ]) {
    const add = pool.getByRole("button", { name: `Add ${name}` });
    await add.click();
    await page.getByRole("menuitem", { name: /Jun 10, 2099/ }).click();
    const draft = page.getByRole("form", { name: `Add ${name}` });
    await expect(draft).toBeVisible();
    await draft.getByRole("button", { name: "Cancel" }).click();
    await add.click();
    await page
      .getByRole("menuitem", { name: "Move down in this city" })
      .click();
    await expect(pool.getByRole("article").getByRole("link")).toHaveText(order);
  }
});
