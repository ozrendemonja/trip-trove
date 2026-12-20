import { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router";
import { expect, waitFor } from "storybook/test";
import geographyUrl from "world-atlas/countries-50m.json?url";
import type { GetCountryVisitSummaryResponse } from "../../clients/manager";
import makeServer from "../../ServerSetup";
import CountriesVisitedMap from "./CountriesVisitedMap";

import { SOLID_STORY_BACKGROUND_STYLES as styleOverrides } from "../../shared/storybook/StoryStyles";

const startMapServer = (): ReturnType<typeof makeServer> => {
  const server = makeServer();
  server.passthrough(new URL(geographyUrl, document.baseURI).href, ["get"]);
  return server;
};

const meta: Meta<typeof CountriesVisitedMap> = {
  component: CountriesVisitedMap,
  decorators: [
    (Story) => {
      return (
        <>
          <MemoryRouter initialEntries={["/countries-map"]}>
            <Story />
          </MemoryRouter>
          <style>{styleOverrides}</style>
        </>
      );
    }
  ]
};

export default meta;

type Story = StoryObj<typeof CountriesVisitedMap>;

export const Primary: Story = {
  beforeEach: () => {
    const server = startMapServer();
    return () => server.shutdown();
  }
};

export const SelectCountryAfterZooming: Story = {
  beforeEach: () => {
    const server = startMapServer();
    server.get(
      "/trips/countries/visit-summary",
      (): GetCountryVisitSummaryResponse[] => [
        {
          countryName: "Germany",
          isoCode: "de",
          visitedMustVisit: 2,
          unvisitedMustVisit: 4,
          visitedOther: 1,
          unvisitedOther: 6
        }
      ]
    );
    return () => server.shutdown();
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const germany = await waitFor(async () => {
      const partiallyVisited = canvasElement.querySelectorAll(
        'path[fill="#FCE600"]'
      );
      await expect(partiallyVisited).toHaveLength(1);
      return partiallyVisited[0];
    });
    const initialWidth = germany.getBoundingClientRect().width;

    await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    await waitFor(() =>
      expect(germany.getBoundingClientRect().width).toBeGreaterThan(
        initialWidth
      )
    );
    await userEvent.hover(germany);
    await expect(germany).toHaveStyle({ cursor: "pointer" });
    await expect(
      canvas.getByText("Germany: must-visit 2/6 visited")
    ).toBeVisible();

    await userEvent.click(germany);
    await expect(canvas.getByText("Germany")).toBeVisible();
    await expect(canvas.getByText("Visited").parentElement).toHaveTextContent(
      /^Visited\s*3$/
    );
    await expect(
      canvas.getByText("Must-visit not visited").parentElement
    ).toHaveTextContent(/^Must-visit not visited\s*4$/);
    await expect(
      canvas.getByText("Other not visited").parentElement
    ).toHaveTextContent(/^Other not visited\s*6$/);

    await userEvent.click(canvas.getByRole("button", { name: "Reset zoom" }));
    await waitFor(() =>
      expect(germany.getBoundingClientRect().width).toBeCloseTo(initialWidth)
    );
  }
};
