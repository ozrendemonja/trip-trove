import { Meta, StoryObj } from "@storybook/react";
import { Response as MirageResponse, type Request } from "miragejs";
import { expect, waitFor, within } from "storybook/test";
import makeServer from "../../../ServerSetup";
import { initialCities } from "../data/initialCities";
import Board from "./Board";
import {
  BoardWithHeader,
  findAttractionCard,
  makeAttraction,
  reviewBoard,
  setupUser,
  styleDecorator
} from "./Board.helpers";

interface ReviewRequest {
  method: "POST" | "PUT" | "DELETE";
  attractionId: number;
  body?: unknown;
}

const requests: ReviewRequest[] = [];
const recordRequest =
  (method: ReviewRequest["method"]) =>
  (_schema: unknown, request: Request): MirageResponse => {
    requests.push({
      method,
      attractionId: Number(request.params.attractionId),
      body: request.requestBody ? JSON.parse(request.requestBody) : undefined
    });
    return new MirageResponse(204);
  };

const meta: Meta<typeof Board> = {
  title: "features/AI-table/components/Board/Review",
  component: Board,
  render: (args) => <BoardWithHeader {...args} />,
  args: { mode: "edit" },
  decorators: [styleDecorator],
  beforeEach: () => {
    const server = makeServer();
    requests.length = 0;
    server.post(
      "http://localhost:8080/trips/1/attractions/:attractionId/review",
      recordRequest("POST"),
      { timing: 0 }
    );
    server.put(
      "http://localhost:8080/trips/1/attractions/:attractionId/would-visit-again",
      recordRequest("PUT"),
      { timing: 0 }
    );
    server.delete(
      "http://localhost:8080/trips/1/attractions/:attractionId/review",
      recordRequest("DELETE"),
      { timing: 0 }
    );
    return () => server.shutdown();
  }
};
export default meta;

type Story = StoryObj<typeof Board>;

export const SavedReviews: Story = {
  args: {
    initialCities,
    initialReviewData: {
      1: {
        rating: "EXCELLENT",
        reviewNote: "Stunning sunset views",
        wouldVisitAgain: true
      },
      4: { rating: "VERY_GOOD", reviewNote: "", wouldVisitAgain: false }
    },
    tripId: 1,
    mode: "review"
  }
};

export const ReviewModeSavesNoteWithShortcutOrBlurAndCancelsWithEscape: Story =
  {
    args: {
      initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
      initialReviewData: {
        1: { rating: "VERY_GOOD", reviewNote: "", wouldVisitAgain: false }
      },
      tripId: 1,
      mode: "review"
    },
    play: async ({ canvasElement }) => {
      const user = setupUser();
      const item = within(findAttractionCard(canvasElement, "Casino Square"));

      await user.click(item.getByRole("button", { name: "+ Review note" }));
      const field = item.getByRole("textbox", { name: "Review note" });
      await expect(field).toHaveFocus();
      await user.type(field, "  Loved the harbour views  ");
      await user.keyboard("{Control>}{Enter}{/Control}");
      await expect(
        await item.findByText("Loved the harbour views")
      ).toBeVisible();
      await expect(
        item.queryByRole("button", { name: "+ Review note" })
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(requests).toEqual([
          {
            method: "POST",
            attractionId: 1,
            body: { rating: "VERY_GOOD", reviewNote: "Loved the harbour views" }
          }
        ])
      );

      await user.click(item.getByRole("button", { name: "Edit review note" }));
      const edit = item.getByRole("textbox", { name: "Review note" });
      await expect(edit).toHaveValue("Loved the harbour views");
      await user.clear(edit);
      await user.type(edit, "Don't save this");
      await user.keyboard("{Escape}");
      await expect(item.getByText("Loved the harbour views")).toBeVisible();
      await expect(requests).toHaveLength(1);

      await user.click(item.getByRole("button", { name: "Edit review note" }));
      await user.clear(item.getByRole("textbox", { name: "Review note" }));
      await user.type(
        item.getByRole("textbox", { name: "Review note" }),
        "  Windy but worth it  "
      );
      await user.tab();
      await expect(await item.findByText("Windy but worth it")).toBeVisible();
      await waitFor(() => expect(requests).toHaveLength(2));
      await expect(requests[1]).toEqual({
        method: "POST",
        attractionId: 1,
        body: { rating: "VERY_GOOD", reviewNote: "Windy but worth it" }
      });
    }
  };

