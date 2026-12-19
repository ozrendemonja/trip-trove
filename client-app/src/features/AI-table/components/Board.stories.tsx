import { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import Board from "./Board";
import { initialCities } from "../data/initialCities";
import {
  dailyWorkingHours,
  nightMuseumWorkingHours
} from "../data/workingHoursFixtures";
import type { VisitHistoryMap } from "../utils/Mapper";
import {
  BoardWithHeader,
  makeAttraction,
  reviewBoard,
  setupUser,
  styleDecorator,
  tripBoard,
  withServer
} from "./Board.helpers";

const meta: Meta<typeof Board> = {
  component: Board,
  render: (args) => <BoardWithHeader {...args} />,
  args: { mode: "edit" },
  decorators: [styleDecorator]
};

export default meta;

type Story = StoryObj<typeof Board>;

/** Edit mode: add info, drag-and-drop, toggle must-visit, edit notes/hours */
export const EditMode: Story = {
  args: {
    initialCities
  }
};

/** Plan mode: read-only attraction details */
export const PlanMode: Story = {
  args: {
    initialCities
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const planBtn = canvas.getByRole("button", { name: /Plan/i });
    await userEvent.click(planBtn);
  }
};

/** Review mode: rate visited attractions, add notes, attach/detach from trip */
export const ReviewMode: Story = {
  args: {
    initialCities,
    tripId: 1,
    initialSavedAttractionIds: initialCities.flatMap((city) =>
      city.columns.flatMap((column) => column.tasks.map((task) => task.id))
    )
  },
  decorators: [withServer],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reviewBtn = canvas.getByRole("button", { name: /Review/i });
    await userEvent.click(reviewBtn);
  }
};

/** Board with no attractions loaded yet */
export const Empty: Story = {
  args: {
    initialCities: []
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole("button", { name: /^About .+ in / })
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByText("These take priority over Secondary Spots.")
    ).not.toBeInTheDocument();
  }
};

/** Single city board */
export const SingleCity: Story = {
  args: {
    initialCities: [initialCities[0]]
  }
};

const galleryHours = dailyWorkingHours({
  opens: "09:00",
  closes: "17:00",
  lastAdmission: "16:30"
});

export const ReadsUndatedWorkingHours: Story = {
  args: {
    initialCities: reviewBoard([
      { ...makeAttraction(1, "Night Museum"), workingHours: nightMuseumWorkingHours },
      {
        ...makeAttraction(2, "Gallery"),
        workingHours: {
          ...galleryHours,
          week: {
            ...galleryHours.week,
            MONDAY: {
              periods: [{ opens: "09:00", closes: "17:00", lastAdmission: "16:00" }]
            }
          }
        }
      },
      makeAttraction(3, "Old Square")
    ])
  }
};

