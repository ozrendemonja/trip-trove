import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

test.use({ timezoneId: "America/Los_Angeles" });

test("downloads a Word snapshot with saved working hours from the trip header", async ({
  page,
  baseURL
}) => {
  await page.clock.setFixedTime(new Date("2027-06-25T12:00:00Z"));
  await page.goto(
    `${baseURL ?? "http://localhost:6006"}/iframe.html?id=features-my-trip-mytrip--reads-working-hours-on-saved-dates`
  );
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  const header = page.getByRole("region", { name: "Trip overview" });
  const download = header.getByRole("button", { name: "Download itinerary" });
  await expect(
    header
      .getByRole("navigation", { name: "Itinerary day navigation" })
      .getByRole("button", { name: "Download itinerary" })
  ).toHaveCount(0);
  await expect(download).toBeEnabled();

  const downloadEvent = page.waitForEvent("download");
  await download.click();

  const requested = await downloadEvent;
  expect(requested.suggestedFilename()).toBe("Italy 2027-06-25 0500.docx");
  const files = unzipSync(await readFile(await requested.path()));
  const xml = strFromU8(files["word/document.xml"]);
  const paragraphs = xml.match(/<w:p>[\s\S]*?<\/w:p>/g);
  const nightMuseum = paragraphs?.find((paragraph) => paragraph.includes(">Night Museum<"));
  expect(nightMuseum).toContain(
    ">Radno vreme pet 20:00 - sub 02:00 (poslednji ulazak sub 01:00)<"
  );
  expect(
    paragraphs?.find((paragraph) => paragraph.includes(">Second Saturday<"))
  ).toContain(">Radno vreme: zatvoreno<");
  await expect(page.getByRole("listitem", { name: "Download requested" })).toBeVisible();
});
