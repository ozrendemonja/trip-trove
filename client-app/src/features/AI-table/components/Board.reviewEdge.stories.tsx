import { Meta, StoryObj } from "@storybook/react";
import { Response as MirageResponse } from "miragejs";
import type { ResponseData } from "pretender";
import { expect, waitFor, within } from "storybook/test";
import makeServer from "../../../ServerSetup";
import Board from "./Board";
import type { TouristDestination } from "./Board.types";
import {
  BoardWithHeader,
  findAttractionCard,
  makeAttraction,
  reviewBoard,
  setupUser,
  styleDecorator
} from "./Board.helpers";

let server: ReturnType<typeof makeServer>;
const reviewUrl = "http://localhost:8080/trips/1/attractions/1/review";
const revisitUrl =
  "http://localhost:8080/trips/1/attractions/1/would-visit-again";

const meta: Meta<typeof Board> = {
  title: "features/AI-table/components/Board/ReviewEdge",
  component: Board,
  render: (args) => <BoardWithHeader {...args} />,
  args: { mode: "edit" },
  decorators: [styleDecorator],
  beforeEach: () => {
    server = makeServer();
    return () => server.shutdown();
  }
};
export default meta;

type Story = StoryObj<typeof Board>;

export const ReviewModeQueuesReratingBehindNoteSave: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: { rating: "AVERAGE", reviewNote: "", wouldVisitAgain: true }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const noteResponse = Promise.withResolvers<ResponseData>();
    const ratingResponse = Promise.withResolvers<ResponseData>();
    const responses = [noteResponse.promise, ratingResponse.promise];
    const bodies: unknown[] = [];
    server.pretender.post(
      reviewUrl,
      (request) => {
        bodies.push(JSON.parse(request.requestBody));
        return responses.shift() ?? [500, {}, ""];
      },
      false
    );

    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));
    const excellent = item.getByRole("radio", { name: "Excellent" });
    const success: ResponseData = [204, {}, ""];

    try {
      await user.click(item.getByRole("button", { name: "+ Review note" }));
      await user.type(
        item.getByRole("textbox", { name: "Review note" }),
        "Loved the harbour views"
      );
      await user.keyboard("{Control>}{Enter}{/Control}");
      await waitFor(() => expect(bodies).toHaveLength(1));

      await user.click(excellent);
      await expect(bodies).toEqual([
        { rating: "AVERAGE", reviewNote: "Loved the harbour views" }
      ]);
      await expect(excellent).toBeChecked();

      noteResponse.resolve(success);
      await waitFor(() =>
        expect(bodies).toEqual([
          { rating: "AVERAGE", reviewNote: "Loved the harbour views" },
          { rating: "EXCELLENT", reviewNote: "Loved the harbour views" }
        ])
      );
      await expect(excellent).toBeChecked();
      await expect(item.getByText("Loved the harbour views")).toBeVisible();
      await expect(
        item.getByRole("button", { name: "Worth a revisit" })
      ).toHaveAttribute("aria-pressed", "true");
    } finally {
      noteResponse.resolve(success);
      ratingResponse.resolve(success);
    }
  }
};

export const ReviewModeRestoresSavedReviewAndDropsQueuedEdits: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: {
        rating: "AVERAGE",
        reviewNote: "Loved the harbour views",
        wouldVisitAgain: true
      }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const response = Promise.withResolvers<ResponseData>();
    const edits: unknown[] = [];
    server.pretender.post(
      reviewUrl,
      (request) => {
        edits.push(JSON.parse(request.requestBody));
        return response.promise;
      },
      false
    );
    server.put(revisitUrl, (_schema, request) => {
      edits.push(JSON.parse(request.requestBody));
      return new MirageResponse(204);
    });

    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));
    const excellent = item.getByRole("radio", { name: "Excellent" });
    const revisit = item.getByRole("button", { name: "Worth a revisit" });
    try {
      await user.click(excellent);
      await waitFor(() => expect(edits).toHaveLength(1));
      await user.click(revisit);
      await expect(revisit).toHaveAttribute("aria-pressed", "false");
      await expect(edits).toEqual([
        { rating: "EXCELLENT", reviewNote: "Loved the harbour views" }
      ]);
    } finally {
      response.resolve([500, {}, ""]);
    }

    await expect(await item.findByRole("alert")).toHaveTextContent(
      "The rating couldn't be saved."
    );
    await expect(excellent).not.toBeChecked();
    await expect(item.getByRole("radio", { name: "Average" })).toBeChecked();
    await expect(item.getByText("Loved the harbour views")).toBeVisible();
    await expect(revisit).toHaveAttribute("aria-pressed", "true");
    await expect(edits).toHaveLength(1);

    await user.click(revisit);
    await waitFor(() => expect(edits[1]).toEqual({ wouldVisitAgain: false }));
    await expect(item.queryByRole("alert")).not.toBeInTheDocument();
  }
};