export const ReviewModeExplainsRatingsAndSavesOnTap: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));
    const excellent = item.getByRole("radio", { name: "Excellent" });
    const veryGood = item.getByRole("radio", { name: "Very Good" });
    const meaning = within(item.getByRole("status"));

    await expect(meaning.getByText("If you went, how was it?")).toBeVisible();
    veryGood.focus();
    await expect(
      await meaning.findByText("I really enjoyed it. Worth seeing.")
    ).toBeVisible();
    await user.hover(excellent);
    await expect(
      await meaning.findByText("A highlight of the trip. A must see.")
    ).toBeVisible();
    await expect(excellent).not.toBeChecked();
    await expect(veryGood).not.toBeChecked();
    await expect(requests).toEqual([]);

    await user.click(excellent);
    await user.unhover(excellent);
    excellent.blur();
    await waitFor(() =>
      expect(requests).toEqual([
        { method: "POST", attractionId: 1, body: { rating: "EXCELLENT" } }
      ])
    );
    await expect(excellent).toBeChecked();
    await expect(meaning.getByText("Excellent", { exact: true })).toBeVisible();
    await expect(
      meaning.getByText("A highlight of the trip. A must see.")
    ).toBeVisible();
  }
};

export const ReviewModeChangesRevisitAndKeepsItWhenRerating: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: {
        rating: "AVERAGE",
        reviewNote: "Loved the harbour views",
        wouldVisitAgain: false
      }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));
    const revisit = item.getByRole("button", { name: "Worth a revisit" });

    await expect(revisit).toHaveAttribute("aria-pressed", "false");
    await expect(revisit).toHaveAccessibleDescription(
      "If I'm back in Monaco, I'd try to go again, but not as a must."
    );
    await user.click(revisit);
    await waitFor(() =>
      expect(revisit).toHaveAttribute("aria-pressed", "true")
    );

    const excellent = item.getByRole("radio", { name: "Excellent" });
    await user.click(excellent);
    await waitFor(() => expect(excellent).toBeChecked());
    await expect(item.getByText("Loved the harbour views")).toBeVisible();
    await expect(revisit).toHaveAttribute("aria-pressed", "true");

    await user.click(revisit);
    await waitFor(() =>
      expect(revisit).toHaveAttribute("aria-pressed", "false")
    );
    await waitFor(() =>
      expect(requests).toEqual([
        { method: "PUT", attractionId: 1, body: { wouldVisitAgain: true } },
        {
          method: "POST",
          attractionId: 1,
          body: { rating: "EXCELLENT", reviewNote: "Loved the harbour views" }
        },
        { method: "PUT", attractionId: 1, body: { wouldVisitAgain: false } }
      ])
    );
  }
};

export const ReviewModeClearsRatingNoteAndRevisit: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: {
        rating: "EXCELLENT",
        reviewNote: "Loved the harbour views",
        wouldVisitAgain: true
      }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));

    const excellent = item.getByRole("radio", { name: "Excellent" });
    await expect(excellent).toBeChecked();
    await user.click(item.getByRole("button", { name: "Clear rating" }));
    await expect(
      await within(item.getByRole("status")).findByText(
        "If you went, how was it?"
      )
    ).toBeVisible();
    await expect(excellent).not.toBeChecked();
    await expect(
      item.queryByRole("button", { name: "Worth a revisit" })
    ).not.toBeInTheDocument();
    await expect(
      item.queryByText("Loved the harbour views")
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(requests).toEqual([{ method: "DELETE", attractionId: 1 }])
    );

    await user.click(item.getByRole("radio", { name: "Average" }));
    await expect(
      await item.findByRole("button", { name: "Worth a revisit" })
    ).toHaveAttribute("aria-pressed", "false");
    await expect(
      item.getByRole("button", { name: "+ Review note" })
    ).toBeVisible();
  }
};