export const ExplainsColumnsInEveryExpandedLocation: Story = {
  args: { initialCities: tripBoard },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const user = setupUser();
    const columns = [
      {
        title: "Top Attractions",
        description: "These take priority over Secondary Spots.",
        starred: "Must visit. Plan your day around this stop.",
        notStarred:
          "Aim to visit. It’s OK to skip it if it’s closed or a starred Top attraction takes priority."
      },
      {
        title: "Secondary Spots",
        description: "Consider these when you’re nearby.",
        starred:
          "Worth a short detour. Try to fit it in while you’re in the area.",
        notStarred:
          "Only if passing by. Stop here if no nearby starred Secondary spot fits your schedule."
      },
      {
        title: "Excluded Attractions",
        description: "Leave these out of your itinerary for now.",
        starred:
          "First backup. Move it to Secondary Spots if you need another stop.",
        notStarred: "Save it for another trip."
      }
    ];

    const locations = ["Monaco", "Bavaria"];
    const expectGuidance = async (
      expanded: readonly string[]
    ): Promise<void> => {
      for (const { title, description } of columns) {
        await expect(
          canvas.getAllByRole("heading", { name: title })
        ).toHaveLength(expanded.length);
        const descriptions = canvas.getAllByText(description, { exact: true });
        await expect(descriptions).toHaveLength(expanded.length);
        for (const sentence of descriptions) {
          await expect(sentence).toBeVisible();
        }
        for (const city of expanded) {
          const button = canvas.getByRole("button", {
            name: `About ${title} in ${city}`
          });
          await expect(button).toBeVisible();
          await expect(button).toBeEnabled();
        }
      }
    };

    await expect(body.queryByRole("dialog")).not.toBeInTheDocument();
    await expectGuidance(locations);
    for (const city of locations) {
      for (const { title, starred, notStarred } of columns) {
        const name = `About ${title} in ${city}`;
        await user.click(canvas.getByRole("button", { name }));
        const dialog = await body.findByRole("dialog", { name });
        await waitFor(() => expect(dialog).toBeVisible());
        await expect(body.getAllByRole("dialog")).toHaveLength(1);
        const rows = within(dialog).getAllByRole("listitem");
        await expect(rows).toHaveLength(2);
        await expect(rows[0].textContent?.replace(/^★\s*/, "")).toBe(starred);
        await expect(rows[1].textContent?.replace(/^☆\s*/, "")).toBe(
          notStarred
        );
        await expect(
          within(rows[0]).getByRole("img", { name: "Starred" })
        ).toHaveTextContent(/^★$/);
        await expect(
          within(rows[1]).getByRole("img", { name: "Not starred" })
        ).toHaveTextContent(/^☆$/);
        await user.click(canvas.getByRole("heading", { name: city }));
        await waitFor(() =>
          expect(body.queryByRole("dialog")).not.toBeInTheDocument()
        );
      }
    }

    await user.click(canvas.getByRole("button", { name: "Collapse Bavaria" }));
    await expectGuidance(["Monaco"]);
    for (const { title } of columns) {
      await expect(
        canvas.queryByRole("button", { name: `About ${title} in Bavaria` })
      ).not.toBeInTheDocument();
    }
    await user.click(canvas.getByRole("button", { name: "Expand Bavaria" }));
    await expectGuidance(locations);

    for (const mode of ["Plan", "Review", "Prepare"]) {
      const step = canvas.getByRole("button", { name: mode });
      await user.click(step);
      await expect(step).toHaveAttribute("aria-current", "step");
      await expectGuidance(locations);
      await expect(
        canvas.queryByRole("button", { name: "Add star" })
      ).not.toBeInTheDocument();
    }
  }
};

/** Visit history badges – shows attractions previously visited in other trips,
 *  with rating-based color coding (green for VERY_GOOD/EXCELLENT, red otherwise). */
const visitHistoryDemo: VisitHistoryMap = new Map([
  [
    1, // Eiffel Tower – great experience, recent
    [
      {
        tripId: 101,
        tripName: "Paris Spring 2024",
        tripFromDate: "2024-04-10",
        tripToDate: "2024-04-17",
        rating: "EXCELLENT",
        reviewNote: "Magical at sunset, summit was worth the wait.",
        wouldVisitAgain: true
      }
    ]
  ],
  [
    2, // Louvre – multiple past visits, latest very good
    [
      {
        tripId: 102,
        tripName: "Paris Winter 2023",
        tripFromDate: "2023-12-20",
        tripToDate: "2023-12-27",
        rating: "VERY_GOOD",
        reviewNote: "Loved the Denon wing, skipped the Mona Lisa crowd.",
        wouldVisitAgain: true
      },
      {
        tripId: 90,
        tripName: "Backpacking Europe 2019",
        tripFromDate: "2019-07-01",
        tripToDate: "2019-07-05",
        rating: "AVERAGE",
        reviewNote: "Too crowded in summer.",
        wouldVisitAgain: false
      }
    ]
  ],
  [
    4, // Montmartre – disappointing last visit (renders red badge)
    [
      {
        tripId: 103,
        tripName: "Paris Quick Stop 2022",
        tripFromDate: "2022-09-02",
        tripToDate: "2022-09-04",
        rating: "BELOW_AVERAGE",
        reviewNote: "Tourist traps everywhere on Place du Tertre.",
        wouldVisitAgain: false
      }
    ]
  ],
  [
    7, // La Défense – older visit, average rating
    [
      {
        tripId: 104,
        tripName: "Business Trip Paris 2021",
        tripFromDate: "2021-05-11",
        tripToDate: "2021-05-13",
        rating: "AVERAGE",
        reviewNote: "Quick stop between meetings."
      }
    ]
  ]
]);

export const WithVisitHistoryBadges: Story = {
  args: {
    initialCities,
    visitHistory: visitHistoryDemo
  }
};