export const ReviewModeReportsRejectedNoteRevisitAndClear: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: {
        rating: "AVERAGE",
        reviewNote: "Loved the harbour views",
        wouldVisitAgain: true
      }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const reject = (): MirageResponse => new MirageResponse(500);
    server.post(reviewUrl, reject, { timing: 0 });
    server.put(revisitUrl, reject, { timing: 0 });
    server.delete(reviewUrl, reject, { timing: 0 });

    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));
    await user.click(item.getByRole("button", { name: "Edit review note" }));
    const note = item.getByRole("textbox", { name: "Review note" });
    await user.clear(note);
    await user.type(note, "Not saved");
    await user.keyboard("{Meta>}{Enter}{/Meta}");
    await waitFor(() =>
      expect(item.getByRole("alert")).toHaveTextContent(
        "The review note couldn't be saved."
      )
    );
    await expect(item.getByText("Loved the harbour views")).toBeVisible();
    await expect(item.queryByText("Not saved")).not.toBeInTheDocument();

    await user.click(item.getByRole("button", { name: "Worth a revisit" }));
    await waitFor(() =>
      expect(item.getByRole("alert")).toHaveTextContent(
        "\u201cWorth a revisit\u201d couldn't be saved."
      )
    );
    await expect(
      item.getByRole("button", { name: "Worth a revisit" })
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(item.getByRole("button", { name: "Clear rating" }));
    await waitFor(() =>
      expect(item.getByRole("alert")).toHaveTextContent(
        "The rating couldn't be cleared."
      )
    );
    await expect(item.getByRole("radio", { name: "Average" })).toBeChecked();
    await expect(item.getByText("Loved the harbour views")).toBeVisible();
    await expect(
      item.getByRole("button", { name: "Worth a revisit" })
    ).toHaveAttribute("aria-pressed", "true");
  }
};

export const ReviewModeCapsNoteAt512Chars: Story = {
  args: {
    initialCities: reviewBoard([makeAttraction(1, "Casino Square")]),
    initialReviewData: {
      1: { rating: "AVERAGE", reviewNote: "", wouldVisitAgain: false }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const item = within(findAttractionCard(canvasElement, "Casino Square"));

    await user.click(item.getByRole("button", { name: "+ Review note" }));
    const field = item.getByRole("textbox", { name: "Review note" });
    await user.paste("a".repeat(600));

    await expect(field).toHaveValue("a".repeat(512));
  }
};

const excludedReviewBoard: TouristDestination[] = [
  {
    name: "Monaco",
    columns: [
      {
        id: "monaco_top",
        title: "Top Attractions",
        tasks: [makeAttraction(1, "Casino Square")]
      },
      { id: "monaco_secondary", title: "Secondary Spots", tasks: [] },
      {
        id: "monaco_excluded",
        title: "Excluded Attractions",
        tasks: [makeAttraction(2, "Skip This Place")]
      }
    ]
  }
];

export const ReviewModeHidesReviewForExcludedAttraction: Story = {
  args: {
    initialCities: excludedReviewBoard,
    initialReviewData: {
      2: { rating: "AVERAGE", reviewNote: "Old review", wouldVisitAgain: true }
    },
    tripId: 1,
    mode: "review"
  },
  play: async ({ canvasElement }) => {
    const excluded = within(
      findAttractionCard(canvasElement, "Skip This Place")
    );
    await expect(
      excluded.queryByRole("radiogroup", { name: "Rating" })
    ).not.toBeInTheDocument();
    await expect(excluded.queryByText("Old review")).not.toBeInTheDocument();
    await expect(
      excluded.queryByRole("button", { name: "Worth a revisit" })
    ).not.toBeInTheDocument();
    await expect(
      within(findAttractionCard(canvasElement, "Casino Square")).getByRole(
        "radiogroup",
        { name: "Rating" }
      )
    ).toBeVisible();
  }
};
