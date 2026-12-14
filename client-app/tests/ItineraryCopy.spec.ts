import { expect, test } from "@playwright/test";

test("requests a named itinerary copy from the trip header", async ({
  page
}) => {
  await page.clock.setFixedTime(new Date("2100-01-01T12:00:00Z"));
  await page.goto(
    "http://localhost:6006/iframe.html?id=features-my-trip-mytrip--primary"
  );
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const header = page.getByRole("region", { name: "Trip overview" });
  const download = header.getByRole("button", { name: "Download itinerary" });
  await expect(
    header
      .getByRole("navigation", { name: "Itinerary day navigation" })
      .getByRole("button", { name: "Download itinerary" })
  ).toHaveCount(0);
  await expect(download).toBeEnabled();

  const requested = page.waitForEvent("download");
  await download.click();

  expect((await requested).suggestedFilename()).toBe(
    "Italy - itinerary copy - 2100-01-01T12-00-00Z.html"
  );
  await expect(page.getByText("Download requested", { exact: true })).toBeVisible();
});
