import { Meta, StoryObj } from "@storybook/react";
import { strFromU8, unzipSync } from "fflate";
import { Response as MirageResponse } from "miragejs";
import type { ResponseData } from "pretender";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import {
  expect,
  fireEvent,
  fn,
  spyOn,
  userEvent,
  waitFor,
  within
} from "storybook/test";
import makeServer from "../../ServerSetup";
import type {
  AddAttractionUnderTripRequest,
  AddItineraryItemRequest,
  AttractionEntry,
  ErrorResponse,
  GetAttractionResponse,
  GetItineraryResponse,
  GetSearchAttractionResponse,
  GroupedAttraction,
  ItineraryDayStatisticsResponse,
  ItineraryRemovalRequest,
  ItineraryStayPreviewResponse,
  ItineraryTransferDto,
  JoinItineraryAttractionRequest,
  MoveItineraryDayRequest,
  MoveAttractionOnBoardRequest,
  MoveItineraryEntryRequest,
  ScheduleAttractionRequest,
  TripRangeImpactResponse,
  TypedItineraryEntryResponse,
  UnscheduledAttraction,
  UpdateGroupedAttractionContributionRequest,
  UpdateItineraryDayNoteRequest,
  UpdateItineraryTransferRequest,
  UpdateItineraryBoundaryTransferRequest,
  UpdateTripAttractionNoteRequest,
  UpdateTripAttractionVisitTimeRequest,
  UpdateTripAttractionWorkingHoursRequest,
  UpdateTripRangeRequest,
  WorkingHoursDto
} from "../../clients/manager";
import {
  dailyWorkingHours,
  nightMuseumWorkingHours
} from "../AI-table/data/workingHoursFixtures";
import { MyTrip } from "./MyTrip";
import type { TripAttractionFromServer } from "./infra/TripApi";
import { isAttractionEntry, type ItineraryEntry } from "./itineraryEntries";

import { SOLID_STORY_BACKGROUND_STYLES as styleOverrides } from "../../shared/storybook/StoryStyles";
import { waitForModalToClose } from "../../shared/storybook/waitForModalToClose";

const TRIP_ID = "1";
const ITINERARY_TRIP = {
  tripId: 1,
  tripName: "Italy",
  fromDate: "2025-06-10",
  toDate: "2025-06-24",
  archived: false
};

type ItineraryFixture<T extends ItineraryEntry = AttractionEntry> = Omit<
  GetItineraryResponse,
  "days"
> & {
  days: (Omit<GetItineraryResponse["days"][number], "entries"> & {
    entries: T[];
  })[];
};

const emptyDayStatistics: ItineraryDayStatisticsResponse = {
  sightseeingMinutes: 0,
  walkingMinutes: 0,
  walkingDistanceKm: 0,
  walkingDistanceEstimated: false,
  rideMinutes: 0,
  mealMinutes: 0,
  freeMinutes: 0,
  attractionTypes: [],
  meals: []
};

const itineraryFixture = <T extends ItineraryEntry = AttractionEntry>(
  fromDate: string,
  toDate: string,
  unscheduledAttractions: GetItineraryResponse["unscheduledAttractions"] = []
): ItineraryFixture<T> => {
  const lastDay = new Date(toDate);
  const days: ItineraryFixture<T>["days"] = [];
  for (
    const date = new Date(fromDate);
    date <= lastDay;
    date.setUTCDate(date.getUTCDate() + 1)
  ) {
    days.push({
      id: days.length + 1,
      date: date.toISOString().slice(0, 10),
      entries: [],
      statistics: emptyDayStatistics
    });
  }
  return {
    tripId: 1,
    days,
    unscheduledAttractions,
    checkState: "NOT_YET_CHECKED",
    changeNotices: [],
    checkContext: "displayed-itinerary"
  };
};

// A saved-attractions payload (shape of GET /trips/:id/attractions) used to put a
// trip into the "already has attractions" state so the Board lands in edit mode.
const SAVED_ATTRACTIONS: TripAttractionFromServer[] = [
  {
    attractionId: 0,
    attractionName: "Casino of Monte-Carlo",
    cityName: "Monaco",
    regionName: "Monaco",
    countryName: "Monaco",
    isCountrywide: false,
    attractionCategory: "POINT_OF_INTEREST_AND_LANDMARK",
    attractionType: "STABLE",
    mustVisit: true,
    isTraditional: false,
    infoFrom: "Lonely Planet",
    attractionGroup: "PRIMARY",
    status: "PLANNED"
  }
];

// Kept across renders so a previous story's Mirage instance is torn down before
// the next one starts; stacked Pretender instances corrupt subsequent requests.
type Server = ReturnType<typeof makeServer>;
let server: Server;
const boardMoves = fn();
const boardNotes = fn();
const boardHours = fn();
const schedulingPosts = fn();
const checkPosts = fn();
const itineraryNoteWrites = fn();
const timingPuts = fn();
const visitDurationPuts = fn();
const compositionWrites = fn();
const itemWrites = fn();
const itineraryUrl = "http://localhost:8080/trips/1/itinerary";
const schedulingUrl = "http://localhost:8080/trips/1/itinerary/attractions";
const entryUrl = `${itineraryUrl}/entries/:entryId`;

const meta: Meta<typeof MyTrip> = {
  component: MyTrip,
  decorators: [
    (Story, context) => {
      server?.shutdown();
      server = makeServer({
        tripDateOverrides: [
          {
            tripId: 1,
            fromDate: "2099-06-10",
            toDate: "2099-06-24"
          }
        ]
      });
      if (context.parameters.trip) {
        server.get(
          "http://localhost:8080/trips/1",
          () => context.parameters.trip,
          { timing: 0 }
        );
      }
      const { fromDate, toDate } = context.parameters.trip ?? {
        fromDate: "2099-06-10",
        toDate: "2099-06-24"
      };
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () => itineraryFixture(fromDate, toDate),
        { timing: 0 }
      );
      const configureTripServer: ((server: Server) => void) | undefined =
        context.parameters.configureTripServer;
      configureTripServer?.(server);
      boardMoves.mockClear();
      server.put(
        "http://localhost:8080/trips/:id/board/attractions/:attractionId",
        (_schema, request) => {
          boardMoves(
            request.params.id,
            request.params.attractionId,
            JSON.parse(request.requestBody)
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      // A story can pre-seed the trip's saved attractions; MyTrip fetches these
      // on mount and lands the Board in "edit" mode when any exist.
      const saved = context.parameters.savedAttractions;
      if (saved) {
        server.get(
          "http://localhost:8080/trips/:id/attractions",
          () =>
            new MirageResponse(
              200,
              {
                "Content-Type": "application/json"
              },
              saved
            )
        );
      }
      const initialTripId = context.parameters.initialTripId ?? TRIP_ID;
      return (
        <>
          <RouterProvider
            router={createMemoryRouter(
              [
                { path: "/", element: <div>Home page</div> },
                {
                  path: "/my-trips",
                  element: (
                    <div>
                      <p>My Trips list page</p>
                      <Link to={`/my-trips/${initialTripId}`}>Reopen trip</Link>
                    </div>
                  )
                },
                { path: "/my-trips/:tripId", element: <Story /> }
              ],
              { initialEntries: [`/my-trips/${initialTripId}`] }
            )}
          />
          <style>{styleOverrides}</style>
        </>
      );
    }
  ]
};

export default meta;

type Story = StoryObj<typeof MyTrip>;

type User = ReturnType<typeof userEvent.setup>;

// Fluent modals/callouts briefly set pointer-events: none while animating, so
// disable user-event's interactability guard and click instantly.
const setupUser = (): User =>
  userEvent.setup({ pointerEventsCheck: 0, delay: null });

async function reopenTrip(
  canvas: ReturnType<typeof within>,
  user: User
): Promise<void> {
  await user.click(canvas.getByRole("button", { name: "My Trips" }));
  await user.click(await canvas.findByRole("link", { name: "Reopen trip" }));
}

// Fluent dialogs portal into document.body, outside the story canvas, so
// dialog content is queried through the document.
const overlay = (canvasElement: HTMLElement): ReturnType<typeof within> =>
  within(canvasElement.ownerDocument.body);

type CheckState =
  | "Not yet checked"
  | "Manually checked"
  | "Changed since last check"
  | "Check state unavailable";

// The header shows the check state as a sign whose accessible name starts
// with the state, followed by the last check and what is open.
const findCheckSign = (
  canvasElement: HTMLElement,
  state?: CheckState
): Promise<HTMLElement> =>
  within(canvasElement).findByRole("button", {
    name: new RegExp(
      `^(${state ?? "Not yet checked|Manually checked|Changed since last check|Check state unavailable"})`
    )
  });

// "Check itinerary" is in the check details dialog that the sign opens.
async function openCheckDetails(
  canvasElement: HTMLElement,
  user: User
): Promise<ReturnType<typeof within>> {
  await user.click(await findCheckSign(canvasElement));
  const details = await overlay(canvasElement).findByRole("dialog", {
    name: "Itinerary check details"
  });
  await waitFor(() => expect(details).toBeVisible());
  return within(details);
}

// The rest of the page stays hidden from assistive technology until the
// modal has finished closing.
async function closeCheckDetails(
  canvasElement: HTMLElement,
  user: User,
  details: ReturnType<typeof within>
): Promise<void> {
  await user.click(details.getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(
      overlay(canvasElement).queryByRole("dialog", {
        name: "Itinerary check details"
      })
    ).not.toBeInTheDocument()
  );
}

async function openEntryTiming(
  canvasElement: HTMLElement,
  user: User,
  name: string
): Promise<ReturnType<typeof within>> {
  const body = overlay(canvasElement);
  await user.click(
    within(canvasElement).getByRole("button", { name: `Actions for ${name}` })
  );
  await user.click(
    await body.findByRole("menuitem", { name: "Edit timing..." })
  );
  const timing = await body.findByRole("dialog", {
    name: `Timing for ${name}`
  });
  await waitFor(() => expect(timing).toBeVisible());
  return within(timing);
}

const openSearchForAttraction = async (
  canvasElement: HTMLElement,
  user: User
): Promise<HTMLElement> => {
  await user.click(
    await within(canvasElement).findByRole("button", {
      name: "Add attractions"
    })
  );
  const heading = await overlay(canvasElement).findByRole("heading", {
    name: "Modifying Trip Planner"
  });
  return heading.closest('[role="dialog"]') as HTMLElement;
};

const waitForPrepareMode = (canvasElement: HTMLElement): Promise<void> =>
  waitFor(
    () => {
      expect(
        within(canvasElement).getByRole("button", { name: /Prepare/ })
      ).toHaveAttribute("aria-current", "step");
    },
    { timeout: 3000 }
  );

// The board column (its .attraction-board-column wrapper) whose <h2> title
// matches, so a test can assert which column an attraction card lives in.
const columnFor = (canvasElement: HTMLElement, title: string): HTMLElement =>
  within(canvasElement)
    .getByRole("heading", { name: title })
    .closest(".attraction-board-column") as HTMLElement;

export const Primary: Story = {};

export const HeaderCardOwnsTripSteps: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      tripId: 1,
      tripName: "Italy",
      fromDate: "2025-06-10",
      toDate: "2025-06-24",
      archived: false
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = within(
      await canvas.findByRole("region", { name: "Trip overview" })
    );

    await expect(
      header.getByRole("button", { name: "My Trips" })
    ).toBeVisible();
    await expect(header.getByRole("heading", { name: "Italy" })).toBeVisible();
    await expect(header.getByText(/Jun 10, 2025.*Jun 24, 2025/)).toBeVisible();
    await expect(header.getByText("15 days")).toBeVisible();
    await expect(
      header.queryByRole("button", { name: "Add attractions" })
    ).not.toBeInTheDocument();

    const steps = within(
      header.getByRole("navigation", { name: "Trip steps" })
    );
    await expect(
      steps.getAllByRole("button").map((button) => button.ariaLabel)
    ).toEqual(["Prepare", "Edit", "Itinerary", "Plan", "Review"]);
    await expect(steps.getByText("Choose attractions")).toBeVisible();
    await expect(steps.getByText("Add hours, lengths, notes")).toBeVisible();
    await expect(steps.getByText("Arrange the days")).toBeVisible();
    await expect(steps.getByText("See what's scheduled")).toBeVisible();
    await expect(steps.getByText("Rate visited attractions")).toBeVisible();
    await expect(
      canvasElement.querySelector(".attraction-board-wrapper .mode-selector")
    ).not.toBeInTheDocument();
  }
};

export const LongTripName: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      tripId: 1,
      tripName: "An Italian journey from the coast to the mountains",
      fromDate: "2025-06-10",
      toDate: "2025-06-24",
      archived: false
    }
  }
};

export const LandsInPrepareModeForEmptyTrip: Story = {
  play: async ({ canvasElement }) => {
    await waitForPrepareMode(canvasElement);
    const canvas = within(canvasElement);

    await expect(
      canvas.getByRole("button", { name: /Edit/ })
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /Plan/ })
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /Review/ })
    ).toBeInTheDocument();
  }
};

export const PrepareOnlyContinuesToEdit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await waitForPrepareMode(canvasElement);

    const prepare = canvas.getByRole("button", { name: "Prepare" });
    const edit = canvas.getByRole("button", { name: "Edit" });
    const itinerary = canvas.getByRole("button", { name: "Itinerary" });
    const plan = canvas.getByRole("button", { name: "Plan" });
    const review = canvas.getByRole("button", { name: "Review" });

    await expect(itinerary).toBeDisabled();
    await expect(itinerary).toHaveAccessibleDescription("After Edit");
    await expect(plan).toBeDisabled();
    await expect(plan).toHaveAccessibleDescription("After Edit");
    await expect(review).toBeDisabled();
    await expect(review).toHaveAccessibleDescription("After Edit");
    await user.click(itinerary);
    await user.click(plan);
    await user.click(review);
    await user.keyboard("{Alt>}3{/Alt}{Alt>}4{/Alt}{Alt>}5{/Alt}");
    await expect(prepare).toHaveAttribute("aria-current", "step");

    await user.keyboard("{Control>}v{/Control}");
    await expect(edit).toHaveAttribute("aria-current", "step");
    await expect(itinerary).toBeEnabled();
    await expect(plan).toBeEnabled();
    await expect(plan).toHaveAccessibleDescription("See what's scheduled");
    await expect(review).toBeDisabled();
    await expect(review).toHaveAccessibleDescription("After the trip");
    await user.keyboard("{Alt>}5{/Alt}");
    await expect(edit).toHaveAttribute("aria-current", "step");

    await user.keyboard("{Control>}v{/Control}");
    await expect(itinerary).toHaveAttribute("aria-current", "step");
    await user.keyboard("{Control>}v{/Control}");
    await expect(plan).toHaveAttribute("aria-current", "step");
    await user.keyboard("{Control>}v{/Control}");
    await expect(prepare).toHaveAttribute("aria-current", "step");
    await expect(plan).toHaveAccessibleDescription("After Edit");
    await expect(review).toHaveAccessibleDescription("After Edit");

    await user.click(edit);
    await expect(edit).toHaveAttribute("aria-current", "step");
    await expect(plan).toBeEnabled();
  }
};

export const LandsInEditModeWhenTripHasSavedAttractions: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole(
      "button",
      { name: "Remove Casino of Monte-Carlo from trip" },
      { timeout: 5000 }
    );

    await expect(canvas.getByRole("button", { name: /Edit/ })).toHaveAttribute(
      "aria-current",
      "step"
    );
    await expect(
      canvas.getByRole("button", { name: /Prepare/ })
    ).not.toHaveAttribute("aria-current");
  }
};

export const PastTripLandsInReview: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      tripId: 1,
      tripName: "Italy",
      fromDate: "2025-06-10",
      toDate: "2025-06-24",
      archived: false
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const review = await canvas.findByRole("button", { name: "Review" });

    await expect(review).toHaveAttribute("aria-current", "step");
    await expect(
      canvas.getByRole("radio", { name: "Excellent" })
    ).not.toBeChecked();
    await user.click(canvas.getByRole("button", { name: "Prepare" }));
    await expect(review).toBeDisabled();
    await expect(review).toHaveAccessibleDescription("After Edit");
    await user.keyboard("{Alt>}5{/Alt}");
    await expect(
      canvas.getByRole("button", { name: "Prepare" })
    ).toHaveAttribute("aria-current", "step");
    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await expect(review).toBeEnabled();
    await user.keyboard("{Alt>}5{/Alt}");
    await expect(review).toHaveAttribute("aria-current", "step");
  }
};

export const EmptyPastTripLandsInReview: Story = {
  parameters: {
    trip: {
      tripId: 1,
      tripName: "Italy",
      fromDate: "2025-06-10",
      toDate: "2025-06-24",
      archived: false
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Review" })
    ).toHaveAttribute("aria-current", "step");
    await expect(canvas.getByRole("button", { name: "Plan" })).toBeEnabled();
  }
};

export const CancelsAnInlineAttractionDraft: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      schedulingPosts.mockClear();
      server.get("http://localhost:8080/trips/1/itinerary", () =>
        itineraryFixture("2099-06-10", "2099-06-11", [
          {
            attractionId: 42,
            name: "Art museum",
            place: "Florence",
            attractionGroup: "PRIMARY",
            mustVisit: true,
            category: "ART_MUSEUM",
            infoFrom: "Lonely Planet"
          }
        ])
      );
      server.post(schedulingUrl, (_schema, request) => {
        schedulingPosts(JSON.parse(request.requestBody));
        return new MirageResponse(500);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Add Art museum" })
    );
    await user.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: /June? 11, 2099/
      })
    );
    const days = within(
      await canvas.findByRole("region", { name: "Itinerary days" })
    );
    const draft = within(
      await days.findByRole("form", { name: "Add Art museum" })
    );
    await user.type(await draft.findByLabelText("Visit duration"), "1h");
    await expect(draft.getByLabelText("Start clock")).toBeVisible();
    await expect(draft.getByLabelText("Itinerary time zone")).toHaveValue("");
    const blocked = await openCheckDetails(canvasElement, user);
    await expect(
      blocked.getByRole("button", { name: "Check itinerary" })
    ).toHaveAccessibleDescription(
      "Finish or cancel adding the attraction first."
    );
    await user.click(blocked.getByRole("button", { name: "Check details" }));
    const details = within(
      await overlay(canvasElement).findByRole("group", {
        name: "Check details"
      })
    );
    await waitFor(() =>
      expect(
        details.getByText("Finish or cancel adding the attraction first.")
      ).toBeVisible()
    );
    await user.keyboard("{Escape}");
    await closeCheckDetails(canvasElement, user, blocked);
    await user.click(draft.getByRole("button", { name: "Cancel" }));
    await expect(days.queryByRole("form")).not.toBeInTheDocument();
    const attraction = within(
      canvas.getByRole("article", { name: "Art museum" })
    );
    await expect(
      attraction.queryByText(/^Visit duration:/)
    ).not.toBeInTheDocument();
    await expect(schedulingPosts).not.toHaveBeenCalled();
    const ready = await openCheckDetails(canvasElement, user);
    await expect(
      ready.getByRole("button", { name: "Check itinerary" })
    ).not.toHaveAttribute("aria-disabled", "true");
  }
};

function savedTimeline(start: string, end: string): ItineraryFixture {
  const saved = itineraryFixture("2099-06-10", "2099-06-24");
  saved.timeZone = "Europe/Rome";
  saved.lastCheckedAt = "2099-06-01T10:00:00Z";
  saved.checkState = "MANUALLY_CHECKED";
  saved.days[0].entries.push({
    entryId: 42,
    attractionId: 5,
    name: "Museum",
    attractionGroup: "PRIMARY",
    category: "ART_MUSEUM",
    infoFrom: "Lonely Planet",
    fixedStart: false,
    mustVisit: true,
    workingHours: dailyWorkingHours({ span: "00-24" }),
    warnings: [],
    timing: { start, end, zone: "Europe/Rome" }
  });
  return saved;
}

function compositionTimeline(): ItineraryFixture {
  const saved = savedTimeline(
    "2099-06-10T09:00+02:00",
    "2099-06-10T09:30+02:00"
  );
  saved.days[0].entries.push({
    entryId: 43,
    attractionId: 6,
    name: "Garden",
    attractionGroup: "SECONDARY",
    category: "PARK",
    infoFrom: "Lonely Planet",
    fixedStart: true,
    mustVisit: false,
    workingHours: dailyWorkingHours({ span: "00-24" }),
    warnings: [],
    timing: {
      start: "2099-06-10T11:00+02:00",
      end: "2099-06-10T11:30+02:00",
      zone: "Europe/Rome"
    }
  });
  saved.unscheduledAttractions.push({
    attractionId: 8,
    name: "Luna Cafe",
    place: "Rome",
    attractionGroup: "SECONDARY",
    category: "EATERY",
    infoFrom: "Lonely Planet",
    mustVisit: false,
    visitDuration: { minMinutes: 30, maxMinutes: 30 }
  });
  return saved;
}

export const OpensDayStatisticsIndividually: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved: ItineraryFixture<ItineraryEntry> = compositionTimeline();
      const [day] = saved.days;
      const [museum, garden] = day.entries;
      museum.outgoingTransfer = {
        fromEntryId: museum.entryId,
        toEntryId: garden.entryId,
        steps: [{ mode: "WALKING", minutes: 20 }]
      };
      garden.outgoingTransfer = {
        fromEntryId: garden.entryId,
        toEntryId: 44,
        steps: [{ mode: "BUS", minutes: 15 }]
      };
      day.entries.push({
        entryId: 44,
        kind: "MEAL",
        name: "Lunch",
        fixedStart: false,
        warnings: [],
        timing: {
          start: "2099-06-10T12:00+02:00",
          end: "2099-06-10T12:30+02:00",
          zone: "Europe/Rome"
        }
      });
      day.statistics = {
        sightseeingMinutes: 60,
        walkingMinutes: 20,
        walkingDistanceKm: 1.5,
        walkingDistanceEstimated: true,
        rideMinutes: 15,
        mealMinutes: 30,
        freeMinutes: 85,
        attractionTypes: [
          { category: "ART_MUSEUM", count: 1 },
          { category: "PARK", count: 1 }
        ],
        meals: [{ name: "Lunch", start: "2099-06-10T12:00+02:00" }]
      };
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    await expect(
      day.getByRole("img", {
        name: "Time split: Visiting attractions: 1h, Walking: 20m, Rides: 15m, Rest: 1h 55m"
      })
    ).toBeVisible();
    const body = overlay(canvasElement);
    await user.click(
      await day.findByRole("button", { name: "Visiting attractions: 1h" })
    );
    const sights = await body.findByRole("dialog", {
      name: "Visiting attractions"
    });
    await waitFor(() =>
      expect(within(sights).getByText("Art museum")).toBeVisible()
    );

    const walking = day.getByRole("button", {
      name: "Walking distance: ≈1.5 km"
    });
    await user.click(walking);
    const travel = within(
      await body.findByRole("dialog", { name: "Getting around" })
    );
    await waitFor(() => expect(sights).not.toBeInTheDocument());
    await waitFor(() =>
      expect(travel.getByText("20m · ≈1.5 km")).toBeVisible()
    );
    await expect(travel.getByText("15m")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(walking).toHaveFocus());

    await user.tab();
    const restButton = day.getByRole("button", { name: "Rest: 1h 55m" });
    await expect(restButton).toHaveFocus();
    await user.keyboard("{Enter}");
    const rest = within(await body.findByRole("dialog", { name: "Rest" }));
    await waitFor(() => expect(rest.getByText("30m")).toBeVisible());
    await expect(rest.getByText("1h 25m")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(restButton).toHaveFocus());

    await user.tab();
    await expect(
      day.getByRole("button", { name: "Meals: 1 meal" })
    ).toHaveFocus();
    await user.keyboard(" ");
    const meals = within(await body.findByRole("dialog", { name: "Meals" }));
    await waitFor(() => expect(meals.getByText("Lunch")).toBeVisible());
    await expect(meals.getByText("12:00")).toBeVisible();
  }
};

export const ShortAndBusyDaysFillFromTheTop: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "1200px" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = compositionTimeline();
      saved.days[1].entries.push({
        entryId: 44,
        attractionId: 7,
        name: "Colosseum",
        attractionGroup: "PRIMARY",
        category: "HISTORIC_SITE",
        infoFrom: "Lonely Planet",
        fixedStart: false,
        mustVisit: true,
        warnings: [],
        timing: {
          start: "2099-06-11T09:00:15+02:00",
          end: "2099-06-11T10:00:15+02:00",
          zone: "Europe/Rome"
        }
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const busyDay = await canvas.findByRole("article", {
      name: /Jun 10, 2099/
    });
    const pool = canvas.getByRole("region", {
      name: "Unscheduled attractions"
    });
    await expect(pool.getBoundingClientRect().bottom).toBeCloseTo(
      busyDay.getBoundingClientRect().bottom,
      0
    );
    const museum = await canvas.findByRole("listitem", { name: "Museum" });
    const garden = canvas.getByRole("listitem", { name: "Garden" });
    const firstEntryOffset =
      museum.getBoundingClientRect().top - busyDay.getBoundingClientRect().top;
    await expect(garden.getBoundingClientRect().top).toBeGreaterThan(
      museum.getBoundingClientRect().bottom
    );

    await user.click(canvas.getByRole("button", { name: /^Days? .* of 15$/ }));
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: /Jun 11, 2099/
      })
    );
    const shortDay = await canvas.findByRole("article", {
      name: /Jun 11, 2099/
    });
    const colosseum = await within(shortDay).findByRole("listitem", {
      name: "Colosseum"
    });
    await expect(
      colosseum.getBoundingClientRect().top -
        shortDay.getBoundingClientRect().top
    ).toBeCloseTo(firstEntryOffset, 0);
    for (const clock of within(colosseum).getAllByRole("textbox")) {
      await expect(clock.scrollWidth).toBeLessThanOrEqual(clock.clientWidth);
    }
  }
};

const mealSuggestionCases = [
  {
    anchor: "Museum",
    start: "12:00",
    end: "12:29",
    name: "Breakfast",
    length: "30"
  },
  {
    anchor: "Courtyard",
    start: "12:29",
    end: "12:30",
    name: "Lunch",
    length: "60"
  },
  {
    anchor: "Gallery",
    start: "15:00",
    end: "15:59",
    name: "Lunch",
    length: "60"
  },
  {
    anchor: "Tower",
    start: "15:59",
    end: "16:00",
    name: "Dinner",
    length: "90"
  }
] as const;

export const SuggestsQuickMealsAtTheInsertionClock: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = savedTimeline(
        "2099-06-10T12:00+02:00",
        "2099-06-10T12:29+02:00"
      );
      const [museum] = saved.days[0].entries;
      saved.days[0].entries = mealSuggestionCases.map(
        ({ anchor, start, end }, index) => ({
          ...museum,
          entryId: 42 + index,
          attractionId: 5 + index,
          name: anchor,
          timing: {
            start: `2099-06-10T${start}+02:00`,
            end: `2099-06-10T${end}+02:00`,
            zone: "Europe/Rome"
          }
        })
      );
      itemWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(`${itineraryUrl}/items`, (_schema, request) => {
        itemWrites(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    for (const { anchor, name, length } of mealSuggestionCases) {
      await user.click(
        await canvas.findByRole("button", { name: `Add item after ${anchor}` })
      );
      await user.click(
        await overlay(canvasElement).findByRole("menuitem", { name: "Meal..." })
      );
      const dialog = within(
        await overlay(canvasElement).findByRole("dialog", { name: "Add meal" })
      );
      await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue(
        name
      );
      await expect(
        dialog.getByRole("textbox", { name: "Planned length (minutes)" })
      ).toHaveValue(length);
      await user.click(dialog.getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(
          overlay(canvasElement).queryByRole("dialog")
        ).not.toBeInTheDocument()
      );
    }
    await expect(itemWrites).not.toHaveBeenCalled();
  }
};

export const ChoosesAMealAndStartTogetherOnAnEmptyDay: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-24"
      );
      itemWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/items`,
        (_schema, request) => {
          const intent: AddItineraryItemRequest = JSON.parse(
            request.requestBody
          );
          itemWrites(intent);
          saved.timeZone = "Europe/Rome";
          saved.days[0].entries = [
            {
              entryId: 55,
              kind: "MEAL",
              name: "Lunch",
              fixedStart: false,
              warnings: [],
              timing: {
                start: "2099-06-10T13:15+02:00",
                end: "2099-06-10T14:15+02:00",
                zone: "Europe/Rome"
              }
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
    );
    await user.click(await body.findByRole("menuitem", { name: "Meal..." }));
    const dialog = within(
      await body.findByRole("dialog", { name: "Add meal" })
    );
    const start = dialog.getByLabelText(/^Start clock/);
    const add = dialog.getByRole("button", { name: "Add item" });
    await expect(start).toHaveValue("");
    await expect(dialog.getByRole("combobox", { name: "Meal" })).toHaveValue(
      ""
    );
    await expect(add).toBeDisabled();
    await user.selectOptions(
      dialog.getByRole("combobox", { name: "Meal" }),
      "Lunch"
    );
    fireEvent.change(start, { target: { value: "13:15" } });
    await user.type(
      dialog.getByRole("combobox", { name: "Itinerary time zone" }),
      "Europe/Rome"
    );
    await expect(itemWrites).not.toHaveBeenCalled();
    await user.click(add);
    await expect(
      await canvas.findByRole("listitem", { name: "Lunch" })
    ).toBeVisible();
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenCalledWith({
      date: "2099-06-10",
      startTime: "13:15",
      timeZone: "Europe/Rome",
      kind: "MEAL",
      item: { name: "Lunch", plannedMinutes: 60, fixedStart: false }
    });
  }
};

export const ReviewsAJourneyZoneBeforeSaving: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-24"
      );
      saved.timeZone = "Europe/Belgrade";
      const route = {
        mode: "FLIGHT" as const,
        origin: "Belgrade",
        destination: "Lisbon",
        destinationZone: "Europe/Lisbon"
      };
      const timing = {
        zone: "Europe/Belgrade",
        start: "2099-06-10T21:00+02:00",
        end: "2099-06-10T23:00+01:00"
      };
      const name = "Belgrade \u2192 Lisbon";
      const replies: Record<string, () => MirageResponse> = {
        preview: () =>
          new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              errorMessage:
                "Review and confirm the resulting itinerary time zone and clock changes.",
              zonePreview: {
                approval: "confirmed-flight",
                entries: [
                  {
                    name,
                    after: { ...timing, destinationZone: route.destinationZone }
                  }
                ]
              }
            }
          ),
        "confirmed-flight": () => {
          saved.days[0].entries = [
            {
              entryId: 55,
              name,
              kind: "TRANSPORT",
              fixedStart: true,
              warnings: [],
              timing,
              transport: route
            }
          ];
          return new MirageResponse(204);
        }
      };
      itemWrites.mockClear();
      timingPuts.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/items`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          const approval =
            request.requestHeaders["x-itinerary-zone-review"] ?? "preview";
          return replies[approval]?.() ?? new MirageResponse(400);
        },
        { timing: 0 }
      );
      server.put(
        `${entryUrl}/fixed-start`,
        (_schema, request) => {
          const body: { fixedStart: boolean } = JSON.parse(request.requestBody);
          timingPuts(request.params.entryId, body);
          saved.days[0].entries[0].fixedStart = body.fixedStart;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.put(
        `${entryUrl}/transport`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          return new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              zonePreview: {
                approval: "clear-arrival-zone",
                entries: [
                  {
                    name,
                    before: {
                      ...timing,
                      destinationZone: route.destinationZone
                    },
                    after: { ...timing, end: "2099-06-11T00:00+02:00" }
                  }
                ]
              }
            }
          );
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Transport..." })
    );
    const form = within(
      await body.findByRole("dialog", { name: "Add transport" })
    );
    await user.selectOptions(
      form.getByRole("combobox", { name: "Mode" }),
      "FLIGHT"
    );
    await user.type(form.getByRole("textbox", { name: "Origin" }), "Belgrade");
    await user.type(
      form.getByRole("textbox", { name: "Destination" }),
      "Lisbon"
    );
    await user.type(
      form.getByLabelText("Destination time zone"),
      "Europe/Lisbon"
    );
    fireEvent.change(form.getByLabelText(/^Departure clock/), {
      target: { value: "21:00" }
    });
    await user.type(
      form.getByRole("textbox", { name: "Planned length (minutes)" }),
      "180"
    );
    await user.click(form.getByRole("button", { name: "Add item" }));
    const preview = within(
      await body.findByRole("dialog", { name: "Map the days" })
    );
    await waitFor(() =>
      expect(preview.getByText(/23:00.*Europe\/Lisbon/)).toBeVisible()
    );
    await user.click(await preview.findByRole("button", { name: "Cancel" }));
    await expect(
      canvas.queryByRole("listitem", { name: "Belgrade \u2192 Lisbon" })
    ).not.toBeInTheDocument();

    await user.click(await form.findByRole("button", { name: "Add item" }));
    const reopened = within(
      await body.findByRole("dialog", { name: "Map the days" })
    );
    await user.click(
      await reopened.findByRole("button", { name: "Confirm changes" })
    );
    const entry = within(
      await canvas.findByRole("listitem", { name: "Belgrade \u2192 Lisbon" })
    );
    await expect(
      entry.getByRole("textbox", {
        name: "Arrival clock for Belgrade \u2192 Lisbon"
      })
    ).toHaveValue("23:00");
    await expect(itemWrites).toHaveBeenLastCalledWith({
      date: "2099-06-10",
      startTime: "21:00",
      kind: "TRANSPORT",
      transport: {
        fixedStart: true,
        plannedMinutes: 180,
        route: {
          mode: "FLIGHT",
          origin: "Belgrade",
          destination: "Lisbon",
          destinationZone: "Europe/Lisbon"
        }
      }
    });

    const lock = entry.getByRole("button", {
      name: "Fixed start for Belgrade \u2192 Lisbon"
    });
    await user.click(lock);
    await waitFor(() => expect(lock).toHaveAttribute("aria-pressed", "false"));
    await expect(timingPuts).toHaveBeenCalledWith("55", { fixedStart: false });

    const flight = entry.getByRole("button", {
      name: "Flight Belgrade \u2192 Lisbon"
    });
    await user.click(flight);
    const edit = within(
      await body.findByRole("dialog", { name: "Edit transport" })
    );
    await user.clear(edit.getByLabelText("Destination time zone"));
    const note = edit.getByRole("textbox", { name: "Entry note" });
    await user.type(note, "Terminal 2");
    await user.click(edit.getByRole("button", { name: "Save" }));
    const review = within(
      await body.findByRole("dialog", { name: "Map the days" })
    );
    await user.click(await review.findByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(edit.getByRole("button", { name: "Save" })).toBeEnabled()
    );
    await expect(note).toHaveValue("Terminal 2");
    await expect(itemWrites).toHaveBeenLastCalledWith({
      route: { mode: "FLIGHT", origin: "Belgrade", destination: "Lisbon" },
      plannedMinutes: 180,
      fixedStart: false,
      note: "Terminal 2"
    });
    await user.click(edit.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(flight).toHaveFocus());
  }
};

export const RecoversALinkedStayAfterLostReply: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-24"
      );
      const stay = {
        stayId: 7,
        arrivalDate: "2099-06-10",
        nights: 1,
        checkInFrom: "15:00",
        checkOutBy: "11:00"
      };
      itemWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/stays`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          saved.timeZone = "Europe/Rome";
          saved.days[0].entries = [
            {
              entryId: 55,
              kind: "CHECK_IN",
              name: "Hotel Danube",
              fixedStart: false,
              warnings: [],
              timing: {
                start: "2099-06-10T18:30+02:00",
                end: "2099-06-10T18:45+02:00",
                zone: "Europe/Rome"
              },
              stay
            }
          ];
          saved.days[1].entries = [
            {
              entryId: 56,
              kind: "CHECK_OUT",
              name: "Hotel Danube",
              fixedStart: false,
              warnings: [],
              timing: {
                start: "2099-06-11T09:00+02:00",
                end: "2099-06-11T09:15+02:00",
                zone: "Europe/Rome"
              },
              stay
            }
          ];
          return new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
    );
    await user.click(await body.findByRole("menuitem", { name: "Stay..." }));
    const dialog = within(
      await body.findByRole("dialog", { name: "Add stay" })
    );
    const checkIn = dialog.getByLabelText(/^Check-in start/);
    const checkOut = dialog.getByLabelText(/^Check-out start/);
    const checkInFrom = dialog.getByLabelText(/^Check-in from/);
    const checkOutBy = dialog.getByLabelText(/^Check-out by/);
    await expect(checkInFrom).toHaveValue("");
    await expect(checkOutBy).toHaveValue("");
    fireEvent.change(checkInFrom, { target: { value: "15:00" } });
    fireEvent.change(checkOutBy, { target: { value: "11:00" } });
    await expect(checkIn).toHaveValue("");
    await expect(checkOut).toHaveValue("");
    await expect(
      dialog.getByRole("button", { name: "Add stay" })
    ).toBeDisabled();
    await user.type(
      dialog.getByRole("textbox", { name: "Stay name" }),
      "Hotel Danube"
    );
    fireEvent.change(checkIn, { target: { value: "18:30" } });
    fireEvent.change(checkOut, { target: { value: "09:00" } });
    await user.type(
      dialog.getByRole("combobox", { name: "Itinerary time zone" }),
      "Europe/Rome"
    );
    await user.click(dialog.getByRole("button", { name: "Add stay" }));
    await user.click(
      await dialog.findByRole("button", { name: "Inspect saved itinerary" })
    );
    await expect(
      await canvas.findByRole("listitem", { name: "Check-in: Hotel Danube" })
    ).toBeVisible();
    await expect(canvas.getByText(/Check-in from 15:00/)).toBeVisible();
    await expect(
      body.queryByRole("dialog", { name: "Add stay" })
    ).not.toBeInTheDocument();
    await user.click(canvas.getByRole("button", { name: "Next day" }));
    await expect(
      await canvas.findByRole("listitem", { name: "Check-out: Hotel Danube" })
    ).toBeVisible();
    await expect(canvas.getByText("Check-out by 11:00")).toBeVisible();
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenCalledWith({
      stay: {
        name: "Hotel Danube",
        arrivalDate: "2099-06-10",
        nights: 1,
        checkInFrom: "15:00",
        checkOutBy: "11:00"
      },
      checkInStart: "18:30",
      checkOutStart: "09:00",
      timeZone: "Europe/Rome"
    });
  }
};

export const EditsStayPositionsAndReviewsRemovalFromCheckout: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-24"
      );
      saved.timeZone = "Europe/Rome";
      const stay = {
        stayId: 7,
        arrivalDate: "2099-06-10",
        nights: 1,
        note: "Booking under Ana"
      };
      const transfer = {
        fromEntryId: 56,
        toEntryId: 65,
        steps: [{ mode: "WALKING", minutes: 5 }],
        note: "Via the bridge"
      } satisfies ItineraryTransferDto;
      const checkIn: TypedItineraryEntryResponse = {
        entryId: 55,
        kind: "CHECK_IN",
        name: "Hotel Danube",
        fixedStart: false,
        timing: {
          start: "2099-06-10T18:30+02:00",
          end: "2099-06-10T18:45+02:00",
          zone: "Europe/Rome"
        },
        warnings: [],
        stay
      };
      const checkOut: TypedItineraryEntryResponse = {
        entryId: 56,
        kind: "CHECK_OUT",
        name: "Hotel Danube",
        fixedStart: false,
        timing: {
          start: "2099-06-11T09:00+02:00",
          end: "2099-06-11T09:15+02:00",
          zone: "Europe/Rome"
        },
        warnings: [],
        stay,
        note: "Return the key",
        outgoingTransfer: transfer
      };
      const station: TypedItineraryEntryResponse = {
        entryId: 65,
        kind: "OTHER",
        name: "Walk to station",
        fixedStart: false,
        warnings: [],
        timing: {
          start: "2099-06-11T10:00+02:00",
          end: "2099-06-11T10:30+02:00",
          zone: "Europe/Rome"
        }
      };
      saved.days[0].entries = [checkIn];
      saved.days[1].entries = [checkOut, station];
      saved.days[2].entries = [
        {
          ...station,
          entryId: 66,
          name: "Collect tickets",
          timing: {
            start: "2099-06-12T10:00+02:00",
            end: "2099-06-12T10:30+02:00",
            zone: "Europe/Rome"
          }
        }
      ];
      const review = (
        stayPreview: ItineraryStayPreviewResponse
      ): MirageResponse =>
        new MirageResponse(
          409,
          {},
          {
            errorCode: "RESOURCE_HAS_DEPENDENCIES",
            errorMessage: "Review and confirm the linked stay changes.",
            stayPreview
          }
        );
      itemWrites.mockClear();
      compositionWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${itineraryUrl}/stays/7`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          return review({
            action: "EDIT",
            approval: "stay-edit",
            name: "Hotel Danube",
            arrivalDate: "2099-06-11",
            nights: 1,
            transfersToRemove: [
              { fromName: "Hotel Danube", toName: station.name, transfer }
            ],
            entries: [
              {
                entryId: 55,
                name: "Check-in: Hotel Danube",
                before: checkIn.timing,
                after: {
                  zone: "Europe/Rome",
                  start: "2099-06-11T09:45+02:00",
                  end: "2099-06-11T10:00+02:00"
                }
              },
              {
                entryId: 56,
                name: "Check-out: Hotel Danube",
                before: checkOut.timing,
                after: {
                  zone: "Europe/Rome",
                  start: "2099-06-12T09:45+02:00",
                  end: "2099-06-12T10:00+02:00"
                }
              }
            ]
          });
        },
        { timing: 0 }
      );
      server.del(
        `${itineraryUrl}/entries/56`,
        (_schema, request) => {
          const approval = request.requestHeaders["x-itinerary-zone-review"];
          compositionWrites(approval);
          switch (approval) {
            case "stay-remove":
              saved.days[0].entries = [];
              saved.days[1].entries = [station];
              return new MirageResponse(204);
            default:
              return review({
                action: "REMOVE",
                approval: "stay-remove",
                name: "Hotel Danube",
                arrivalDate: stay.arrivalDate,
                nights: 1,
                removedNotes: { stay: stay.note, checkOut: checkOut.note },
                transfersToRemove: [
                  { fromName: "Hotel Danube", toName: station.name, transfer }
                ],
                entries: [
                  {
                    entryId: 55,
                    name: "Check-in: Hotel Danube",
                    before: checkIn.timing
                  },
                  {
                    entryId: 56,
                    name: "Check-out: Hotel Danube",
                    before: checkOut.timing
                  }
                ]
              });
          }
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(await canvas.findByRole("button", { name: "Next day" }));
    const departure = within(
      await canvas.findByRole("listitem", { name: "Check-out: Hotel Danube" })
    );
    await user.click(departure.getByRole("button", { name: "Hotel Danube" }));
    const editor = within(
      await body.findByRole("dialog", { name: "Edit stay" })
    );
    await expect(
      editor.getByRole("textbox", { name: "Stay note" })
    ).toHaveValue("Booking under Ana");
    fireEvent.change(editor.getByLabelText(/^Arrival date/), {
      target: { value: "2099-06-11" }
    });
    const checkInPosition = editor.getByRole("combobox", {
      name: "Check-in position"
    });
    await expect(checkInPosition).toHaveValue("");
    await expect(
      editor.getByRole("combobox", { name: "Check-out position" })
    ).toHaveValue("66");
    await user.selectOptions(
      checkInPosition,
      editor.getByRole("option", { name: "Before Walk to station" })
    );
    await user.click(editor.getByRole("button", { name: "Save stay" }));
    const preview = within(
      await body.findByRole("dialog", { name: "Review stay changes" })
    );
    await waitFor(() =>
      expect(preview.getByText("Via the bridge")).toBeVisible()
    );
    await user.click(preview.getByRole("button", { name: "Cancel" }));
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenCalledWith({
      stay: {
        name: "Hotel Danube",
        arrivalDate: "2099-06-11",
        nights: 1,
        note: "Booking under Ana"
      },
      checkInPosition: { beforeEntryId: 65 },
      checkOutPosition: { beforeEntryId: 66 },
      checkOutNote: "Return the key"
    });
    await waitFor(() =>
      expect(editor.getByRole("button", { name: "Cancel" })).toBeEnabled()
    );
    await user.click(editor.getByRole("button", { name: "Cancel" }));

    await user.click(
      departure.getByRole("button", { name: "Actions for Hotel Danube" })
    );
    await expect(
      body.queryByRole("menuitem", { name: "Move to day..." })
    ).not.toBeInTheDocument();
    await user.click(
      await body.findByRole("menuitem", { name: "Remove whole stay..." })
    );
    const removal = within(
      await body.findByRole("dialog", { name: "Remove stay at Hotel Danube?" })
    );
    await waitFor(() =>
      expect(removal.getByText("Stay note: Booking under Ana")).toBeVisible()
    );
    await expect(
      removal.getByText("Check-out entry note: Return the key")
    ).toBeVisible();
    await expect(removal.getByText("Via the bridge")).toBeVisible();
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await user.click(removal.getByRole("button", { name: "Remove stay" }));
    const previousDay = await canvas.findByRole("button", {
      name: "Previous day"
    });
    await waitFor(() =>
      expect(
        canvas.queryByRole("listitem", { name: "Check-out: Hotel Danube" })
      ).not.toBeInTheDocument()
    );
    await user.click(previousDay);
    await expect(
      canvas.queryByRole("listitem", { name: "Check-in: Hotel Danube" })
    ).not.toBeInTheDocument();
    await expect(compositionWrites).toHaveBeenCalledTimes(2);
    await expect(compositionWrites).toHaveBeenLastCalledWith("stay-remove");
  }
};

export const RecoversAnOvernightTransportAddedByArrival: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-24"
      );
      saved.timeZone = "Europe/Rome";
      const transport: TypedItineraryEntryResponse = {
        entryId: 55,
        kind: "TRANSPORT",
        name: "Rome \u2192 Milan",
        transport: { mode: "TRAIN", origin: "Rome", destination: "Milan" },
        fixedStart: true,
        warnings: [],
        note: "Carriage 4",
        timing: {
          start: "2099-06-10T23:00+02:00",
          end: "2099-06-11T02:00+02:00",
          zone: "Europe/Rome"
        }
      };
      itemWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/items`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          saved.days[0].entries = [transport];
          return new MirageResponse(500);
        },
        { timing: 0 }
      );
      server.put(
        `${entryUrl}/transport`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          saved.days[0].entries = [
            {
              ...transport,
              name: "Rome \u2192 Florence",
              transport: {
                mode: "BUS",
                origin: "Rome",
                destination: "Florence"
              },
              timing: { ...transport.timing, end: "2099-06-11T01:00+02:00" }
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Transport..." })
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Add transport" })
    );
    const add = dialog.getByRole("button", { name: "Add item" });
    await expect(add).toBeDisabled();
    await user.selectOptions(
      dialog.getByRole("combobox", { name: "Mode" }),
      "TRAIN"
    );
    await user.type(dialog.getByRole("textbox", { name: "Origin" }), "Rome");
    await user.type(
      dialog.getByRole("textbox", { name: "Destination" }),
      "Milan"
    );
    fireEvent.change(dialog.getByLabelText(/^Departure clock/), {
      target: { value: "23:00" }
    });
    await user.click(
      dialog.getByRole("radio", { name: "Arrival date and time" })
    );
    fireEvent.change(dialog.getByLabelText(/^Arrival date\s*\*?$/), {
      target: { value: "2099-06-11" }
    });
    fireEvent.change(dialog.getByLabelText(/^Arrival clock/), {
      target: { value: "02:00" }
    });
    await user.type(
      dialog.getByRole("textbox", { name: "Entry note" }),
      "Carriage 4"
    );
    await user.click(add);
    await user.click(
      await dialog.findByRole("button", { name: "Inspect saved itinerary" })
    );
    await waitFor(() =>
      expect(
        body.queryByRole("dialog", { name: "Add transport" })
      ).not.toBeInTheDocument()
    );

    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenNthCalledWith(1, {
      date: "2099-06-10",
      startTime: "23:00",
      kind: "TRANSPORT",
      transport: {
        route: { mode: "TRAIN", origin: "Rome", destination: "Milan" },
        arrival: { endDate: "2099-06-11", endTime: "02:00" },
        fixedStart: true,
        note: "Carriage 4"
      }
    });
    const day = within(await canvas.findByRole("article", { name: /Jun 10/ }));
    const entry = within(
      day.getByRole("listitem", { name: "Rome \u2192 Milan" })
    );
    const arrival = entry.getByRole("textbox", {
      name: "Arrival clock for Rome \u2192 Milan"
    });
    await expect(arrival).toHaveValue("02:00");
    await expect(arrival).toHaveAccessibleDescription(
      /Planned length: 180 min\./
    );
    await expect(entry.getByText("11 Jun")).toBeVisible();
    await expect(
      entry.queryByRole("textbox", { name: /Planned length/ })
    ).not.toBeInTheDocument();

    const route = entry.getByRole("button", {
      name: "Train Rome \u2192 Milan"
    });
    const departure = entry.getByRole("textbox", {
      name: "Departure clock for Rome \u2192 Milan"
    });
    const marker = entry
      .getByTitle("Drag Rome \u2192 Milan")
      .getBoundingClientRect();
    await expect(marker.left).toBeGreaterThan(
      departure.getBoundingClientRect().right
    );
    await expect(route.getBoundingClientRect().left).toBeGreaterThan(
      marker.right
    );
    await expect(arrival.getBoundingClientRect().top).toBeGreaterThan(
      departure.getBoundingClientRect().top
    );
    await user.click(route);
    const surface = await body.findByRole("dialog", { name: "Edit transport" });
    const firstEdit = within(surface);
    await waitFor(() => {
      const anchor = route.getBoundingClientRect();
      const editor = surface.getBoundingClientRect();
      const distanceFromAnchor = Math.min(
        Math.abs(editor.top - anchor.bottom),
        Math.abs(editor.bottom - anchor.top),
        Math.abs(editor.left - anchor.right),
        Math.abs(editor.right - anchor.left)
      );
      expect(distanceFromAnchor).toBeLessThan(16);
    });
    await waitFor(() =>
      expect(firstEdit.getByText(/Jun 11, 2099 02:00/)).toBeVisible()
    );
    const editorBox = surface.getBoundingClientRect();
    const originBox = firstEdit
      .getByRole("textbox", { name: "Origin" })
      .getBoundingClientRect();
    const destinationBox = firstEdit
      .getByRole("textbox", { name: "Destination" })
      .getBoundingClientRect();
    const plannedLengthBox = firstEdit
      .getByRole("textbox", { name: "Planned length (minutes)" })
      .getBoundingClientRect();
    await expect(originBox.right).toBeLessThanOrEqual(destinationBox.left);
    await expect(destinationBox.right).toBeLessThanOrEqual(editorBox.right);
    await expect(plannedLengthBox.right).toBeLessThanOrEqual(editorBox.right);
    const note = firstEdit.getByRole("textbox", { name: "Entry note" });
    await user.clear(note);
    await user.type(note, "Not saved");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(route).toHaveFocus());
    await expect(itemWrites).toHaveBeenCalledTimes(1);

    await user.keyboard("{Enter}");
    const edit = within(
      await body.findByRole("dialog", { name: "Edit transport" })
    );
    await expect(edit.getByRole("textbox", { name: "Entry note" })).toHaveValue(
      "Carriage 4"
    );
    await expect(edit.getByRole("combobox", { name: "Mode" })).toHaveValue(
      "TRAIN"
    );
    const destination = edit.getByRole("textbox", { name: "Destination" });
    await expect(destination).toHaveValue("Milan");
    await user.selectOptions(
      edit.getByRole("combobox", { name: "Mode" }),
      "BUS"
    );
    await user.clear(destination);
    await user.type(destination, "Florence");
    const length = edit.getByRole("textbox", {
      name: "Planned length (minutes)"
    });
    await expect(length).toHaveValue("180");
    await user.clear(length);
    await user.type(length, "120");
    await user.click(edit.getByRole("button", { name: "Save" }));
    const updated = within(
      await day.findByRole("listitem", { name: "Rome \u2192 Florence" })
    );
    await waitFor(() => expect(route).toHaveFocus());
    await expect(
      updated.getByRole("textbox", {
        name: "Arrival clock for Rome \u2192 Florence"
      })
    ).toHaveValue("01:00");
    await expect(itemWrites).toHaveBeenCalledTimes(2);
    await expect(itemWrites).toHaveBeenNthCalledWith(2, {
      route: { mode: "BUS", origin: "Rome", destination: "Florence" },
      plannedMinutes: 120,
      fixedStart: true,
      note: "Carriage 4"
    });
  }
};

function departureLockStory(
  mode: NonNullable<TypedItineraryEntryResponse["transport"]>["mode"],
  expectedLock: "Fixed" | "Lock"
): Story {
  return {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      configureTripServer: (server: Server) => {
        const saved = itineraryFixture<ItineraryEntry>(
          "2099-06-10",
          "2099-06-10"
        );
        saved.timeZone = "Europe/Rome";
        server.get(itineraryUrl, () => saved, { timing: 0 });
        server.post(
          `${itineraryUrl}/items`,
          (_schema, request) => {
            const { transport }: AddItineraryItemRequest = JSON.parse(
              request.requestBody
            );
            const { route, fixedStart = false } = transport!;
            saved.days[0].entries = [
              {
                entryId: 55,
                kind: "TRANSPORT",
                name: `${route.origin} \u2192 ${route.destination}`,
                transport: route,
                fixedStart,
                warnings: [],
                timing: {
                  start: "2099-06-10T10:20+02:00",
                  end: "2099-06-10T11:10+02:00",
                  zone: "Europe/Rome"
                }
              }
            ];
            return new MirageResponse(204);
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const body = overlay(canvasElement);
      const user = setupUser();
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      await user.click(
        await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Transport..." })
      );
      const form = within(
        await body.findByRole("dialog", { name: "Add transport" })
      );
      await user.selectOptions(
        form.getByRole("combobox", { name: "Mode" }),
        mode
      );
      await user.type(form.getByRole("textbox", { name: "Origin" }), "Port A");
      await user.type(
        form.getByRole("textbox", { name: "Destination" }),
        "Port B"
      );
      fireEvent.change(form.getByLabelText(/^Departure clock/), {
        target: { value: "10:20" }
      });
      await user.type(
        form.getByRole("textbox", { name: "Planned length (minutes)" }),
        "50"
      );
      await user.click(form.getByRole("button", { name: "Add item" }));
      await expect(
        await canvas.findByRole("button", {
          name: `${expectedLock} start for Port A \u2192 Port B`
        })
      ).toBeInTheDocument();
    }
  };
}

export const BoatDepartureStartsFixed = departureLockStory("BOAT", "Fixed");
export const BusDepartureStartsUnlocked = departureLockStory("BUS", "Lock");
export const MetroDepartureStartsUnlocked = departureLockStory("METRO", "Lock");
export const TramDepartureStartsUnlocked = departureLockStory("TRAM", "Lock");
export const CarDepartureStartsUnlocked = departureLockStory("CAR", "Lock");

export const OnlySavesAShorterMealWhenTheUserChoosesIt: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const fixture = compositionTimeline();
      fixture.days[0].entries[1].timing = {
        start: "2099-06-10T09:40+02:00",
        end: "2099-06-10T10:10+02:00",
        zone: "Europe/Rome"
      };
      const saved: ItineraryFixture<ItineraryEntry> = fixture;
      itemWrites.mockClear();
      const responses = [
        () =>
          new MirageResponse(
            400,
            {},
            {
              errorCode: "BAD_REQUEST",
              errorMessage:
                "That timing conflicts with the fixed start of Garden. Choose another clock or length.",
              maximumPlannedMinutes: 10
            }
          ),
        () => {
          saved.days[0].entries.splice(1, 0, {
            entryId: 55,
            kind: "MEAL",
            name: "Breakfast",
            fixedStart: false,
            warnings: [],
            timing: {
              start: "2099-06-10T09:30+02:00",
              end: "2099-06-10T09:40+02:00",
              zone: "Europe/Rome"
            }
          });
          return new MirageResponse(204);
        },
        () =>
          new MirageResponse(
            400,
            {},
            {
              errorCode: "BAD_REQUEST",
              errorMessage:
                "That timing conflicts with the fixed start of Garden. Choose another clock or length.",
              maximumPlannedMinutes: 0
            }
          )
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/items`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          return responses.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Add item after Museum" })
    );
    await user.click(await body.findByRole("menuitem", { name: "Meal..." }));
    const dialog = within(
      await body.findByRole("dialog", { name: "Add meal" })
    );
    const add = dialog.getByRole("button", { name: "Add item" });
    const length = dialog.getByRole("textbox", {
      name: "Planned length (minutes)"
    });
    await user.click(add);
    const shorter = await dialog.findByRole("button", {
      name: "Use 10 minutes"
    });
    await expect(length).toHaveValue("30");
    await expect(add).toBeDisabled();
    await user.click(shorter);
    await expect(length).toHaveValue("10");
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await user.click(add);
    const meal = within(
      await canvas.findByRole("listitem", { name: "Breakfast" })
    );
    await expect(
      meal.getByRole("textbox", { name: "End clock for Breakfast" })
    ).toHaveAccessibleDescription(/Planned length: 10 min\./);
    await expect(itemWrites).toHaveBeenNthCalledWith(2, {
      date: "2099-06-10",
      afterEntryId: 42,
      kind: "MEAL",
      item: { name: "Breakfast", plannedMinutes: 10, fixedStart: false }
    });
    await user.click(
      await canvas.findByRole("button", { name: "Add item after Breakfast" })
    );
    await user.click(await body.findByRole("menuitem", { name: "Meal..." }));
    const fullGap = within(
      await body.findByRole("dialog", { name: "Add meal" })
    );
    await user.click(fullGap.getByRole("button", { name: "Add item" }));
    await waitFor(() =>
      expect(fullGap.getByText(/No positive length fits/)).toBeVisible()
    );
    await expect(
      fullGap.getByRole("button", { name: "Add item" })
    ).toBeDisabled();
    await user.click(fullGap.getByRole("button", { name: "Cancel" }));
    await expect(
      await canvas.findByRole("listitem", { name: "Breakfast" })
    ).toBeVisible();
    await expect(itemWrites).toHaveBeenCalledTimes(3);
  }
};

export const OtherItemsKeepTheirNameLengthAndNoteWhenReordered: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved: ItineraryFixture<ItineraryEntry> = compositionTimeline();
      const position = new Map<
        number | undefined,
        { index: number; clock: string; end: string }
      >([
        [43, { index: 1, clock: "09:30", end: "09:31" }],
        [undefined, { index: 2, clock: "11:30", end: "11:31" }]
      ]);
      const item: TypedItineraryEntryResponse = {
        entryId: 55,
        kind: "OTHER",
        name: "Collect keys",
        note: "Ring the bell.",
        warnings: [],
        fixedStart: false,
        timing: {
          start: "2099-06-10T11:30+02:00",
          end: "2099-06-10T11:31+02:00",
          zone: "Europe/Rome"
        }
      };
      itemWrites.mockClear();
      compositionWrites.mockClear();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/items`,
        (_schema, request) => {
          itemWrites(JSON.parse(request.requestBody));
          saved.days[0].entries.push(item);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.put(
        `${entryUrl}/position`,
        (_schema, request) => {
          const intent: MoveItineraryEntryRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(request.params.entryId, intent);
          const destination = position.get(intent.beforeEntryId);
          if (!destination)
            throw new Error("Unexpected destination in typed item story.");
          const { index, clock, end } = destination;
          const entries: ItineraryEntry[] =
            saved.days[0].entries.filter(isAttractionEntry);
          entries.splice(index, 0, {
            ...item,
            timing: {
              start: `${intent.date}T${clock}+02:00`,
              end: `${intent.date}T${end}+02:00`,
              zone: "Europe/Rome"
            }
          });
          saved.days[0].entries = entries;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Add item to .*Jun 10/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Other item..." })
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Add other item" })
    );
    const add = dialog.getByRole("button", { name: "Add item" });
    const length = dialog.getByRole("textbox", {
      name: "Planned length (minutes)"
    });
    await expect(length).toHaveValue("");
    await user.type(
      dialog.getByRole("textbox", { name: "Name" }),
      "Collect keys"
    );
    await expect(add).toBeDisabled();
    await user.type(length, "0");
    await expect(add).toBeDisabled();
    await user.clear(length);
    await user.type(length, "1");
    await user.type(
      dialog.getByRole("textbox", { name: "Entry note" }),
      "Ring the bell."
    );
    await user.click(add);
    await expect(
      await canvas.findByRole("listitem", { name: "Collect keys" })
    ).toBeVisible();
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenCalledWith({
      date: "2099-06-10",
      afterEntryId: 43,
      kind: "OTHER",
      item: {
        name: "Collect keys",
        plannedMinutes: 1,
        fixedStart: false,
        note: "Ring the bell."
      }
    });

    canvas.getByRole("button", { name: "Actions for Collect keys" }).focus();
    await user.keyboard("{Enter}");
    (await body.findByRole("menuitem", { name: "Move up" })).focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        canvas.getByRole("textbox", { name: "Start clock for Collect keys" })
      ).toHaveValue("09:30")
    );
    await expect(compositionWrites).toHaveBeenNthCalledWith(1, "55", {
      date: "2099-06-10",
      beforeEntryId: 43
    });

    dropItineraryItem(
      canvas.getByRole("button", { name: "Collect keys" }),
      canvas.getByRole("button", { name: "Add item after Garden" })
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("textbox", { name: "Start clock for Collect keys" })
      ).toHaveValue("11:30")
    );
    await expect(compositionWrites).toHaveBeenNthCalledWith(2, "55", {
      date: "2099-06-10"
    });
    const item = within(canvas.getByRole("listitem", { name: "Collect keys" }));
    await expect(
      item.getByRole("textbox", { name: "End clock for Collect keys" })
    ).toHaveAccessibleDescription(/Planned length: 1 min\./);
    await expect(
      item.getByRole("note", { name: "Entry note" })
    ).toHaveTextContent("Ring the bell.");
    await expect(
      item.queryByRole("button", { name: "On the entry for Collect keys" })
    ).not.toBeInTheDocument();
  }
};

const museumCatalogue: GetAttractionResponse = {
  attractionId: 5,
  attractionName: "Museum",
  cityName: "Rome",
  regionName: "Lazio",
  countryName: "Italy",
  attractionAddress: "1 Museum Street",
  attractionLocation: { latitude: 41.9028, longitude: 12.4964 },
  attractionCategory: "ART_MUSEUM",
  attractionType: "STABLE",
  mainAttractionName: "National Gallery",
  isTraditional: true,
  tip: "Try the side entrance",
  infoFrom: "City guide",
  infoRecorded: "2099-06-01",
  optimalVisitPeriod: { fromDate: "2099-04-01", toDate: "2099-10-31" },
  permanentlyClosedAt: "2099-06-09T14:00:00",
  changedOn: "2099-06-09T14:00:00"
};

const nightMuseumTrip = {
  ...ITINERARY_TRIP,
  fromDate: "2027-06-26",
  toDate: "2027-07-08",
  hasItineraryEntries: true
};

function hoursVisit(
  id: number,
  name: string,
  start: string,
  end: string,
  workingHours?: WorkingHoursDto
): AttractionEntry {
  return timedHoursVisit(
    id,
    name,
    { zone: "Europe/Rome", start: `${start}+02:00`, end: `${end}+02:00` },
    workingHours
  );
}

function timedHoursVisit(
  id: number,
  name: string,
  timing: AttractionEntry["timing"],
  workingHours?: WorkingHoursDto
): AttractionEntry {
  return {
    entryId: id,
    attractionId: id,
    category: "ART_MUSEUM",
    infoFrom: "City guide",
    attractionGroup: "SECONDARY",
    name,
    workingHours,
    mustVisit: false,
    fixedStart: false,
    warnings: [],
    timing
  };
}

export const ReadsWorkingHoursOnSavedDates: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: nightMuseumTrip,
    configureTripServer: (server: Server) => {
      const calendar = nightMuseumWorkingHours;
      const exceptionDate = "2027-07-07";
      const afternoonException: WorkingHoursDto = {
        ...calendar,
        exceptions: {
          ...calendar.exceptions,
          [exceptionDate]: { periods: [{ opens: "11:00", closes: "15:00" }] }
        }
      };
      const overnightException: WorkingHoursDto = {
        ...calendar,
        exceptions: {
          ...calendar.exceptions,
          [exceptionDate]: calendar.week.FRIDAY
        }
      };
      const member: GroupedAttraction = {
        attractionId: 71,
        name: "Night gallery",
        category: "ART_MUSEUM",
        infoFrom: "City guide",
        attractionGroup: "SECONDARY",
        mustVisit: false,
        contributionMinutes: 5,
        warnings: [],
        workingHours: overnightException
      };
      const eatery: GroupedAttraction = {
        ...member,
        attractionId: 72,
        name: "Cafe",
        category: "EATERY"
      };
      const unscheduled: UnscheduledAttraction = {
        attractionId: 73,
        name: "Unscheduled gallery",
        place: "Rome",
        category: "ART_MUSEUM",
        infoFrom: "City guide",
        attractionGroup: "SECONDARY",
        mustVisit: false,
        workingHours: calendar
      };
      const saved = itineraryFixture<ItineraryEntry>(
        nightMuseumTrip.fromDate,
        nightMuseumTrip.toDate,
        [unscheduled]
      );
      saved.timeZone = "Europe/Rome";
      const noCalendar = hoursVisit(
        64,
        "No calendar",
        "2027-07-08T12:00",
        "2027-07-08T12:30"
      );
      const visits: ItineraryEntry[] = [
        hoursVisit(
          51,
          "Night Museum",
          "2027-06-26T00:45",
          "2027-06-26T01:15",
          calendar
        ),
        hoursVisit(52, "Quiet museum", "2027-06-26T09:00", "2027-06-26T09:30", {
          ...calendar,
          week: { ...calendar.week, FRIDAY: { state: "UNKNOWN" } }
        }),
        hoursVisit(
          67,
          "Late Saturday",
          "2027-06-26T23:00",
          "2027-06-27T01:00",
          calendar
        ),
        hoursVisit(
          53,
          "Sunday brief stop",
          "2027-06-27T01:00",
          "2027-06-27T01:00",
          calendar
        ),
        hoursVisit(
          54,
          "Closed Monday",
          "2027-06-28T12:00",
          "2027-06-28T12:30",
          calendar
        ),
        {
          entryId: 65,
          kind: "MEAL",
          name: "Lunch",
          fixedStart: false,
          warnings: [],
          timing: {
            zone: "Europe/Rome",
            start: "2027-06-29T12:00+02:00",
            end: "2027-06-29T13:00+02:00"
          },
          groupedAttractions: [eatery]
        },
        hoursVisit(
          55,
          "Tuesday gallery",
          "2027-06-29T14:30",
          "2027-06-29T15:00",
          calendar
        ),
        hoursVisit(
          56,
          "Wednesday gallery",
          "2027-06-30T12:00",
          "2027-06-30T12:30",
          calendar
        ),
        hoursVisit(
          57,
          "Second Saturday",
          "2027-07-03T00:45",
          "2027-07-03T01:15",
          calendar
        ),
        hoursVisit(
          66,
          "Gallery residency",
          "2027-07-04T23:30",
          "2027-07-06T09:30",
          calendar
        ),
        hoursVisit(
          58,
          "Seasonal Monday",
          "2027-07-05T12:00",
          "2027-07-05T12:30",
          calendar
        ),
        hoursVisit(
          59,
          "Exception opening",
          "2027-07-07T11:15",
          "2027-07-07T11:45",
          afternoonException
        ),
        hoursVisit(
          60,
          "Midnight finish",
          "2027-07-07T23:00",
          "2027-07-08T00:00",
          afternoonException
        ),
        {
          ...hoursVisit(
            61,
            "Late visit",
            "2027-07-07T23:30",
            "2027-07-08T00:30",
            afternoonException
          ),
          alternativeId: 1,
          groupedAttractions: [member]
        },
        hoursVisit(
          62,
          "Early gallery",
          "2027-07-08T00:45",
          "2027-07-08T01:15",
          overnightException
        ),
        hoursVisit(
          63,
          "Beyond confirmed dates",
          "2027-07-08T09:00",
          "2027-07-08T09:30",
          afternoonException
        ),
        noCalendar
      ];
      for (const entry of visits) {
        saved.days
          .find(({ date }) => date === entry.timing.start.slice(0, 10))!
          .entries.push(entry);
      }
      saved.alternatives = [
        {
          alternativeId: 1,
          periodStart: "2027-07-07T23:30+02:00",
          periodEnd: "2027-07-08T00:30+02:00"
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      for (const { attractionId, name } of [
        member,
        eatery,
        unscheduled,
        noCalendar
      ]) {
        server.get(
          `http://localhost:8080/attractions/${attractionId}`,
          () => ({
            ...museumCatalogue,
            attractionId,
            attractionName: name
          }),
          { timing: 0 }
        );
      }
    }
  }
};

const belgrade = "Europe/Belgrade";

function clockChangeHoursStory(
  date: string,
  entries: AttractionEntry[]
): Story {
  return {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      trip: {
        ...nightMuseumTrip,
        tripName: "Belgrade",
        fromDate: date,
        toDate: date
      },
      configureTripServer: (server: Server) => {
        const saved = itineraryFixture(date, date);
        saved.timeZone = belgrade;
        saved.days[0].entries = entries;
        server.get(itineraryUrl, () => saved, { timing: 0 });
      }
    }
  };
}

export const WorkingHoursAcrossSkippedHour = clockChangeHoursStory(
  "2027-03-28",
  [
    timedHoursVisit(
      51,
      "Morning gallery",
      {
        zone: belgrade,
        start: "2027-03-28T01:45+01:00",
        end: "2027-03-28T03:15+02:00"
      },
      dailyWorkingHours({ opens: "01:00", closes: "04:00" })
    ),
    timedHoursVisit(
      52,
      "Gallery with a skipped cutoff",
      {
        zone: belgrade,
        start: "2027-03-28T03:20+02:00",
        end: "2027-03-28T04:15+02:00"
      },
      dailyWorkingHours({
        opens: "01:00",
        closes: "04:00",
        lastAdmission: "02:30"
      })
    )
  ]
);

const clockworkPrintRoom: GroupedAttraction = {
  attractionId: 71,
  name: "Clockwork print room",
  category: "ART_MUSEUM",
  infoFrom: "City guide",
  attractionGroup: "SECONDARY",
  mustVisit: false,
  contributionMinutes: 20,
  visitDuration: { minMinutes: 20, maxMinutes: 20 },
  workingHours: dailyWorkingHours({ opens: "02:40", closes: "03:00" }),
  warnings: []
};

export const WorkingHoursAcrossRepeatedHour = clockChangeHoursStory(
  "2027-10-31",
  [
    {
      ...timedHoursVisit(
        51,
        "Clock gallery",
        {
          zone: belgrade,
          start: "2027-10-31T02:30+02:00",
          end: "2027-10-31T02:30+01:00",
          repeatedStart: true,
          repeatedEnd: true
        },
        dailyWorkingHours({ opens: "01:00", closes: "02:30" })
      ),
      groupedAttractions: [
        clockworkPrintRoom,
        {
          ...clockworkPrintRoom,
          attractionId: 72,
          name: "Clocktower archive",
          workingHours: dailyWorkingHours({ opens: "01:00", closes: "01:15" })
        }
      ]
    },
    timedHoursVisit(
      52,
      "Annex with a repeated closing",
      {
        zone: belgrade,
        start: "2027-10-31T02:35+01:00",
        end: "2027-10-31T02:45+01:00",
        repeatedStart: true,
        repeatedEnd: true
      },
      dailyWorkingHours({
        opens: "01:00",
        closes: "02:50",
        lastAdmission: "01:30"
      })
    )
  ]
);

const hoursWarningMoveWrites = fn();
const closedMonday = "2027-06-28";
const openTuesday = "2027-06-29";

export const WorkingHoursWarningsFollowSavedDayMoves: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...nightMuseumTrip, fromDate: closedMonday, toDate: openTuesday },
    configureTripServer: (server: Server) => {
      hoursWarningMoveWrites.mockClear();
      const saved = itineraryFixture(closedMonday, openTuesday);
      saved.timeZone = "Europe/Rome";
      const [monday, tuesday] = saved.days;
      const annexHours: WorkingHoursDto = {
        ...nightMuseumWorkingHours,
        week: {
          ...nightMuseumWorkingHours.week,
          MONDAY: { periods: [{ opens: "09:00", closes: "09:30" }] }
        }
      };
      const placeVisits = (day: ItineraryFixture["days"][number]): void => {
        const main = hoursVisit(
          51,
          "City Museum",
          `${day.date}T09:00`,
          `${day.date}T09:30`,
          nightMuseumWorkingHours
        );
        const alternative: AttractionEntry = {
          ...hoursVisit(
            52,
            "Gallery Annex",
            `${day.date}T09:15`,
            `${day.date}T09:45`,
            annexHours
          ),
          alternativeId: 1,
          warnings: ["UNUSABLE_SOURCE_DURATION"],
          groupedAttractions: [
            {
              attractionId: 53,
              name: "Print Gallery",
              category: "ART_MUSEUM",
              infoFrom: "City guide",
              attractionGroup: "SECONDARY",
              mustVisit: false,
              contributionMinutes: 15,
              workingHours: dailyWorkingHours({ span: "00-24" }),
              warnings: []
            }
          ]
        };
        day.entries = [main, alternative];
        saved.alternatives = [
          {
            alternativeId: 1,
            periodStart: alternative.timing.start,
            periodEnd: alternative.timing.end
          }
        ];
      };
      placeVisits(tuesday);
      server.get(itineraryUrl, () => saved, { timing: 0 });
      for (const [source, destination] of [
        [tuesday, monday],
        [monday, tuesday]
      ]) {
        server.post(
          `${itineraryUrl}/days/${source.date}/move`,
          (_schema, request) => {
            hoursWarningMoveWrites(JSON.parse(request.requestBody));
            source.entries = [];
            delete source.move;
            placeVisits(destination);
            destination.move = {
              fromDate: source.date,
              departedDates: [source.date],
              clockChanges: [],
              stayChanges: []
            };
            return new MirageResponse(204);
          }
        );
      }
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    const monday = "Monday, Jun 28, 2027";
    const tuesday = "Tuesday, Jun 29, 2027";
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pager = within(
      await canvas.findByRole("navigation", {
        name: "Itinerary day navigation"
      })
    );
    await user.click(pager.getByRole("button", { name: /^Days? .* of 2$/ }));
    await user.click(await body.findByRole("menuitem", { name: tuesday }));
    await canvas.findByRole("listitem", { name: "City Museum" });
    await expect(
      canvas.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByText("Missing or invalid visit duration.")
    ).toBeVisible();

    await user.click(
      await canvas.findByRole("button", { name: `Actions for ${tuesday}` })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move plans to" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 28, 2027.*Empty/ })
    );
    const movedDay = within(
      await canvas.findByRole("article", { name: monday })
    );
    const mainPath = within(
      await movedDay.findByRole("list", { name: "Main path" })
    );
    const alternative = within(
      await movedDay.findByRole("list", { name: "Alternative path" })
    );
    const museum = within(
      mainPath.getByRole("listitem", { name: "City Museum" })
    );
    const annexEntry = alternative.getByRole("listitem", {
      name: "Gallery Annex"
    });
    const annex = within(annexEntry);
    const annexReason = "Closes at 09:30. Planned end 09:45.";
    await expect(
      await museum.findByText("Closed on Mon 28 Jun.")
    ).toBeVisible();
    await expect(museum.getByText("Definite conflict:")).toBeVisible();
    await expect(annex.getByText(annexReason)).toBeVisible();
    await expect(
      annex.getByText("Missing or invalid visit duration.")
    ).toBeVisible();

    await user.click(await canvas.findByRole("button", { name: "3 warnings" }));
    const warnings = within(
      await body.findByRole("tabpanel", { name: "Warnings (3)" })
    );
    const [annexWarning] = warnings
      .getAllByRole("listitem")
      .filter(
        (row) =>
          within(row).queryByText("Gallery Annex") &&
          within(row).queryByText(annexReason)
      );
    await user.click(
      within(annexWarning).getByRole("button", {
        name: "Go to entry: Gallery Annex"
      })
    );
    await waitFor(() => expect(annexEntry).toHaveFocus());

    await user.click(
      await canvas.findByRole("button", { name: `Actions for ${monday}` })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move plans to" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 29, 2027.*Empty/ })
    );
    const returnedDay = within(
      await canvas.findByRole("article", { name: tuesday })
    );
    await returnedDay.findByRole("listitem", { name: "City Museum" });
    await expect(
      returnedDay.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      returnedDay.getByText("Missing or invalid visit duration.")
    ).toBeVisible();
    await expect(
      await canvas.findByRole("button", { name: "1 warning" })
    ).toBeVisible();
    await expect(hoursWarningMoveWrites.mock.calls).toEqual([
      [{ targetDate: closedMonday }],
      [{ targetDate: openTuesday }]
    ]);
  }
};

export const GroupedHoursOnAnOvernightAlternative: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...nightMuseumTrip, fromDate: "2027-06-24", toDate: "2027-06-26" },
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2027-06-24",
        "2027-06-26"
      );
      saved.timeZone = "Europe/Rome";
      const gallery: GroupedAttraction = {
        attractionId: 71,
        name: "Print Gallery",
        category: "ART_MUSEUM",
        infoFrom: "City guide",
        attractionGroup: "SECONDARY",
        mustVisit: false,
        contributionMinutes: 20,
        visitDuration: { minMinutes: 10, maxMinutes: 30 },
        workingHours: dailyWorkingHours({ opens: "00:15", closes: "00:30" }),
        warnings: []
      };
      const sharedOpening = dailyWorkingHours({
        opens: "23:40",
        closes: "24:00"
      });
      const museum: AttractionEntry = {
        ...hoursVisit(
          51,
          "Night Museum",
          "2027-06-25T23:30",
          "2027-06-26T00:30",
          nightMuseumWorkingHours
        ),
        alternativeId: 1,
        visitDuration: { minMinutes: 0, maxMinutes: 0 },
        groupedAttractions: [
          gallery,
          {
            ...gallery,
            attractionId: 72,
            name: "Archive",
            workingHours: sharedOpening
          },
          {
            ...gallery,
            attractionId: 73,
            name: "Reading Room",
            workingHours: sharedOpening
          }
        ]
      };
      saved.days[1].entries = [
        {
          entryId: 52,
          kind: "MEAL",
          name: "Dinner",
          fixedStart: false,
          timing: {
            zone: "Europe/Rome",
            start: "2027-06-25T19:00+02:00",
            end: "2027-06-25T20:00+02:00"
          },
          warnings: [],
          groupedAttractions: [
            {
              ...gallery,
              attractionId: 74,
              name: "Cafe",
              category: "EATERY",
              contributionMinutes: 0
            }
          ]
        },
        museum
      ];
      saved.alternatives = [
        {
          alternativeId: 1,
          periodStart: museum.timing.start,
          periodEnd: museum.timing.end
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  }
};

const extractionWednesday = "2027-06-30";

export const GroupedHoursFollowJoinAndExtraction: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      ...nightMuseumTrip,
      fromDate: openTuesday,
      toDate: extractionWednesday
    },
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = itineraryFixture(openTuesday, extractionWednesday);
      const [day, extractionDay] = saved.days;
      saved.timeZone = "Europe/Rome";
      const galleryHours = dailyWorkingHours({
        opens: "11:00",
        closes: "11:50"
      });
      const gallery = hoursVisit(
        52,
        "Print Gallery",
        `${openTuesday}T09:00`,
        `${openTuesday}T09:20`,
        galleryHours
      );
      const museum = hoursVisit(
        51,
        "City Museum",
        `${openTuesday}T10:00`,
        `${openTuesday}T11:40`,
        dailyWorkingHours({ opens: "10:00", closes: "11:45" })
      );
      gallery.visitDuration = { minMinutes: 20, maxMinutes: 20 };
      museum.visitDuration = { minMinutes: 100, maxMinutes: 100 };
      day.entries = [gallery, museum];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${entryUrl}/grouped-attractions`,
        (_schema, request) => {
          compositionWrites(
            request.params.entryId,
            JSON.parse(request.requestBody)
          );
          museum.timing.end = `${openTuesday}T12:00+02:00`;
          museum.groupedAttractions = [
            {
              attractionId: gallery.attractionId,
              name: gallery.name,
              category: gallery.category,
              infoFrom: gallery.infoFrom,
              attractionGroup: gallery.attractionGroup,
              mustVisit: gallery.mustVisit,
              workingHours: galleryHours,
              visitDuration: gallery.visitDuration,
              contributionMinutes: 20,
              warnings: []
            }
          ];
          day.entries = [museum];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.post(
        `${entryUrl}/grouped-attractions/:attractionId/extract`,
        (_schema, request) => {
          compositionWrites(
            request.params.entryId,
            request.params.attractionId,
            JSON.parse(request.requestBody)
          );
          museum.timing.end = `${openTuesday}T11:40+02:00`;
          museum.groupedAttractions = [];
          extractionDay.entries = [
            {
              ...gallery,
              entryId: 53,
              timing: {
                zone: gallery.timing.zone,
                start: `${extractionWednesday}T12:00+02:00`,
                end: `${extractionWednesday}T12:20+02:00`
              }
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const museum = within(
      await canvas.findByRole("listitem", { name: "City Museum" })
    );
    const gallery = within(
      canvas.getByRole("listitem", { name: "Print Gallery" })
    );
    await expect(
      gallery.getByText("Closed on Tue 29 Jun, 09:00-09:20.")
    ).toBeVisible();
    await expect(
      museum.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();

    await user.click(
      museum.getByRole("button", { name: "On the entry for City Museum" })
    );
    await user.click(
      museum.getByRole("button", { name: "Move Print Gallery" })
    );
    await user.click(
      await body.findByRole("button", { name: "Move into group" })
    );

    const group = within(
      await museum.findByRole("list", {
        name: "Grouped attractions on City Museum"
      })
    );
    await expect(
      group.getByRole("button", { name: "Print Gallery" })
    ).toBeVisible();
    await expect(
      group.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      museum.getByText("Closes at 11:45. Planned end 12:00.")
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "1 warning" })
    ).toBeVisible();

    await user.click(
      group.getByRole("button", { name: "Actions for Print Gallery" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Extract to day..." })
    );
    const extract = within(
      await body.findByRole("dialog", { name: "Extract Print Gallery" })
    );
    await user.selectOptions(
      extract.getByRole("combobox", { name: "Day" }),
      extractionWednesday
    );
    await user.type(
      extract.getByRole("textbox", { name: "Start clock" }),
      "12:00"
    );
    await user.click(
      extract.getByRole("button", { name: "Extract attraction" })
    );

    const extracted = within(
      await canvas.findByRole("listitem", { name: "Print Gallery" })
    );
    await expect(
      extracted.getByText("Closed on Wed 30 Jun, 12:00-12:20.")
    ).toBeVisible();
    const pager = within(
      canvas.getByRole("navigation", { name: "Itinerary day navigation" })
    );
    await user.click(pager.getByRole("button", { name: /^Days? .* of 2$/ }));
    await user.click(
      await body.findByRole("menuitem", { name: "Tuesday, Jun 29, 2027" })
    );
    const shortenedHost = within(
      await canvas.findByRole("listitem", { name: "City Museum" })
    );
    await expect(
      shortenedHost.getByRole("textbox", { name: "End clock for City Museum" })
    ).toHaveValue("11:40");
    await expect(
      shortenedHost.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "1 warning" })
    ).toBeVisible();
    await expect(compositionWrites.mock.calls).toEqual([
      ["51", { attractionId: 52, sourceEntryId: 52 }],
      ["51", "52", { date: extractionWednesday, startTime: "12:00" }]
    ]);
  }
};

const museumMoveWrites = fn();
const firstSaturday = "2027-06-26";
const secondSaturday = "2027-07-03";
const museumSunday = "2027-06-27";
const museumTripEnd = "2027-07-06";
const extendedMuseumTripEnd = "2027-07-08";

export const RechecksHoursAfterDayMoves: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...nightMuseumTrip, toDate: museumTripEnd },
    configureTripServer: (server: Server) => {
      museumMoveWrites.mockClear();
      let trip = { ...nightMuseumTrip, toDate: museumTripEnd };
      const saved = itineraryFixture<ItineraryEntry>(
        trip.fromDate,
        trip.toDate
      );
      const dayOn = (date: string) =>
        saved.days.find((day) => day.date === date)!;
      const closed = { state: "CLOSED" } as const;
      const sundayHours: WorkingHoursDto = {
        week: {
          MONDAY: closed,
          TUESDAY: closed,
          WEDNESDAY: closed,
          THURSDAY: closed,
          FRIDAY: closed,
          SATURDAY: closed,
          SUNDAY: { periods: [{ span: "00-24" }] }
        },
        season: null,
        exceptions: {}
      };
      const museum: AttractionEntry = {
        ...hoursVisit(
          51,
          "Night Museum",
          "2027-06-26T00:45",
          "2027-06-26T01:15",
          {
            ...nightMuseumWorkingHours,
            exceptions: {
              ...nightMuseumWorkingHours.exceptions,
              "2027-07-07": nightMuseumWorkingHours.week.FRIDAY
            }
          }
        ),
        alternativeId: 1,
        groupedAttractions: [
          { attractionId: 71, name: "Sunday annex", workingHours: sundayHours },
          {
            attractionId: 72,
            name: "Timed foyer",
            workingHours: dailyWorkingHours({
              span: "00-24",
              lastAdmission: "22:00"
            })
          },
          {
            attractionId: 73,
            name: "Always-open plaza",
            workingHours: dailyWorkingHours({ span: "00-24" })
          },
          { attractionId: 74, name: "Unresearched court" }
        ].map((member): GroupedAttraction => ({
          category: "ART_MUSEUM",
          infoFrom: "City guide",
          attractionGroup: "SECONDARY",
          mustVisit: false,
          contributionMinutes: 5,
          warnings: [],
          ...member
        }))
      };
      const museumAt = (start: string, end: string): AttractionEntry => ({
        ...museum,
        timing: { zone: "Europe/Rome", start, end }
      });
      const movedSaturday = museumAt(
        "2027-07-03T00:45+02:00",
        "2027-07-03T01:15+02:00"
      );
      const movedSunday = museumAt(
        "2027-06-27T00:45+02:00",
        "2027-06-27T01:15+02:00"
      );
      const movedAfterExtension = museumAt(
        "2027-07-08T00:45+02:00",
        "2027-07-08T01:15+02:00"
      );
      const placeMuseum = (
        day: GetItineraryResponse["days"][number],
        entry: AttractionEntry
      ): void => {
        day.entries = [entry];
        saved.alternatives = [
          {
            alternativeId: 1,
            periodStart: entry.timing.start,
            periodEnd: entry.timing.end
          }
        ];
      };
      const movedFrom = (fromDate: string) => ({
        fromDate,
        departedDates: [fromDate],
        clockChanges: [],
        stayChanges: []
      });
      saved.timeZone = "Europe/Rome";
      placeMuseum(dayOn(firstSaturday), museum);
      dayOn(museumSunday).entries = [
        hoursVisit(
          52,
          "Library",
          "2027-06-27T10:00",
          "2027-06-27T11:00",
          sundayHours
        )
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });

      const preview: ErrorResponse = {
        errorCode: "RESOURCE_HAS_DEPENDENCIES",
        errorMessage: "Review the proposed day move before saving it.",
        dayMovePreview: {
          swap: false,
          blocked: false,
          startChoices: [],
          stays: [],
          timings: [
            {
              entryId: 51,
              name: "Night Museum",
              before: museum.timing,
              after: movedSaturday.timing
            }
          ],
          confirmation: "current-museum-move"
        }
      };
      const firstMove = [
        () => new MirageResponse(409, {}, preview),
        () => {
          dayOn(firstSaturday).entries = [];
          const destination = dayOn(secondSaturday);
          placeMuseum(destination, movedSaturday);
          destination.move = movedFrom(firstSaturday);
          return new MirageResponse(204);
        }
      ];
      server.post(
        `${itineraryUrl}/days/${firstSaturday}/move`,
        (_schema, request) => {
          const move: MoveItineraryDayRequest = JSON.parse(request.requestBody);
          museumMoveWrites(move);
          return firstMove.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
      server.post(
        `${itineraryUrl}/days/${secondSaturday}/move`,
        (_schema, request) => {
          museumMoveWrites(JSON.parse(request.requestBody));
          const sunday = dayOn(museumSunday);
          placeMuseum(sunday, movedSunday);
          sunday.move = movedFrom(secondSaturday);
          const saturday = dayOn(secondSaturday);
          saturday.entries = [
            hoursVisit(
              52,
              "Library",
              "2027-07-03T10:00",
              "2027-07-03T11:00",
              sundayHours
            )
          ];
          saturday.move = movedFrom(museumSunday);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.post(
        `${itineraryUrl}/days/${museumSunday}/move`,
        (_schema, request) => {
          museumMoveWrites(JSON.parse(request.requestBody));
          dayOn(museumSunday).entries = [];
          delete dayOn(museumSunday).move;
          const destination = dayOn(extendedMuseumTripEnd);
          placeMuseum(destination, movedAfterExtension);
          destination.move = movedFrom(museumSunday);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );

      const tripUrl = "http://localhost:8080/trips/1";
      server.get(tripUrl, () => trip, { timing: 0 });
      server.get(
        `${tripUrl}/range/impact`,
        (): TripRangeImpactResponse => ({
          currentFromDate: trip.fromDate,
          currentToDate: trip.toDate,
          intent: "KEEP_DATES",
          intentRequired: false,
          blockers: [],
          movedDays: []
        }),
        { timing: 0 }
      );
      server.put(
        `${tripUrl}/range`,
        (_schema, request) => {
          const { fromDate, toDate }: UpdateTripRangeRequest = JSON.parse(
            request.requestBody
          );
          const extended = itineraryFixture<ItineraryEntry>(fromDate, toDate);
          saved.days.push(...extended.days.slice(saved.days.length));
          trip = { ...trip, fromDate, toDate };
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const from = async (date: string): Promise<void> => {
      await user.click(
        await canvas.findByRole("button", { name: `Actions for ${date}` })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Move plans to" })
      );
    };
    const moved = async (date: string) =>
      within(
        await within(
          await canvas.findByRole("article", { name: date })
        ).findByRole("region", { name: "Moved day" })
      );
    const first = "Saturday, Jun 26, 2027";
    const second = "Saturday, Jul 3, 2027";
    const sunday = "Sunday, Jun 27, 2027";

    await from(first);
    await user.click(
      await body.findByRole("menuitem", { name: /Jul 3, 2027.*Empty/ })
    );
    const review = await body.findByRole("dialog", { name: "Move day plans" });
    const proposal = within(review);
    await waitFor(() => expect(review).toBeVisible());
    await expect(
      proposal.getByText("Night Museum", { exact: true })
    ).toBeVisible();
    await expect(proposal.getByText("Before:")).toHaveTextContent(/00:45/);
    await expect(proposal.getByText("After:")).toHaveTextContent(/00:45/);
    await expect(
      proposal.queryByText(/Recheck|Last admission|Closed/i)
    ).not.toBeInTheDocument();
    await user.click(proposal.getByRole("button", { name: "Move plans" }));
    await waitForModalToClose(canvasElement, review);
    const movedSaturday = await moved(second);
    await expect(
      movedSaturday.getByText("Moved from Sat 26 Jun")
    ).toBeVisible();
    await expect(
      movedSaturday.getByText("Recheck for Sat 3 Jul")
    ).toBeVisible();
    await expect(movedSaturday.getByText("Night Museum: Closed")).toBeVisible();
    await expect(movedSaturday.getByText("Sunday annex: Closed")).toBeVisible();
    await expect(
      movedSaturday.getByText("Timed foyer: 00-24 (last admission 22:00)")
    ).toBeVisible();
    await expect(
      movedSaturday.queryByText(
        /Always-open plaza|Unresearched court|Fri 20:00/
      )
    ).not.toBeInTheDocument();

    await from(second);
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 27, 2027.*Swap/ })
    );
    const movedSunday = await moved(sunday);
    await expect(movedSunday.getByText("Recheck for Sun 27 Jun")).toBeVisible();
    await expect(movedSunday.getByText("Night Museum: 00-24")).toBeVisible();
    await expect(movedSunday.getByText("Sunday annex: 00-24")).toBeVisible();
    const pager = within(
      canvas.getByRole("navigation", { name: "Itinerary day navigation" })
    );
    await user.click(
      pager.getByRole("button", { name: /^Days? [\d\u2013]+ of 11$/ })
    );
    await user.click(await body.findByRole("menuitem", { name: second }));
    const swappedSaturday = await moved(second);
    await expect(
      swappedSaturday.getByText("Recheck for Sat 3 Jul")
    ).toBeVisible();
    await expect(swappedSaturday.getByText("Library: Closed")).toBeVisible();
    await expect(
      swappedSaturday.queryByText(/Night Museum/)
    ).not.toBeInTheDocument();

    await from(second);
    await user.click(
      await body.findByRole("menuitem", { name: "Change trip dates..." })
    );
    const dialog = await body.findByRole("dialog", { name: "Edit Italy" });
    const dates = within(dialog);
    fireEvent.change(dates.getByLabelText("End date"), {
      target: { value: extendedMuseumTripEnd }
    });
    await user.click(dates.getByRole("button", { name: "Review dates" }));
    await user.click(
      await dates.findByRole("button", { name: "Confirm dates" })
    );
    await waitForModalToClose(canvasElement, dialog);
    await user.click(
      await pager.findByRole("button", { name: /^Days? [\d\u2013]+ of 13$/ })
    );
    await user.click(await body.findByRole("menuitem", { name: sunday }));
    await from(sunday);
    await user.click(
      await body.findByRole("menuitem", { name: /Jul 8, 2027.*Empty/ })
    );
    const extended = await moved("Thursday, Jul 8, 2027");
    await expect(extended.getByText("Recheck for Thu 8 Jul")).toBeVisible();
    await expect(
      extended.getByText(
        "Night Museum: Wed 20:00 - Thu 02:00 (last admission Thu 01:00); other openings on 8 Jul unconfirmed"
      )
    ).toBeVisible();
    await expect(museumMoveWrites.mock.calls).toEqual([
      [{ targetDate: secondSaturday }],
      [
        {
          targetDate: secondSaturday,
          startOffsets: {},
          confirmation: "current-museum-move"
        }
      ],
      [{ targetDate: museumSunday }],
      [{ targetDate: extendedMuseumTripEnd }]
    ]);
  }
};

export const ConfirmsWorkingHoursChoicesOnTheEditBoard: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      boardHours.mockClear();
      visitDurationPuts.mockClear();
      const saved = itineraryFixture(
        "2099-06-10",
        "2099-06-24",
        [
          { attractionId: 5, name: "Colosseum" },
          { attractionId: 6, name: "Trevi Fountain" }
        ].map((attraction) => ({
          ...attraction,
          place: "Rome",
          attractionGroup: "PRIMARY",
          category: "HISTORIC_SITE",
          infoFrom: "City guide",
          mustVisit: false
        }))
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/5", () => ({
        ...museumCatalogue,
        attractionName: "Colosseum",
        attractionCategory: "HISTORIC_SITE",
        permanentlyClosedAt: undefined
      }));
      server.get(
        "http://localhost:8080/trips/1/attractions",
        () =>
          saved.unscheduledAttractions.map(
            ({ attractionId, name, workingHours, visitDuration }) =>
              ({
                ...SAVED_ATTRACTIONS[0],
                attractionId,
                attractionName: name,
                cityName: "Rome",
                regionName: "Lazio",
                countryName: "Italy",
                workingHours,
                visitDuration: visitDuration
              }) satisfies TripAttractionFromServer
          ),
        { timing: 0 }
      );
      server.put(
        "http://localhost:8080/trips/1/attractions/:attractionId/working-hours",
        (_schema, request) => {
          const change: UpdateTripAttractionWorkingHoursRequest = JSON.parse(
            request.requestBody
          );
          const attraction = saved.unscheduledAttractions.find(
            ({ attractionId }) =>
              String(attractionId) === request.params.attractionId
          )!;
          attraction.workingHours = change.workingHours ?? undefined;
          boardHours(request.params.attractionId, change);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.put(
        "http://localhost:8080/trips/1/attractions/:attractionId/visit-time",
        (_schema, request) => {
          const change: UpdateTripAttractionVisitTimeRequest = JSON.parse(
            request.requestBody
          );
          const attraction = saved.unscheduledAttractions.find(
            ({ attractionId }) =>
              String(attractionId) === request.params.attractionId
          )!;
          attraction.visitDuration = change.visitDuration ?? undefined;
          visitDurationPuts(request.params.attractionId, change);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const colosseum = within(
      (await canvas.findByRole("link", { name: "Colosseum" })).closest("li")!
    );
    const trevi = within(
      canvas.getByRole("link", { name: "Trevi Fountain" }).closest("li")!
    );
    const suggestedHours = "Suggested working hours";
    await user.click(colosseum.getByTitle("Add working hours"));
    const hours = colosseum.getByRole("textbox", { name: "Working hours" });
    await user.type(hours, "09");
    const choices = within(
      colosseum.getByRole("group", { name: suggestedHours })
    );
    await expect(choices.getAllByRole("button")).toHaveLength(3);
    await expect(
      colosseum.getByRole("button", { name: "Save" })
    ).toBeDisabled();
    await user.keyboard("{Enter}");
    await user.type(hours, "-2");
    await expect(choices.getAllByRole("button")).toHaveLength(3);
    await expect(
      colosseum.getByRole("button", { name: "Save" })
    ).toBeDisabled();
    await user.keyboard("{Enter}");
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(choices.getByRole("button", { name: "09:00\u201322:00" }));
    await expect(await colosseum.findByText("09:00\u201322:00")).toBeVisible();
    await expect(hours).not.toBeInTheDocument();
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith("5", {
      workingHours: dailyWorkingHours({ opens: "09:00", closes: "22:00" })
    });

    await user.click(trevi.getByTitle("Add working hours"));
    await user.type(
      trevi.getByRole("textbox", { name: "Working hours" }),
      "09"
    );
    await expect(
      within(trevi.getByRole("group", { name: suggestedHours })).getAllByRole(
        "button"
      )[0]
    ).toHaveTextContent("09:00\u201322:00");
    await user.click(trevi.getByRole("button", { name: "Cancel" }));

    await user.click(trevi.getByTitle("Add working hours"));
    await user.type(
      trevi.getByRole("textbox", { name: "Working hours" }),
      "09-23"
    );
    await expect(
      trevi.queryByRole("group", { name: suggestedHours })
    ).not.toBeInTheDocument();
    await user.click(
      trevi.getByRole("button", { name: "Save 09:00\u201323:00" })
    );
    await waitFor(() =>
      expect(trevi.getByTitle("Edit working hours")).toBeEnabled()
    );
    await expect(boardHours).toHaveBeenCalledTimes(2);
    await expect(boardHours).toHaveBeenLastCalledWith("6", {
      workingHours: dailyWorkingHours({ opens: "09:00", closes: "23:00" })
    });

    await user.click(trevi.getByTitle("Edit working hours"));
    const splitHours = trevi.getByRole("textbox", { name: "Working hours" });
    await expect(splitHours).toHaveFocus();
    await user.paste("09-12 \u00b7 13-17");
    await expect(splitHours).toHaveValue("09-12 \u00b7 13-17");
    await user.click(trevi.getByRole("button", { name: "Details" }));
    await expect(trevi.getByTitle("Edit Every day hours")).toHaveTextContent(
      "09:00\u201312:00 \u00b7 13:00\u201317:00"
    );
    await expect(boardHours).toHaveBeenCalledTimes(2);
    await expect(visitDurationPuts).not.toHaveBeenCalled();
    await user.click(splitHours);
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(trevi.getByTitle("Edit working hours")).toBeEnabled()
    );
    await expect(boardHours).toHaveBeenCalledTimes(3);
    await expect(boardHours).toHaveBeenLastCalledWith("6", {
      workingHours: dailyWorkingHours(
        { opens: "09:00", closes: "12:00" },
        { opens: "13:00", closes: "17:00" }
      )
    });
    await expect(visitDurationPuts).not.toHaveBeenCalled();

    await user.click(trevi.getByTitle("Edit working hours"));
    await user.keyboard("09-20{Escape}");
    await waitFor(() =>
      expect(trevi.getByTitle("Edit working hours")).toHaveFocus()
    );
    await expect(
      trevi.getByText("09:00\u201312:00 \u00b7 13:00\u201317:00")
    ).toBeVisible();
    await expect(boardHours).toHaveBeenCalledTimes(3);

    await user.click(trevi.getByTitle("Edit working hours"));
    const input = trevi.getByRole("textbox", { name: "Working hours" });
    await user.clear(input);
    await user.type(input, "09-23");
    await user.clear(input);
    await user.type(input, "09");
    await user.keyboard("{Enter}");
    await user.clear(input);
    await user.type(input, "09-87");
    await user.keyboard("{Enter}");
    await user.tab();
    await user.click(trevi.getByRole("button", { name: "Cancel" }));
    await expect(boardHours).toHaveBeenCalledTimes(3);

    await user.click(trevi.getByTitle("Edit working hours"));
    await user.click(
      trevi.getByRole("button", { name: "Clear input and show examples" })
    );
    await expect(trevi.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(boardHours).toHaveBeenCalledTimes(3);
    const starter = trevi.getByRole("button", {
      name: /^8\s*am\u20136:30\s*pm$/
    });
    starter.focus();
    await user.keyboard("{Enter}");
    await expect(await trevi.findByText("08:00\u201318:30")).toBeVisible();
    await expect(boardHours).toHaveBeenLastCalledWith("6", {
      workingHours: dailyWorkingHours({ opens: "08:00", closes: "18:30" })
    });

    await user.click(trevi.getByTitle("Edit working hours"));
    await user.click(
      trevi.getByRole("button", { name: "Clear input and show examples" })
    );
    await user.click(
      trevi.getByRole("button", { name: "Remove working hours" })
    );
    await waitFor(() =>
      expect(trevi.getByTitle("Add working hours")).toBeEnabled()
    );
    await expect(boardHours).toHaveBeenCalledTimes(5);
    await expect(boardHours).toHaveBeenLastCalledWith("6", {
      workingHours: null
    });
    await user.click(colosseum.getByRole("button", { name: "+ visit" }));
    const visitChoices = within(
      colosseum.getByRole("group", { name: "Suggested durations" })
    );
    await expect(visitChoices.getAllByRole("button")).toHaveLength(7);
    await user.pointer([
      {
        target: visitChoices.getByRole("button", { name: "15 min" }),
        keys: "[TouchA>]"
      },
      { keys: "[/TouchA]" }
    ]);
    await expect(
      await colosseum.findByText("15m", { exact: true })
    ).toBeVisible();
    await expect(visitDurationPuts).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).toHaveBeenCalledWith("5", {
      visitDuration: { minMinutes: 15, maxMinutes: 15 }
    });

    await user.click(colosseum.getByTitle("Edit working hours"));
    const mixedHours = colosseum.getByRole("textbox", {
      name: "Working hours"
    });
    for (const original of ["45 min \u00b7 09-17", "09-17 \u00b7 45 min"]) {
      await user.clear(mixedHours);
      await user.paste(original);
      await expect(
        colosseum.queryByRole("button", { name: /^Save both/ })
      ).not.toBeInTheDocument();
      await expect(
        colosseum.getByRole("button", { name: "Save" })
      ).toBeDisabled();
      await user.keyboard("{Enter}");
      await user.click(
        colosseum.getByRole("button", { name: "Keep only working hours" })
      );
      await expect(mixedHours).toHaveValue("09:00\u201317:00");
      await expect(boardHours).toHaveBeenCalledTimes(5);
      await expect(visitDurationPuts).toHaveBeenCalledTimes(1);
    }
    await user.click(
      colosseum.getByRole("button", { name: "Save 09:00\u201317:00" })
    );
    await waitFor(() =>
      expect(colosseum.getByTitle("Edit working hours")).toBeEnabled()
    );
    await expect(boardHours).toHaveBeenCalledTimes(6);
    await expect(boardHours).toHaveBeenLastCalledWith("5", {
      workingHours: dailyWorkingHours({ opens: "09:00", closes: "17:00" })
    });
    await expect(visitDurationPuts).toHaveBeenCalledTimes(1);

    await user.click(trevi.getByTitle("Add working hours"));
    await user.type(
      trevi.getByRole("textbox", { name: "Working hours" }),
      "open"
    );
    const soleChoice = within(
      trevi.getByRole("group", { name: suggestedHours })
    );
    await expect(soleChoice.getAllByRole("button")).toHaveLength(1);
    await user.keyboard("{Enter}");
    await expect(boardHours).toHaveBeenCalledTimes(6);
    await user.pointer([
      {
        target: soleChoice.getByRole("button", { name: "Open 24 hours" }),
        keys: "[TouchA>]"
      },
      { keys: "[/TouchA]" }
    ]);
    await expect(
      await trevi.findByText("Open 24 hours", { exact: true })
    ).toBeVisible();
    await expect(boardHours).toHaveBeenCalledTimes(7);
    await expect(boardHours).toHaveBeenLastCalledWith("6", {
      workingHours: dailyWorkingHours({ span: "00-24" })
    });

    await reopenTrip(canvas, user);
    await expect(await canvas.findByText("09:00\u201317:00")).toBeVisible();
    await expect(await canvas.findByText("15m", { exact: true })).toBeVisible();
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("article", { name: "Colosseum" })
    );
    await expect(
      await unscheduled.findByText("Visit duration: 15m")
    ).toBeVisible();
    await user.click(
      unscheduled.getByRole("button", { name: "Details for Colosseum" })
    );
    const facts = within(
      await overlay(canvasElement).findByRole("dialog", { name: "Colosseum" })
    );
    await waitFor(() =>
      expect(facts.getByText("09:00\u201317:00", { exact: true })).toBeVisible()
    );
  }
};

const regularNightMuseumWeek = dailyWorkingHours({
  opens: "20:00",
  closes: "02:00",
  lastAdmission: "01:00"
});
const nightMuseumHours: WorkingHoursDto = {
  ...regularNightMuseumWeek,
  season: {
    coveredFrom: "2099-06-10",
    coveredThrough: "2099-06-24",
    effectiveFrom: "2099-06-20",
    weekdays: { MONDAY: { periods: [{ opens: "10:00", closes: "18:00" }] } }
  },
  exceptions: {
    "2099-06-21": { state: "CLOSED" },
    "2099-06-25": { state: "UNKNOWN" }
  }
};
const weeklyHoursTraffic = fn();

function serveNightMuseum(
  server: Server,
  fromDate: string,
  toDate: string,
  workingHours: WorkingHoursDto | undefined,
  hoursResponses: (MirageResponse | undefined)[] = []
): ItineraryFixture {
  boardHours.mockClear();
  weeklyHoursTraffic.mockClear();
  visitDurationPuts.mockClear();
  const saved = itineraryFixture(fromDate, toDate, [
    {
      attractionId: 5,
      name: "Night Museum",
      place: "Rome",
      attractionGroup: "PRIMARY",
      category: "ART_MUSEUM",
      mustVisit: false,
      infoFrom: "City guide",
      visitDuration: { minMinutes: 45, maxMinutes: 60 },
      workingHours
    }
  ]);
  const [museum] = saved.unscheduledAttractions;
  const boardUrl = "http://localhost:8080/trips/1/attractions";
  server.get(
    itineraryUrl,
    () => {
      weeklyHoursTraffic("GET itinerary");
      return saved;
    },
    { timing: 0 }
  );
  server.get(
    boardUrl,
    () => {
      weeklyHoursTraffic("GET board");
      return [
        {
          ...SAVED_ATTRACTIONS[0],
          attractionId: museum.attractionId,
          attractionName: museum.name,
          attractionCategory: museum.category,
          workingHours: museum.workingHours,
          visitDuration: museum.visitDuration
        } satisfies TripAttractionFromServer
      ];
    },
    { timing: 0 }
  );
  server.get("http://localhost:8080/attractions/5", () => ({
    ...museumCatalogue,
    attractionName: museum.name,
    permanentlyClosedAt: undefined
  }));
  const save = (
    change: UpdateTripAttractionWorkingHoursRequest
  ): MirageResponse => {
    museum.workingHours = change.workingHours ?? undefined;
    return new MirageResponse(204);
  };
  server.put(
    `${boardUrl}/5/working-hours`,
    (_schema, request) => {
      const change: UpdateTripAttractionWorkingHoursRequest = JSON.parse(
        request.requestBody
      );
      boardHours(change);
      weeklyHoursTraffic("PUT hours");
      return hoursResponses.shift() ?? save(change);
    },
    { timing: 0 }
  );
  server.put(
    `${boardUrl}/5/visit-time`,
    () => {
      visitDurationPuts();
      return new MirageResponse(204);
    },
    { timing: 0 }
  );
  return saved;
}

export const InspectsUnconfirmedWorkingHoursUsingTheWholeCalendar: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      const saved = serveNightMuseum(
        server,
        "2099-06-10",
        "2099-06-24",
        regularNightMuseumWeek
      );
      const morning = { opens: "09:00", closes: "12:00" };
      server.put(
        "http://localhost:8080/trips/1/attractions/5/working-hours",
        (_schema, request) => {
          boardHours(JSON.parse(request.requestBody));
          saved.unscheduledAttractions[0].workingHours = dailyWorkingHours(
            { opens: "20:00", closes: "00:00", lastAdmission: "23:00" },
            morning,
            morning
          );
          return new MirageResponse(503);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("20-24 @23:00, 9-12");
    await user.keyboard("{Enter}");
    const feedback = within(
      await card.findByRole("status", {
        name: "Marked change for Night Museum"
      })
    );
    await feedback.findByText("Unconfirmed");
    await user.click(
      feedback.getByRole("button", { name: "Reload saved planning" })
    );
    await expect(await feedback.findByText("Saved")).toBeVisible();
    await expect(boardHours).toHaveBeenCalledTimes(1);

    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("9-12, 20-24 @22:00");
    await user.keyboard("{Enter}");
    await feedback.findByText("Unconfirmed");
    await user.click(
      feedback.getByRole("button", { name: "Reload saved planning" })
    );
    await expect(
      await feedback.findByText(
        "Saved planning is loaded. This change is not reflected in the saved board."
      )
    ).toBeVisible();
    await user.click(card.getByTitle("Edit working hours"));
    await expect(
      card.getByRole("textbox", { name: "Working hours" })
    ).toHaveValue("09:00\u201312:00 \u00b7 20:00\u201324:00 @22:00");
    await expect(boardHours).toHaveBeenCalledTimes(2);
  }
};

async function expectNightMuseumWeekOnCard(
  canvasElement: HTMLElement,
  card: ReturnType<typeof within>,
  user: User,
  week: string
): Promise<void> {
  await user.click(
    await card.findByRole("button", {
      name: /; Working hours for Night Museum$/
    })
  );
  const rules = await overlay(canvasElement).findByRole("dialog", {
    name: "Working hours for Night Museum"
  });
  await waitFor(() =>
    expect(within(rules).getByText(week, { exact: true })).toBeVisible()
  );
  await user.keyboard("{Escape}");
  await waitForModalToClose(canvasElement, rules);
}

export const SavesAPastedWeekWithoutDroppingRetainedRules: Story = {
  parameters: {
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2099-06-10", "2099-06-24", nightMuseumHours)
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(card.getByTitle("Edit working hours"));
    const input = card.getByRole("textbox", { name: "Working hours" });
    await expect(input).toHaveValue("20:00\u201302:00 @01:00");
    await user.paste("Tue-Sun 09-12 \u00b7 13-17");
    const preview =
      "Mon Closed; Tue-Sun 09:00\u201312:00 \u00b7 13:00\u201317:00";
    await expect(
      card.getByRole("button", { name: `Save ${preview}` })
    ).toBeEnabled();
    await expect(
      card.getByText(
        "Saving the week keeps the seasonal change from 20 Jun 2099 and the date exceptions for 21 Jun 2099, 25 Jun 2099."
      )
    ).toBeVisible();
    await user.click(card.getByRole("button", { name: "Details" }));
    const details = within(
      card.getByRole("group", { name: "Working hours details" })
    );
    await expect(details.getByTitle("Edit Mon hours")).toHaveTextContent(
      "Closed"
    );
    await expect(details.getByTitle("Edit Tue-Sun hours")).toHaveTextContent(
      "09:00\u201312:00 \u00b7 13:00\u201317:00"
    );
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    await expectNightMuseumWeekOnCard(canvasElement, card, user, preview);
    const split = dailyWorkingHours(
      { opens: "09:00", closes: "12:00" },
      { opens: "13:00", closes: "17:00" }
    );
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: {
        ...nightMuseumHours,
        week: { ...split.week, MONDAY: { state: "CLOSED" } }
      }
    });

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await expectNightMuseumWeekOnCard(canvasElement, reopened, user, preview);
    await expect(reopened.getByText("45m-1h")).toBeVisible();
    await user.click(reopened.getByTitle("Edit working hours"));
    await expect(
      reopened.getByRole("textbox", { name: "Working hours" })
    ).toHaveValue(preview);
    await user.keyboard("{Escape}");
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("article", { name: "Night Museum" })
    );
    await user.click(
      unscheduled.getByRole("button", { name: "Details for Night Museum" })
    );
    const facts = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Night Museum"
      })
    );
    await waitFor(() => expect(facts.getByText(preview)).toBeVisible());
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).not.toHaveBeenCalled();
    const traffic = weeklyHoursTraffic.mock.calls.map(([request]) => request);
    const afterSave = traffic.slice(traffic.indexOf("PUT hours") + 1);
    await expect(afterSave).toEqual(
      expect.arrayContaining(["GET board", "GET itinerary"])
    );
  }
};

export const CorrectsOnlySaturdayBeforeSavingTheWeek: Story = {
  parameters: SavesAPastedWeekWithoutDroppingRetainedRules.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Night Museum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("Monday to Saturday from 9:00 AM to 11:00 PM");
    const detailsButton = card.getByRole("button", { name: "Details" });
    await user.click(detailsButton);
    const details = within(
      card.getByRole("group", { name: "Working hours details" })
    );
    await expect(details.queryByRole("textbox")).not.toBeInTheDocument();
    await expect(
      details.getByRole("button", { name: /^Closed$/ })
    ).toBeVisible();
    await user.click(details.getByRole("button", { name: "Saturday" }));
    const inlineSaturday = within(
      details.getByRole("group", { name: "Edit Saturday" })
    );
    const hours = inlineSaturday.getByRole("textbox", {
      name: "Hours for Saturday"
    });
    await expect(hours).toHaveValue("09:00\u201323:00");
    await user.clear(hours);
    await user.type(hours, "09-12");
    await chooseWorkingDayOption(
      inlineSaturday,
      canvasElement,
      user,
      "Opening details"
    );

    const saturday = within(
      details.getByRole("group", { name: "Edit Saturday" })
    );
    await user.click(
      saturday.getByRole("button", { name: "Options for Saturday" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: "Add opening"
      })
    );
    const afternoon = within(
      saturday.getByRole("group", { name: "Opening 2" })
    );
    await user.type(afternoon.getByRole("textbox", { name: "Opens" }), "14:00");
    const afternoonClose = afternoon.getByRole("textbox", { name: "Closes" });
    await user.type(afternoonClose, "18:00");
    await expect(details.queryByText("Last admission")).not.toBeInTheDocument();
    await chooseWorkingDayOption(
      saturday,
      canvasElement,
      user,
      "Last admission"
    );
    const morning = within(saturday.getByRole("group", { name: "Opening 1" }));
    await expect(
      morning.getByRole("textbox", { name: "Last admission" })
    ).toHaveValue("");
    const cutoff = afternoon.getByRole("textbox", { name: "Last admission" });
    await user.type(cutoff, "17:00");

    await user.clear(afternoonClose);
    await user.type(afternoonClose, "16:00");
    await expect(cutoff).toHaveValue("17:00");
    await expect(cutoff).toBeInvalid();
    await expect(
      card.getByText(/Saturday: Opening 2: Last admission must be/)
    ).toBeVisible();
    await expect(card.getByRole("button", { name: /^Save$/ })).toBeDisabled();
    await user.click(detailsButton);
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(detailsButton);
    await expect(cutoff).toHaveValue("17:00");
    await user.click(
      afternoon.getByRole("button", { name: "Remove last admission" })
    );
    await expect(cutoff).toHaveValue("");
    await expect(
      card.getByRole("button", {
        name: "Save Mon-Fri 09:00\u201323:00; Sat 09:00\u201312:00 \u00b7 14:00\u201316:00; Sun Closed"
      })
    ).toBeEnabled();
    await user.clear(afternoonClose);
    await user.type(afternoonClose, "18:00");
    await user.type(cutoff, "17:00");
    await user.click(detailsButton);

    const preview =
      "Mon-Fri 09:00\u201323:00; Sat 09:00\u201312:00 \u00b7 14:00\u201318:00 @17:00; Sun Closed";
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    await expectNightMuseumWeekOnCard(canvasElement, card, user, preview);
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: {
        ...nightMuseumHours,
        week: {
          ...dailyWorkingHours({ opens: "09:00", closes: "23:00" }).week,
          SATURDAY: {
            periods: [
              { opens: "09:00", closes: "12:00" },
              { opens: "14:00", closes: "18:00", lastAdmission: "17:00" }
            ]
          },
          SUNDAY: { state: "CLOSED" }
        }
      }
    });
    await expect(visitDurationPuts).not.toHaveBeenCalled();

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await expectNightMuseumWeekOnCard(canvasElement, reopened, user, preview);
  }
};

export const SetsDailyHoursFromAnEmptyWeek: Story = {
  parameters: ConfirmsWorkingHoursChoicesOnTheEditBoard.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Colosseum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Add working hours"));
    const details = card.getByRole("button", { name: "Details" });
    await user.click(details);
    await user.click(card.getByRole("button", { name: "Unknown" }));
    await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
    const everyDay = within(
      card.getByRole("group", { name: "Edit Every day" })
    );
    await user.click(everyDay.getByRole("button", { name: "+ Hours" }));
    await user.type(everyDay.getByRole("textbox", { name: "Opens" }), "09");
    await user.type(everyDay.getByRole("textbox", { name: "Closes" }), "17");
    await user.click(details);
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(
      card.getByRole("button", { name: "Save 09:00\u201317:00" })
    );
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith("5", {
      workingHours: dailyWorkingHours({ opens: "09:00", closes: "17:00" })
    });
  }
};

export const CopiesSaturdayHoursToAClosedSunday: Story = {
  parameters: SavesAPastedWeekWithoutDroppingRetainedRules.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Night Museum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("Mon-Fri 09-17, Sat 10-12, 14-18 @17");
    await user.click(card.getByRole("button", { name: "Details" }));
    await user.click(card.getByRole("button", { name: "More options" }));
    await user.click(card.getByRole("button", { name: "Show all fields" }));
    const sunday = within(card.getByRole("group", { name: "Edit Sunday" }));
    await expect(sunday.getByText("Closed")).toBeVisible();
    await user.click(sunday.getByRole("button", { name: "Same as Sat" }));
    const afternoon = within(sunday.getByRole("group", { name: "Opening 2" }));
    const closes = afternoon.getByRole("textbox", { name: "Closes" });
    await user.clear(closes);
    await user.type(closes, "19:00");
    const preview =
      "Mon-Fri 09:00\u201317:00; Sat 10:00\u201312:00 \u00b7 14:00\u201318:00 @17:00; Sun 10:00\u201312:00 \u00b7 14:00\u201319:00 @17:00";
    await expect(
      card.getByRole("textbox", { name: "Working hours" })
    ).toHaveValue(preview);
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    await expectNightMuseumWeekOnCard(canvasElement, card, user, preview);
    await expect(boardHours).toHaveBeenCalledTimes(1);
  }
};

export const EditsMatchingDaysAndUndoesToThePastedWeek: Story = {
  parameters: SavesAPastedWeekWithoutDroppingRetainedRules.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Night Museum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("Closed Monday");
    await user.click(card.getByRole("button", { name: "Details" }));
    const details = within(
      card.getByRole("group", { name: "Working hours details" })
    );
    await user.click(details.getByRole("button", { name: /^Unknown$/ }));
    await user.click(
      details.getByRole("button", { name: "Options for Tue-Sun" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: "Open 24 hours"
      })
    );
    const matchingDays = within(
      details.getByRole("group", { name: "Edit Tue-Sun" })
    );
    await chooseWorkingDayOption(
      matchingDays,
      canvasElement,
      user,
      "Last admission"
    );
    await user.type(
      matchingDays.getByRole("textbox", { name: "Last admission" }),
      "00:00"
    );
    await expect(
      card.getByRole("button", {
        name: "Save Mon Closed; Tue-Sun Open 24 hours @00:00"
      })
    ).toBeEnabled();
    const closes = matchingDays.getByRole("textbox", { name: "Closes" });
    await user.clear(closes);
    await expect(closes).toBeInvalid();
    await expect(
      details.getAllByRole("button", { name: "Check hours" })
    ).toHaveLength(1);
    await user.type(closes, "24:00");

    const moreOptions = card.getByRole("button", { name: "More options" });
    await expect(
      card.queryByRole("button", { name: "Show all fields" })
    ).not.toBeInTheDocument();
    await user.click(moreOptions);
    await user.click(card.getByRole("button", { name: "Show all fields" }));
    await expect(
      details.getAllByRole("group", { name: /^Edit / })
    ).toHaveLength(7);
    const friday = within(details.getByRole("group", { name: "Edit Friday" }));
    const tuesday = within(
      details.getByRole("group", { name: "Edit Tuesday" })
    );
    await expect(friday.getByRole("textbox", { name: "Opens" })).toHaveValue(
      "00:00"
    );
    await expect(
      tuesday.getByRole("textbox", { name: "Last admission" })
    ).toHaveValue("00:00");
    await user.click(
      friday.getByRole("button", { name: "Options for Friday" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", { name: /^Closed$/ })
    );
    await expect(
      card.getByRole("button", {
        name: "Save Mon, Fri Closed; Tue-Thu, Sat-Sun Open 24 hours @00:00"
      })
    ).toBeEnabled();
    await user.click(moreOptions);
    await user.click(card.getByRole("button", { name: "Group matching days" }));
    await user.click(details.getByRole("button", { name: /^Closed$/ }));
    await expect(
      details.getByRole("group", { name: "Edit Mon, Fri" })
    ).toBeVisible();
    await user.click(card.getByRole("button", { name: "Undo day edits" }));
    await expect(
      card.getByRole("button", { name: "Save Mon Closed; Tue-Sun Unknown" })
    ).toBeEnabled();
    await expect(
      details.queryByRole("group", { name: /^Edit / })
    ).not.toBeInTheDocument();

    await user.click(details.getByRole("button", { name: "Friday" }));
    await user.click(
      details.getByRole("button", { name: "Options for Friday" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", { name: /^Closed$/ })
    );
    await user.click(card.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(card.getByTitle("Edit working hours")).toHaveFocus()
    );
    await expectNightMuseumWeekOnCard(
      canvasElement,
      card,
      user,
      "20:00\u201302:00 @01:00"
    );
    await expect(boardHours).not.toHaveBeenCalled();
  }
};

const dailyMuseumHours = dailyWorkingHours({ opens: "09:00", closes: "17:00" });
const mondayClosedHours: WorkingHoursDto = {
  ...dailyMuseumHours,
  week: { ...dailyMuseumHours.week, MONDAY: { state: "CLOSED" } }
};
const mondayClosedLabel = "Mon Closed; Tue-Sun 09:00\u201317:00";

export const SavesAClosureForTheTripWithoutChangingTheUsualWeek: Story = {
  parameters: {
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2098-12-28",
      toDate: "2099-01-05"
    },
    configureTripServer: (server: Server) => {
      const hours: WorkingHoursDto = {
        ...mondayClosedHours,
        season: {
          coveredFrom: "2098-12-28",
          coveredThrough: "2099-01-05",
          effectiveFrom: "2099-01-01",
          weekdays: {
            MONDAY: { periods: [{ opens: "10:00", closes: "18:00" }] }
          }
        },
        exceptions: {
          "2099-01-03": { periods: [{ opens: "11:00", closes: "16:00" }] },
          "2099-01-06": { state: "UNKNOWN" }
        }
      };
      return serveNightMuseum(server, "2098-12-28", "2099-01-05", hours);
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    const closure = "Closed 28 Dec 2098 to 5 Jan 2099";

    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("12-14");
    await user.click(
      card.getByRole("button", { name: "Closed for this trip" })
    );
    await expect(card.getByText(closure)).toBeVisible();
    await expect(
      card.getByText("Unsaved changes to the usual week will not be saved.")
    ).toBeVisible();
    await expect(
      card.getByText(
        "Saving this closure replaces the seasonal change from 1 Jan 2099 and the date exception for 3 Jan 2099."
      )
    ).toBeVisible();
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(card.getByRole("button", { name: "Back" }));
    await expect(
      card.getByText(
        /Saving the week keeps the seasonal change from 1 Jan 2099/
      )
    ).toBeVisible();
    await user.click(
      card.getByRole("button", { name: "Closed for this trip" })
    );
    await user.click(card.getByRole("button", { name: "Save closure" }));
    const savedClosure = `${closure} \u00b7 1 exception`;
    await expect(await card.findByText(savedClosure)).toBeVisible();
    const closed = { state: "CLOSED" } as const;
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: {
        ...mondayClosedHours,
        season: {
          coveredFrom: "2098-12-28",
          coveredThrough: "2099-01-05",
          effectiveFrom: "2098-12-28",
          weekdays: {
            MONDAY: closed,
            TUESDAY: closed,
            WEDNESDAY: closed,
            THURSDAY: closed,
            FRIDAY: closed,
            SATURDAY: closed,
            SUNDAY: closed
          }
        },
        exceptions: { "2099-01-06": { state: "UNKNOWN" } }
      }
    } satisfies UpdateTripAttractionWorkingHoursRequest);

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await expect(reopened.getByText(savedClosure)).toBeVisible();
    await expectNightMuseumWeekOnCard(
      canvasElement,
      reopened,
      user,
      mondayClosedLabel
    );
    await user.click(reopened.getByTitle("Edit working hours"));
    await expect(
      reopened.queryByRole("button", { name: "Closed for this trip" })
    ).not.toBeInTheDocument();
  }
};

export const SavesAOneDayClosureWithoutPriorWorkingHours: Story = {
  parameters: {
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2099-01-05",
      toDate: "2099-01-05"
    },
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2099-01-05", "2099-01-05", undefined)
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Night Museum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Add working hours"));
    await user.click(
      card.getByRole("button", { name: "Closed for this trip" })
    );
    await user.click(card.getByRole("button", { name: "Save closure" }));
    await expect(await card.findByText("Closed 5 Jan 2099")).toBeVisible();
    await expectNightMuseumWeekOnCard(
      canvasElement,
      card,
      user,
      "Daily Unknown"
    );
    await expect(visitDurationPuts).not.toHaveBeenCalled();
  }
};

export const FlagsAnOvernightExceptionThatRunsIntoTheClosure: Story = {
  parameters: {
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2099-01-05",
      toDate: "2099-01-06"
    },
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2099-01-05", "2099-01-06", {
        ...dailyMuseumHours,
        exceptions: {
          "2099-01-04": { periods: [{ opens: "20:00", closes: "02:00" }] }
        }
      })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = await canvas.findByRole("link", { name: "Night Museum" });
    const card = within(museum.closest("li")!);
    await user.click(card.getByTitle("Edit working hours"));
    const close = card.getByRole("button", { name: "Closed for this trip" });
    await user.click(close);
    await expect(
      card.getByText(/The exception on 4 Jan 2099 has an overnight opening/)
    ).toBeVisible();
    await expect(
      card.queryByRole("button", { name: "Save closure" })
    ).not.toBeInTheDocument();
    await expect(boardHours).not.toHaveBeenCalled();

    await user.click(card.getByRole("button", { name: /^4 Jan 2099:/ }));
    const day = within(card.getByRole("group", { name: "Edit 4 Jan 2099" }));
    const closes = day.getByRole("textbox", { name: "Closes" });
    await user.clear(closes);
    await user.type(closes, "24:00");
    await user.click(close);
    await user.click(card.getByRole("button", { name: "Save closure" }));
    await expect(
      await card.findByText(
        "Closed 5 Jan 2099 to 6 Jan 2099 \u00b7 1 exception"
      )
    ).toBeVisible();
    await expect(boardHours.mock.lastCall?.[0].workingHours.exceptions).toEqual(
      { "2099-01-04": { periods: [{ opens: "20:00", closes: "24:00" }] } }
    );
  }
};

export const SavesOneSeasonalChangeAcrossNewYear: Story = {
  parameters: {
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2098-12-28",
      toDate: "2099-01-05"
    },
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2098-12-28", "2099-01-05", mondayClosedHours)
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(card.getByTitle("Edit working hours"));
    await user.click(card.getByRole("button", { name: "More options" }));
    await expect(card.queryByText(/Confirmed dates:/)).not.toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Add seasonal change" }));
    const season = within(card.getByRole("group", { name: "Seasonal change" }));
    await expect(
      season.getByText("Confirmed dates: 28 Dec 2098 to 5 Jan 2099")
    ).toBeVisible();
    fireEvent.change(season.getByLabelText("Effective from"), {
      target: { value: "2099-01-01" }
    });
    await user.click(season.getByRole("button", { name: "Add weekday" }));
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", { name: "Monday" })
    );
    const monday = within(
      season.getByRole("group", { name: "Edit Seasonal Monday" })
    );
    await expect(monday.getByText("Closed")).toBeVisible();
    await user.click(
      monday.getByRole("button", { name: "Options for Seasonal Monday" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: "Add opening"
      })
    );
    await user.type(monday.getByRole("textbox", { name: "Opens" }), "10:00");
    await user.type(monday.getByRole("textbox", { name: "Closes" }), "18:00");
    await user.click(
      monday.getByRole("button", { name: "Add last admission" })
    );
    await user.type(
      monday.getByRole("textbox", { name: "Last admission" }),
      "17:00"
    );
    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(
      card.getByRole("button", { name: `Save ${mondayClosedLabel}` })
    );
    await expect(await card.findByText(mondayClosedLabel)).toBeVisible();
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: {
        ...mondayClosedHours,
        season: {
          coveredFrom: "2098-12-28",
          coveredThrough: "2099-01-05",
          effectiveFrom: "2099-01-01",
          weekdays: {
            MONDAY: {
              periods: [
                { opens: "10:00", closes: "18:00", lastAdmission: "17:00" }
              ]
            }
          }
        }
      }
    });
    await expect(visitDurationPuts).not.toHaveBeenCalled();

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await expect(reopened.getByText("45m-1h")).toBeVisible();
    await user.click(reopened.getByTitle("Edit working hours"));
    await user.click(reopened.getByRole("button", { name: "More options" }));
    const saved = within(
      reopened.getByRole("group", { name: "Seasonal change" })
    );
    await expect(saved.getByLabelText("Effective from")).toHaveValue(
      "2099-01-01"
    );
    await expect(
      saved.getByRole("button", { name: /Monday.*10:00.*18:00 @17:00/ })
    ).toBeVisible();
  }
};

const summerMuseumTrip = {
  ...ITINERARY_TRIP,
  fromDate: "2094-06-24",
  toDate: "2094-07-06"
};
const summerMuseumHours: WorkingHoursDto = {
  ...mondayClosedHours,
  season: {
    coveredFrom: "2094-06-24",
    coveredThrough: "2094-07-06",
    effectiveFrom: "2094-07-01",
    weekdays: {
      MONDAY: {
        periods: [{ opens: "10:00", closes: "18:00", lastAdmission: "17:00" }]
      }
    }
  },
  exceptions: { "2094-07-06": { state: "UNKNOWN" } }
};

async function addDateException(
  card: ReturnType<typeof within>,
  user: User,
  date: string,
  label: string
) {
  const exceptions = within(
    card.getByRole("group", { name: "Date exceptions" })
  );
  fireEvent.change(exceptions.getByLabelText("Exception date"), {
    target: { value: date }
  });
  await user.click(
    exceptions.getByRole("button", { name: "Add date exception" })
  );
  return within(exceptions.getByRole("group", { name: `Edit ${label}` }));
}

async function chooseWorkingDayOption(
  day: ReturnType<typeof within>,
  canvasElement: HTMLElement,
  user: User,
  choice: string
): Promise<void> {
  await user.click(day.getByRole("button", { name: /^Options for / }));
  await user.click(
    await overlay(canvasElement).findByRole("menuitem", { name: choice })
  );
}

export const ReplacesDatedRulesWithoutInheritingCutoffs: Story = {
  parameters: {
    trip: summerMuseumTrip,
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2094-06-24", "2094-07-06", {
        ...summerMuseumHours,
        exceptions: {}
      })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(card.getByTitle("Edit working hours"));
    await user.click(card.getByRole("button", { name: "More options" }));

    const monday = await addDateException(
      card,
      user,
      "2094-06-28",
      "28 Jun 2094"
    );
    await expect(monday.getByText("Closed")).toBeVisible();
    await chooseWorkingDayOption(monday, canvasElement, user, "Add opening");
    await user.type(monday.getByRole("textbox", { name: "Opens" }), "11");
    await user.type(monday.getByRole("textbox", { name: "Closes" }), "15");

    const friday = await addDateException(
      card,
      user,
      "2094-07-02",
      "2 Jul 2094"
    );
    await expect(friday.getByRole("textbox", { name: "Opens" })).toHaveValue(
      "09:00"
    );
    await chooseWorkingDayOption(friday, canvasElement, user, "Closed");

    const julyFifth = await addDateException(
      card,
      user,
      "2094-07-05",
      "5 Jul 2094"
    );
    await expect(julyFifth.getByRole("textbox", { name: "Opens" })).toHaveValue(
      "10:00"
    );
    await expect(
      julyFifth.queryByRole("textbox", { name: "Last admission" })
    ).not.toBeInTheDocument();
    const close = julyFifth.getByRole("textbox", { name: "Closes" });
    await user.clear(close);
    await user.type(close, "16");
    await user.click(
      julyFifth.getByRole("button", { name: "Add last admission" })
    );
    const admission = julyFifth.getByRole("textbox", {
      name: "Last admission"
    });
    await user.type(admission, "17:00");
    await expect(admission).toBeInvalid();
    await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(boardHours).not.toHaveBeenCalled();
    await user.clear(admission);
    await user.type(admission, "15:00");

    const tuesday = await addDateException(
      card,
      user,
      "2094-07-06",
      "6 Jul 2094"
    );
    await expect(tuesday.getByRole("textbox", { name: "Opens" })).toHaveValue(
      "09:00"
    );
    await chooseWorkingDayOption(tuesday, canvasElement, user, "Unknown");

    const beforeTrip = await addDateException(
      card,
      user,
      "2094-06-23",
      "23 Jun 2094"
    );
    await expect(beforeTrip.getByText("Unknown")).toBeVisible();
    await chooseWorkingDayOption(
      beforeTrip,
      canvasElement,
      user,
      "Add opening"
    );
    await user.type(beforeTrip.getByRole("textbox", { name: "Opens" }), "11");
    await user.type(beforeTrip.getByRole("textbox", { name: "Closes" }), "13");
    await chooseWorkingDayOption(
      beforeTrip,
      canvasElement,
      user,
      "Add opening"
    );
    const evening = within(
      beforeTrip.getByRole("group", { name: "Opening 2" })
    );
    await user.type(evening.getByRole("textbox", { name: "Opens" }), "20");
    await user.type(evening.getByRole("textbox", { name: "Closes" }), "02");

    await expect(boardHours).not.toHaveBeenCalled();
    await user.click(
      card.getByRole("button", { name: `Save ${mondayClosedLabel}` })
    );
    await waitFor(() =>
      expect(card.getByTitle("Edit working hours")).toBeEnabled()
    );
    const saved: WorkingHoursDto = {
      ...summerMuseumHours,
      exceptions: {
        "2094-06-23": {
          periods: [
            { opens: "11:00", closes: "13:00" },
            { opens: "20:00", closes: "02:00" }
          ]
        },
        "2094-06-28": { periods: [{ opens: "11:00", closes: "15:00" }] },
        "2094-07-02": { state: "CLOSED" },
        "2094-07-05": {
          periods: [{ opens: "10:00", closes: "16:00", lastAdmission: "15:00" }]
        },
        "2094-07-06": { state: "UNKNOWN" }
      }
    };
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({ workingHours: saved });

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(reopened.getByTitle("Edit working hours"));
    await user.click(reopened.getByRole("button", { name: "More options" }));
    await expect(
      reopened.getByRole("button", { name: "2 Jul 2094: Closed" })
    ).toBeVisible();
    await expect(
      reopened.getByRole("button", { name: "6 Jul 2094: Unknown" })
    ).toBeVisible();
    await user.click(
      reopened.getByRole("button", {
        name: "5 Jul 2094: 10:00\u201316:00 @15:00"
      })
    );
    const edited = within(
      reopened.getByRole("group", { name: "Edit 5 Jul 2094" })
    );
    await user.click(
      edited.getByRole("button", { name: "Remove last admission" })
    );
    await user.click(
      reopened.getByRole("button", { name: `Save ${mondayClosedLabel}` })
    );
    await expect(boardHours).toHaveBeenCalledTimes(2);
    await expect(boardHours).toHaveBeenLastCalledWith({
      workingHours: {
        ...saved,
        exceptions: {
          ...saved.exceptions,
          "2094-07-05": { periods: [{ opens: "10:00", closes: "16:00" }] }
        }
      }
    });
  }
};

export const ReviewsReplacingDatedHoursAndKeepsTheDraftAfterRejection: Story = {
  parameters: {
    trip: summerMuseumTrip,
    configureTripServer: (server: Server) =>
      serveNightMuseum(server, "2094-06-24", "2094-07-06", summerMuseumHours, [
        undefined,
        new MirageResponse(422, {}, { errorMessage: "Working hours rejected." })
      ])
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    const edit = async (): Promise<void> => {
      await user.click(card.getByTitle("Edit working hours"));
      await user.click(card.getByRole("button", { name: "More options" }));
    };
    await edit();
    await user.clear(card.getByRole("textbox", { name: "Working hours" }));
    await user.paste("Mon Closed; Tue 12-16; Wed-Sun 09-17");
    const preview =
      "Mon Closed; Tue 12:00\u201316:00; Wed-Sun 09:00\u201317:00";
    await expect(
      card.getByRole("button", { name: "6 Jul 2094: Unknown" })
    ).toBeVisible();
    await expect(
      card.getByText(
        "Saving the week keeps the seasonal change from 1 Jul 2094 and the date exception for 6 Jul 2094."
      )
    ).toBeVisible();
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    await waitFor(() =>
      expect(card.getByTitle("Edit working hours")).toBeEnabled()
    );
    const edited: WorkingHoursDto = {
      ...summerMuseumHours,
      week: {
        ...summerMuseumHours.week,
        TUESDAY: { periods: [{ opens: "12:00", closes: "16:00" }] }
      }
    };
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({ workingHours: edited });

    await edit();
    await user.click(card.getByRole("button", { name: "Replace all hours" }));
    const review = within(
      card.getByRole("group", { name: "Replace all hours" })
    );
    await expect(
      review.getByText(
        /seasonal change from 1 Jul 2094 and the date exception for 6 Jul 2094/
      )
    ).toBeVisible();
    await user.click(
      review.getByRole("button", { name: "Replace with usual week" })
    );
    await user.click(card.getByRole("button", { name: "Cancel" }));
    await expect(boardHours).toHaveBeenCalledTimes(1);

    await edit();
    await expect(
      card.getByRole("button", { name: "6 Jul 2094: Unknown" })
    ).toBeVisible();
    await user.click(card.getByRole("button", { name: "Replace all hours" }));
    await user.click(
      card.getByRole("button", { name: "Replace with usual week" })
    );
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    await expect(
      await card.findByText("Working hours rejected.")
    ).toBeVisible();

    await edit();
    await expect(
      card.getByRole("button", { name: "Add seasonal change" })
    ).toBeVisible();
    await expect(
      card.queryByRole("button", { name: "6 Jul 2094: Unknown" })
    ).not.toBeInTheDocument();
    await user.click(card.getByRole("button", { name: `Save ${preview}` }));
    const replacement = {
      workingHours: { week: edited.week, season: null, exceptions: {} }
    };
    await expect(boardHours.mock.calls).toEqual([
      [{ workingHours: edited }],
      [replacement],
      [replacement]
    ]);

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(reopened.getByTitle("Edit working hours"));
    await user.click(reopened.getByRole("button", { name: "More options" }));
    await expect(
      reopened.getByRole("textbox", { name: "Working hours" })
    ).toHaveValue(preview);
    await expect(
      reopened.getByRole("button", { name: "Add seasonal change" })
    ).toBeVisible();
    await expect(
      reopened.queryByRole("button", { name: "6 Jul 2094: Unknown" })
    ).not.toBeInTheDocument();
  }
};

export const ShowsWhichDatedRulesAWorkingHoursSuggestionKeeps: Story = {
  parameters: SavesAPastedWeekWithoutDroppingRetainedRules.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Night Museum" })).closest("li")!
    );
    await user.click(card.getByTitle("Edit working hours"));
    await user.click(
      card.getByRole("button", { name: "Clear input and show examples" })
    );
    await expect(
      card.getByText(
        "Saving the week keeps the seasonal change from 20 Jun 2099 and the date exceptions for 21 Jun 2099, 25 Jun 2099."
      )
    ).toBeVisible();
    const suggestion = card.getByRole("button", { name: "Open 24 hours" });
    const options = card.getByRole("button", { name: "More options" });
    await user.click(options);
    fireEvent.change(card.getByLabelText("Effective from"), {
      target: { value: "" }
    });
    await user.click(options);
    await expect(suggestion).toBeDisabled();
    await expect(boardHours).not.toHaveBeenCalled();

    await user.click(options);
    fireEvent.change(card.getByLabelText("Effective from"), {
      target: { value: "2099-06-20" }
    });
    await user.click(suggestion);
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: {
        ...nightMuseumHours,
        week: dailyWorkingHours({ span: "00-24" }).week
      }
    });
  }
};

export const TripDateChangesDoNotConfirmOrMoveWorkingHours: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      let trip = { ...summerMuseumTrip };
      const saved = serveNightMuseum(
        server,
        trip.fromDate,
        trip.toDate,
        summerMuseumHours
      );
      saved.days[0].note = "Museum tickets.";
      const impacts: Pick<
        TripRangeImpactResponse,
        "intent" | "confirmation"
      >[] = [
        { intent: "KEEP_DATES" },
        { intent: "KEEP_DATES" },
        { intent: "KEEP_DATES" },
        { intent: "SHIFT", confirmation: "a".repeat(64) }
      ];
      const tripUrl = "http://localhost:8080/trips/1";
      server.get(tripUrl, () => trip, { timing: 0 });
      server.get(
        `${tripUrl}/range/impact`,
        (): TripRangeImpactResponse => ({
          currentFromDate: trip.fromDate,
          currentToDate: trip.toDate,
          intentRequired: false,
          blockers: [],
          movedDays: [],
          ...impacts.shift()
        }),
        { timing: 0 }
      );
      server.put(
        `${tripUrl}/range`,
        (_schema, request) => {
          const { fromDate, toDate }: UpdateTripRangeRequest = JSON.parse(
            request.requestBody
          );
          trip = { ...trip, fromDate, toDate };
          const { days } = itineraryFixture(fromDate, toDate);
          days[0].note = saved.days[0].note;
          saved.days = days;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    const changeDates = async (
      fromDate: string,
      toDate: string
    ): Promise<void> => {
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      await user.click(
        await canvas.findByRole("button", {
          name: /Actions for .*Jun 24, 2094/
        })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Move plans to" })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Change trip dates..." })
      );
      const dialog = await body.findByRole("dialog", { name: "Edit Italy" });
      const editor = within(dialog);
      fireEvent.change(editor.getByLabelText("Start date"), {
        target: { value: fromDate }
      });
      fireEvent.change(editor.getByLabelText("End date"), {
        target: { value: toDate }
      });
      await user.click(editor.getByRole("button", { name: "Review dates" }));
      await user.click(
        await editor.findByRole("button", { name: "Confirm dates" })
      );
      await waitForModalToClose(canvasElement, dialog);
      await user.click(canvas.getByRole("button", { name: "Edit" }));
    };
    const openHours = async () => {
      const card = within(
        (await canvas.findByRole("link", { name: "Night Museum" })).closest(
          "li"
        )!
      );
      await user.click(card.getByTitle("Edit working hours"));
      await user.click(card.getByRole("button", { name: "More options" }));
      return card;
    };

    await changeDates("2094-06-24", "2094-07-08");
    const extended = await openHours();
    await expect(
      extended.getByText("Confirmed dates: 24 Jun 2094 to 6 Jul 2094")
    ).toBeVisible();
    await expect(
      extended.getByText(/Current trip: 24 Jun 2094 to 8 Jul 2094.*unconfirmed/)
    ).toBeVisible();
    const julySeventh = await addDateException(
      extended,
      user,
      "2094-07-07",
      "7 Jul 2094"
    );
    await expect(julySeventh.getByText("Unknown")).toBeVisible();
    await chooseWorkingDayOption(
      julySeventh,
      canvasElement,
      user,
      "Add opening"
    );
    await user.type(julySeventh.getByRole("textbox", { name: "Opens" }), "11");
    await user.type(julySeventh.getByRole("textbox", { name: "Closes" }), "15");
    await user.click(
      extended.getByRole("button", { name: `Save ${mondayClosedLabel}` })
    );
    await waitFor(() =>
      expect(extended.getByTitle("Edit working hours")).toBeEnabled()
    );
    const exceptions = {
      ...summerMuseumHours.exceptions,
      "2094-07-07": { periods: [{ opens: "11:00", closes: "15:00" }] }
    };
    await expect(boardHours).toHaveBeenLastCalledWith({
      workingHours: { ...summerMuseumHours, exceptions }
    });

    await changeDates("2094-06-24", "2094-07-06");
    const shortened = await openHours();
    await expect(
      shortened.getByRole("button", { name: "7 Jul 2094: 11:00\u201315:00" })
    ).toBeVisible();
    await user.clear(shortened.getByRole("textbox", { name: "Working hours" }));
    await user.paste("Mon Closed; Tue 12-16; Wed-Sun 09-17");
    const preview =
      "Mon Closed; Tue 12:00\u201316:00; Wed-Sun 09:00\u201317:00";
    await user.click(
      shortened.getByRole("button", { name: `Save ${preview}` })
    );
    await waitFor(() =>
      expect(shortened.getByTitle("Edit working hours")).toBeEnabled()
    );

    await changeDates("2094-06-24", "2094-07-08");
    await changeDates("2094-06-25", "2094-07-09");
    await reopenTrip(canvas, user);
    const shifted = await openHours();
    await expect(
      shifted.getByText("Confirmed dates: 24 Jun 2094 to 6 Jul 2094")
    ).toBeVisible();
    await expect(
      shifted.getByText(/Current trip: 25 Jun 2094 to 9 Jul 2094.*unconfirmed/)
    ).toBeVisible();
    await expect(
      shifted.getByRole("button", { name: "7 Jul 2094: 11:00\u201315:00" })
    ).toBeVisible();
    await expect(
      shifted.getByRole("button", { name: "6 Jul 2094: Unknown" })
    ).toBeVisible();
    await expect(shifted.getByLabelText("Effective from")).toHaveValue(
      "2094-07-01"
    );
    await expect(boardHours).toHaveBeenCalledTimes(2);
    await user.click(
      shifted.getByRole("button", { name: "Edit confirmed date range" })
    );
    await expect(shifted.getByLabelText("Confirmed through")).toHaveValue(
      "2094-07-06"
    );
    fireEvent.change(shifted.getByLabelText("Confirmed through"), {
      target: { value: "2094-07-08" }
    });
    await expect(
      shifted.getByText("Confirmed dates: 24 Jun 2094 to 8 Jul 2094")
    ).toBeVisible();
    await expect(boardHours).toHaveBeenCalledTimes(2);
    await user.click(shifted.getByRole("button", { name: `Save ${preview}` }));
    await expect(boardHours).toHaveBeenLastCalledWith({
      workingHours: {
        week: {
          ...summerMuseumHours.week,
          TUESDAY: { periods: [{ opens: "12:00", closes: "16:00" }] }
        },
        season: { ...summerMuseumHours.season!, coveredThrough: "2094-07-08" },
        exceptions
      }
    });
    await reopenTrip(canvas, user);
    const confirmed = await openHours();
    await expect(
      confirmed.getByText("Confirmed dates: 24 Jun 2094 to 8 Jul 2094")
    ).toBeVisible();
    await expect(
      confirmed.getByRole("button", { name: "7 Jul 2094: 11:00\u201315:00" })
    ).toBeVisible();
  }
};

export const RecoversOneVisitDurationAfterRejectionAndALostReply: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "375px", maxWidth: "100%" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    configureTripServer: (server: Server) => {
      boardHours.mockClear();
      visitDurationPuts.mockClear();
      const saved = groupedContributionTimeline();
      const [museum] = saved.days[0].entries;
      const [cafe] = museum.groupedAttractions!;
      cafe.workingHours = mondayClosedHours;
      cafe.visitDuration = { minMinutes: 2, maxMinutes: 5 };
      cafe.contributionMinutes = 5;
      museum.timing.end = "2099-06-10T10:05+02:00";
      const visitAttempts = [
        () =>
          new MirageResponse(
            422,
            {},
            { errorMessage: "Visit duration rejected." }
          ),
        (
          visitDuration: UpdateTripAttractionVisitTimeRequest["visitDuration"]
        ) => {
          cafe.visitDuration = visitDuration ?? undefined;
          return new MirageResponse(503);
        }
      ];
      server.get(
        "http://localhost:8080/trips/1/attractions",
        () => [
          {
            ...SAVED_ATTRACTIONS[0],
            attractionId: cafe.attractionId,
            attractionName: cafe.name,
            attractionCategory: cafe.category,
            workingHours: cafe.workingHours,
            visitDuration: cafe.visitDuration
          } satisfies TripAttractionFromServer
        ],
        { timing: 0 }
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/8", () => ({
        ...museumCatalogue,
        attractionId: cafe.attractionId,
        attractionName: cafe.name,
        attractionCategory: cafe.category,
        permanentlyClosedAt: undefined
      }));
      server.put(
        "http://localhost:8080/trips/1/attractions/8/working-hours",
        (_schema, request) => {
          const change: UpdateTripAttractionWorkingHoursRequest = JSON.parse(
            request.requestBody
          );
          boardHours("8", change);
          cafe.workingHours = change.workingHours ?? undefined;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.put(
        "http://localhost:8080/trips/1/attractions/8/visit-time",
        (_schema, request) => {
          const change: UpdateTripAttractionVisitTimeRequest = JSON.parse(
            request.requestBody
          );
          visitDurationPuts(change);
          return (
            visitAttempts.shift()?.(change.visitDuration) ??
            new MirageResponse(409)
          );
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = (
      await canvas.findByRole("link", { name: "Luna Cafe" })
    ).closest("li")!;
    const cafe = within(card);
    const expectWithinCard = async (control: HTMLElement): Promise<void> => {
      await expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(
        card.getBoundingClientRect().right
      );
      await expect(control.scrollWidth).toBeLessThanOrEqual(
        control.clientWidth
      );
    };
    await user.click(cafe.getByTitle("Edit working hours"));
    await user.paste("09-12 \u00b7 13-17");
    await expectWithinCard(
      cafe.getByRole("button", {
        name: "Save 09:00\u201312:00 \u00b7 13:00\u201317:00"
      })
    );
    await user.keyboard("{Escape}");
    await user.click(cafe.getByRole("button", { name: "Edit visit duration" }));
    const visit = cafe.getByRole("textbox", { name: "Visit duration" });
    await expect(visit).toHaveFocus();
    await expect(visit).toHaveProperty("selectionStart", 0);
    await expect(visit).toHaveProperty("selectionEnd", "2m-5m".length);
    await user.clear(visit);
    await user.type(visit, "75-30 min");
    await expect(cafe.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.keyboard("{Enter}");
    await expect(visitDurationPuts).not.toHaveBeenCalled();
    await expect(boardHours).not.toHaveBeenCalled();

    for (const original of ["45 min \u00b7 09-17", "09-17 \u00b7 45 min"]) {
      await user.clear(visit);
      await user.paste(original);
      await expect(
        cafe.queryByRole("button", { name: /^Save both/ })
      ).not.toBeInTheDocument();
      await expect(cafe.getByRole("button", { name: "Save" })).toBeDisabled();
      await user.keyboard("{Enter}{Tab}");
      await expect(boardHours).not.toHaveBeenCalled();
      await expect(visitDurationPuts).not.toHaveBeenCalled();
      const keep = cafe.getByRole("button", {
        name: "Keep only visit duration"
      });
      await expectWithinCard(keep);
      await user.click(keep);
      await expect(visit).toHaveValue("45m");
      const copy = cafe.getByRole("button", { name: "Copy original" });
      await expectWithinCard(copy);
      await user.click(copy);
      await expect(await navigator.clipboard.readText()).toBe(original);
      const restore = cafe.getByRole("button", { name: "Restore line" });
      await expectWithinCard(restore);
      await user.click(restore);
      await expect(visit).toHaveValue(original);
      await expect(visit).toHaveFocus();
    }

    await user.click(
      cafe.getByRole("button", { name: "Keep only visit duration" })
    );
    const confirm = cafe.getByRole("button", { name: "Save 45m" });
    await expectWithinCard(confirm);
    await expect(boardHours).not.toHaveBeenCalled();
    await expect(visitDurationPuts).not.toHaveBeenCalled();
    await user.click(confirm);

    const feedback = within(
      await cafe.findByRole("status", { name: "Marked change for Luna Cafe" })
    );
    await feedback.findByText("Visit duration rejected.");
    await expect(cafe.getByText(mondayClosedLabel)).toBeVisible();
    await expect(cafe.getByText("2m-5m")).toBeVisible();
    await expect(visitDurationPuts).toHaveBeenCalledTimes(1);
    await expect(boardHours).not.toHaveBeenCalled();

    await user.click(cafe.getByRole("button", { name: "Edit visit duration" }));
    const remaining = cafe.getByRole("textbox", { name: "Visit duration" });
    await expect(remaining).toHaveValue("45m");
    await user.keyboard("50 min{Enter}");
    await feedback.findByText("Unconfirmed");
    await expect(cafe.getByText("2m-5m")).toBeVisible();
    await expect(
      cafe.getByRole("button", { name: "Edit visit duration" })
    ).toBeDisabled();
    await expect(feedback.queryByText("Saved")).not.toBeInTheDocument();
    await expect(visitDurationPuts).toHaveBeenCalledTimes(2);
    await user.click(
      feedback.getByRole("button", { name: "Reload saved planning" })
    );
    await expect(await cafe.findByText("50m", { exact: true })).toBeVisible();
    await expect(await feedback.findByText("Saved")).toBeVisible();
    await expect(boardHours).not.toHaveBeenCalled();
    await expect(visitDurationPuts).toHaveBeenCalledTimes(2);
    await expect(visitDurationPuts).toHaveBeenNthCalledWith(1, {
      visitDuration: { minMinutes: 45, maxMinutes: 45 }
    });
    await expect(visitDurationPuts).toHaveBeenNthCalledWith(2, {
      visitDuration: { minMinutes: 50, maxMinutes: 50 }
    });

    await reopenTrip(canvas, user);
    await expect(await canvas.findByText(mondayClosedLabel)).toBeVisible();
    await expect(await canvas.findByText("50m", { exact: true })).toBeVisible();
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    const group = within(
      await canvas.findByRole("list", { name: "Grouped attractions on Museum" })
    );
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("10:05");
    await user.click(group.getByRole("button", { name: "Luna Cafe" }));
    const facts = within(
      await overlay(canvasElement).findByRole("dialog", { name: "Luna Cafe" })
    );
    await waitFor(() =>
      expect(facts.getByText(mondayClosedLabel, { exact: true })).toBeVisible()
    );
    await expect(facts.getByText("09:00-17:00", { exact: true })).toBeVisible();
    await expect(
      facts.getByRole("textbox", { name: "Visit duration" })
    ).toHaveValue("50m");
    await expect(facts.getByText("5 min", { exact: true })).toBeVisible();
  }
};

export const ReviewsQualifiedHoursBeforeAppendingOnlyATripNote: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      boardHours.mockClear();
      visitDurationPuts.mockClear();
      boardNotes.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:45+02:00"
      );
      const [museum] = saved.days[0].entries;
      museum.workingHours = dailyMuseumHours;
      museum.visitDuration = { minMinutes: 45, maxMinutes: 45 };
      museum.tripNote = "Use the side gate.\nBring the museum pass.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get(
        "http://localhost:8080/trips/1/attractions",
        () => [
          {
            ...SAVED_ATTRACTIONS[0],
            attractionId: museum.attractionId,
            attractionName: museum.name,
            attractionCategory: museum.category,
            workingHours: museum.workingHours,
            visitDuration: museum.visitDuration,
            note: museum.tripNote
          } satisfies TripAttractionFromServer
        ],
        { timing: 0 }
      );
      const museumUrl = `http://localhost:8080/trips/1/attractions/${museum.attractionId}`;
      server.put(`${museumUrl}/working-hours`, (_schema, request) => {
        boardHours(JSON.parse(request.requestBody));
        return new MirageResponse(
          422,
          {},
          { errorMessage: "Working hours rejected." }
        );
      });
      server.put(`${museumUrl}/visit-time`, (_schema, request) => {
        visitDurationPuts(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      });
      server.put(
        `${museumUrl}/note`,
        (_schema, request) => {
          const change: UpdateTripAttractionNoteRequest = JSON.parse(
            request.requestBody
          );
          boardNotes(change);
          museum.tripNote = change.note ?? undefined;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const card = within(
      (await canvas.findByRole("link", { name: "Museum" })).closest("li")!
    );
    const original = "Grounds 24/7; interior by appointment";
    await user.click(card.getByTitle("Edit working hours"));
    await user.paste("09-19");
    await user.keyboard("{Enter}");
    const feedback = within(
      await card.findByRole("status", { name: "Marked change for Museum" })
    );
    await feedback.findByText("Working hours rejected.");
    await expect(boardHours).toHaveBeenCalledWith({
      workingHours: dailyWorkingHours({ opens: "09:00", closes: "19:00" })
    });

    await user.click(card.getByTitle("Edit working hours"));
    await user.paste(original);
    await user.keyboard("{Enter}{Tab}");
    await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(
      card.getByRole("button", { name: "Review for trip note" })
    );
    const preview = within(
      card.getByRole("group", { name: "Trip note preview" })
    );
    await expect(
      preview.getByText("Use the side gate. Bring the museum pass.")
    ).toBeVisible();
    const addition = preview.getByRole("textbox", {
      name: "Trip note addition"
    });
    await expect(addition).toHaveValue(original);
    await user.type(addition, ". Ask at the kiosk.");
    await user.click(preview.getByRole("button", { name: "Back" }));
    const hours = card.getByRole("textbox", { name: "Working hours" });
    await expect(hours).toHaveValue(original);
    await expect(hours).toHaveFocus();
    await expect(boardNotes).not.toHaveBeenCalled();
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).not.toHaveBeenCalled();

    await user.click(
      card.getByRole("button", { name: "Review for trip note" })
    );
    const editable = card.getByRole("textbox", { name: "Trip note addition" });
    await user.clear(editable);
    await expect(
      card.getByRole("button", { name: "Append to trip note" })
    ).toBeDisabled();
    await user.type(
      editable,
      "Grounds always open. Ask at the kiosk about an interior visit."
    );
    await user.keyboard("{Enter}");
    await expect(boardNotes).not.toHaveBeenCalled();
    const expectedNote =
      "Use the side gate.\nBring the museum pass.\n\nGrounds always open. Ask at the kiosk about an interior visit.";
    await expect(
      card.getByRole("note", { name: "Trip note after appending" })
    ).toHaveProperty("textContent", expectedNote);
    await user.click(card.getByRole("button", { name: "Append to trip note" }));
    await feedback.findByText("Saved");
    await expect(boardNotes).toHaveBeenCalledTimes(1);
    await expect(boardNotes).toHaveBeenCalledWith({ note: expectedNote });
    await expect(boardHours).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).not.toHaveBeenCalled();

    await reopenTrip(canvas, user);
    const reopened = within(
      (await canvas.findByRole("link", { name: "Museum" })).closest("li")!
    );
    await expect(reopened.getByText("09:00\u201317:00")).toBeVisible();
    await expect(reopened.getByText("45m", { exact: true })).toBeVisible();
    await user.click(reopened.getByTitle("Edit note"));
    await expect(
      reopened.getByRole("textbox", { name: "Trip note" })
    ).toHaveValue(expectedNote);
  }
};

export const ShowsEditedVisitDurationInTheItinerary: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      visitDurationPuts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T10:30+02:00"
      );
      const [entry] = saved.days[0].entries;
      entry.visitDuration = { minMinutes: 30, maxMinutes: 30 };
      entry.workingHours = mondayClosedHours;
      server.get("http://localhost:8080/attractions/5", () => museumCatalogue);
      server.get(
        "http://localhost:8080/trips/1/attractions",
        () => [
          {
            ...SAVED_ATTRACTIONS[0],
            attractionId: 5,
            attractionName: "Museum",
            attractionCategory: "ART_MUSEUM",
            visitDuration: entry.visitDuration,
            workingHours: entry.workingHours
          }
        ],
        { timing: 0 }
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        "http://localhost:8080/trips/1/attractions/5/visit-time",
        (_schema, request) => {
          const change: UpdateTripAttractionVisitTimeRequest = JSON.parse(
            request.requestBody
          );
          visitDurationPuts(change);
          entry.visitDuration = change.visitDuration ?? undefined;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const museum = () =>
      within(canvas.getByRole("listitem", { name: "Museum" }));

    const itinerary = await canvas.findByRole("button", { name: "Itinerary" });
    await waitFor(() => expect(itinerary).toBeEnabled());
    await user.click(itinerary);
    await waitFor(() =>
      expect(
        museum().getByText("Art museum \u00b7 30m \u00b7 09:00-17:00")
      ).toBeVisible()
    );

    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await user.click(
      await canvas.findByRole("button", { name: "Edit visit duration" })
    );
    const duration = canvas.getByRole("textbox", { name: "Visit duration" });
    await user.clear(duration);
    await user.type(duration, "1,5h");
    await user.click(canvas.getByRole("button", { name: "Save 1h 30m" }));
    const feedback = within(
      await canvas.findByRole("status", { name: "Marked change for Museum" })
    );
    await feedback.findByText("Saved");

    await reopenTrip(canvas, user);
    await expect(
      await canvas.findByText("1h 30m", { exact: true })
    ).toBeVisible();
    await expect(canvas.getByText(mondayClosedLabel)).toBeVisible();
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await waitFor(() =>
      expect(
        museum().getByText("Art museum \u00b7 1h 30m \u00b7 09:00-17:00")
      ).toBeVisible()
    );

    await user.click(museum().getByRole("button", { name: "Museum" }));
    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", { name: "Museum" })
    );
    const visit = dialog.getByRole("textbox", { name: "Visit duration" });
    await expect(visit).toHaveValue("1h 30m");
    await user.clear(visit);
    await user.type(visit, "00-24");
    await expect(
      dialog.getByText("Enter a whole-minute duration or range", {
        exact: false
      })
    ).toBeVisible();
    await user.keyboard("{Enter}");
    await expect(visit).toHaveValue("00-24");
    await expect(visitDurationPuts).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).toHaveBeenCalledWith({
      visitDuration: { minMinutes: 90, maxMinutes: 90 }
    });
    await user.clear(visit);
    await user.type(visit, "2-3h");
    await expect(
      dialog.queryByRole("button", { name: "Edit trip data on board" })
    ).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save 2h-3h" }));
    await waitFor(() =>
      expect(
        museum().getByText("Art museum \u00b7 2h-3h \u00b7 09:00-17:00")
      ).toBeVisible()
    );
    await expect(
      museum().getByRole("textbox", { name: "Start clock for Museum" })
    ).toHaveValue("09:00");
    await expect(
      museum().getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("10:30");
    await expect(visitDurationPuts).toHaveBeenNthCalledWith(2, {
      visitDuration: { minMinutes: 120, maxMinutes: 180 }
    });

    await user.click(museum().getByRole("button", { name: "Museum" }));
    const reopened = within(
      await overlay(canvasElement).findByRole("dialog", { name: "Museum" })
    );
    await expect(
      reopened.getByRole("textbox", { name: "Visit duration" })
    ).toHaveValue("2h-3h");
    await user.click(
      reopened.getByRole("button", { name: "Edit trip data on board" })
    );
    await expect(
      await canvas.findByText("2h-3h", { exact: true })
    ).toBeVisible();

    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await user.click(await museum().findByRole("button", { name: "Museum" }));
    const clear = within(
      await overlay(canvasElement).findByRole("dialog", { name: "Museum" })
    );
    await user.clear(clear.getByRole("textbox", { name: "Visit duration" }));
    await user.keyboard("{Enter}");
    await expect(visitDurationPuts).toHaveBeenCalledTimes(2);
    await user.click(
      clear.getByRole("button", { name: "Remove visit duration" })
    );
    await waitFor(() =>
      expect(museum().getByText("Art museum \u00b7 09:00-17:00")).toBeVisible()
    );
    await expect(visitDurationPuts).toHaveBeenCalledTimes(3);
    await expect(visitDurationPuts).toHaveBeenNthCalledWith(3, {
      visitDuration: null
    });
  }
};

export const InspectsAnUnconfirmedVisitDurationWithoutResendingIt: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      visitDurationPuts.mockClear();
      const saved = compositionTimeline();
      const [cafe] = saved.unscheduledAttractions;
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/8", () => ({
        ...museumCatalogue,
        attractionId: 8,
        attractionName: cafe.name
      }));
      server.put(
        "http://localhost:8080/trips/1/attractions/8/visit-time",
        (_schema, request) => {
          const { visitDuration }: UpdateTripAttractionVisitTimeRequest =
            JSON.parse(request.requestBody);
          visitDurationPuts(visitDuration);
          cafe.visitDuration = visitDuration ?? undefined;
          return new MirageResponse(503);
        }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const cafe = within(
      await canvas.findByRole("article", { name: "Luna Cafe" })
    );
    const details = cafe.getByRole("button", { name: "Details for Luna Cafe" });
    await user.click(details);
    const dialog = within(
      await body.findByRole("dialog", { name: "Luna Cafe" })
    );
    const visit = dialog.getByRole("textbox", { name: "Visit duration" });
    await user.clear(visit);
    await user.type(visit, "45m");
    await user.click(dialog.getByRole("button", { name: "Save 45m" }));
    const inspect = await dialog.findByRole("button", {
      name: "Inspect saved itinerary"
    });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    await expect(visit).toHaveValue("45m");
    await user.click(inspect);
    await waitFor(() => expect(details).toHaveFocus());
    await expect(cafe.getByText("Visit duration: 45m")).toBeVisible();
    await expect(visitDurationPuts).toHaveBeenCalledTimes(1);
    await expect(visitDurationPuts).toHaveBeenCalledWith({
      minMinutes: 45,
      maxMinutes: 45
    });
  }
};

export const AttractionFactsOpenFromDetailsOrScheduledNames: Story = {
  parameters: {
    savedAttractions: [
      ...SAVED_ATTRACTIONS,
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 8,
        attractionName: "Luna Cafe",
        attractionCategory: "EATERY"
      }
    ],
    configureTripServer: (server: Server) => {
      const saved = compositionTimeline();
      Object.assign(saved.days[0].entries[0], {
        workingHours: dailyMuseumHours,
        visitDuration: { minMinutes: 45, maxMinutes: 60 },
        tripNote: "Try the side entrance"
      });
      Object.assign(saved.unscheduledAttractions[0], {
        workingHours: dailyWorkingHours({ opens: "11:00", closes: "22:00" }),
        tripNote: "Ask for a table outside"
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/5", () => museumCatalogue);
      server.get("http://localhost:8080/attractions/8", () => ({
        ...museumCatalogue,
        attractionId: 8,
        attractionName: "Luna Cafe",
        attractionCategory: "EATERY",
        permanentlyClosedAt: undefined
      }));
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialogs = overlay(canvasElement);
    const user = setupUser();
    const factsFor = async (
      name: string
    ): Promise<ReturnType<typeof within>> => {
      const dialog: HTMLElement = await dialogs.findByRole("dialog", { name });
      // Synthetic inputs can finish before Chromium paints Fluent's entrance.
      dialog.getAnimations().forEach((animation) => animation.finish());
      return within(dialog);
    };
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));

    const cafe = within(
      await canvas.findByRole("article", { name: "Luna Cafe" })
    );
    const cafeDetails = cafe.getByRole("button", {
      name: "Details for Luna Cafe"
    });
    await user.click(cafe.getByRole("button", { name: "Add Luna Cafe" }));
    await dialogs.findByRole("menu");
    await expect(dialogs.queryByRole("dialog")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(cafe.getByText("Visit duration: 30m"));
    await expect(dialogs.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(cafeDetails);
    const poolFacts = await factsFor("Luna Cafe");
    await waitFor(() => expect(poolFacts.getByText("Eatery")).toBeVisible());
    await expect(poolFacts.getByText("Eatery: If passing by")).toBeVisible();
    await expect(poolFacts.getByText("11:00\u201322:00")).toBeVisible();
    await expect(poolFacts.getByText("Ask for a table outside")).toBeVisible();
    await expect(
      poolFacts.queryByText(/permanent.*clos/i)
    ).not.toBeInTheDocument();
    await expect(
      poolFacts.queryByText("Planned length")
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(cafeDetails).toHaveFocus());

    await user.tab();
    await expect(
      cafe.getByRole("button", { name: "Add Luna Cafe" })
    ).toHaveFocus();
    await user.tab({ shift: true });
    await expect(cafeDetails).toHaveFocus();
    await user.keyboard("{Enter}");
    const cafeFacts = await factsFor("Luna Cafe");
    const cafeTrip = within(
      cafeFacts.getByRole("region", { name: "Trip data" })
    );
    await user.click(
      cafeTrip.getByRole("button", { name: "Edit trip data on board" })
    );
    await canvas.findByRole("link", { name: "Luna Cafe" });
    await user.click(
      canvas.getByRole("button", { name: "Return to itinerary" })
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Details for Luna Cafe" })
      ).toHaveFocus()
    );

    const clock = canvas.getByRole("textbox", {
      name: "Start clock for Museum"
    });
    await user.click(clock);
    await expect(clock).toHaveFocus();
    await expect(dialogs.queryByRole("dialog")).not.toBeInTheDocument();

    await user.tab();
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveFocus();
    await user.tab();
    await expect(
      canvas.getByRole("button", { name: "Lock start for Museum" })
    ).toHaveFocus();
    const museum = canvas.getByRole("button", { name: /^Museum$/ });
    await user.tab();
    await expect(museum).toHaveFocus();
    await user.keyboard("{Enter}");
    const entryFacts = await factsFor("Museum");
    await expect(
      entryFacts.getByRole("textbox", { name: "Visit duration" })
    ).toHaveFocus();
    const catalogue = within(
      await entryFacts.findByRole("region", { name: "Catalogue facts" })
    );
    const trip = within(entryFacts.getByRole("region", { name: "Trip data" }));
    await waitFor(() =>
      expect(catalogue.getByText("1 Museum Street")).toBeVisible()
    );
    await expect(catalogue.queryByText("Museum")).not.toBeInTheDocument();
    await expect(catalogue.getByText("41.9028, 12.4964")).toBeVisible();
    await expect(catalogue.getByText("Rome, Lazio, Italy")).toBeVisible();
    await expect(catalogue.getByText("National Gallery")).toBeVisible();
    await expect(catalogue.getByText("City guide")).toBeVisible();
    await expect(catalogue.getByText(/Permanently closed since/)).toBeVisible();
    await expect(catalogue.getByText("Catalogue tip")).toBeVisible();
    await expect(catalogue.getByText("Try the side entrance")).toBeVisible();
    await expect(trip.getByText("Trip note")).toBeVisible();
    await expect(trip.getByText("Try the side entrance")).toBeVisible();
    await expect(trip.getByText("09:00\u201317:00")).toBeVisible();
    await expect(
      trip.getByRole("textbox", { name: "Visit duration" })
    ).toHaveValue("45m-1h");
    await expect(trip.queryByText("Must-visit")).not.toBeInTheDocument();
    await expect(trip.getByText("Must see")).toBeVisible();
    await expect(entryFacts.getByText("30 min")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(museum).toHaveFocus());

    server.get("http://localhost:8080/attractions/5", () => ({
      ...museumCatalogue,
      tip: "Use the courtyard"
    }));
    await user.keyboard(" ");
    const reopened = await factsFor("Museum");
    await waitFor(() =>
      expect(reopened.getByText("Use the courtyard")).toBeVisible()
    );
    await expect(reopened.getByText("Try the side entrance")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(museum).toHaveFocus());
  }
};

function timelineWithScheduledLunaCafe(
  timeline: ItineraryFixture,
  { start, end, index }: { start: string; end: string; index: number }
): ItineraryFixture {
  const saved = structuredClone(timeline);
  const [day] = saved.days;
  const [cafe] = saved.unscheduledAttractions;
  const entry = {
    entryId: 44,
    attractionId: cafe.attractionId,
    name: cafe.name,
    category: cafe.category,
    infoFrom: "Lonely Planet",
    attractionGroup: cafe.attractionGroup,
    mustVisit: cafe.mustVisit,
    fixedStart: false,
    warnings: [],
    timing: {
      start: `${day.date}T${start}+02:00`,
      end: `${day.date}T${end}+02:00`,
      zone: "Europe/Rome"
    }
  };
  day.entries.splice(index, 0, entry);
  saved.unscheduledAttractions = [];
  saved.checkState = "CHANGED_SINCE_LAST_CHECK";
  saved.changeNotices = [
    {
      entryId: entry.entryId,
      subject: entry.name,
      date: day.date,
      reasons: ["ATTRACTION_ADDED"]
    }
  ];
  return saved;
}

function dropItineraryItem(
  source: HTMLElement,
  destination: HTMLElement
): void {
  const dataTransfer = new DataTransfer();
  fireEvent.dragStart(source, { dataTransfer });
  fireEvent.dragOver(destination, { dataTransfer });
  fireEvent.drop(destination, { dataTransfer });
  fireEvent.dragEnd(source, { dataTransfer });
}

async function dropItineraryItemOnNextDay(
  source: HTMLElement,
  pager: HTMLElement,
  target: () => Promise<HTMLElement>
): Promise<void> {
  const dataTransfer = new DataTransfer();
  fireEvent.dragStart(source, { dataTransfer });
  fireEvent.dragOver(pager, { dataTransfer });
  const destination = await target();
  fireEvent.dragOver(destination, { dataTransfer });
  fireEvent.drop(destination, { dataTransfer });
  fireEvent.dragEnd(source, { dataTransfer });
}

async function expectLunaCafeScheduled(
  canvas: ReturnType<typeof within>,
  startTime: string
): Promise<void> {
  const day = within(canvas.getByRole("article", { name: /Jun 10, 2099/ }));
  const cafe = await day.findByRole("listitem", { name: "Luna Cafe" });
  await expect(cafe).toBeVisible();
  await expect(
    within(cafe).getByRole("textbox", { name: "Start clock for Luna Cafe" })
  ).toHaveValue(startTime);
  const unscheduled = within(
    canvas.getByRole("region", { name: "Unscheduled attractions" })
  );
  await expect(
    unscheduled.queryByRole("article", { name: "Luna Cafe" })
  ).not.toBeInTheDocument();
}

export const PreviewsTheCarriedCardAndInsertionUntilCancelled: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(`${entryUrl}/position`, () => {
        compositionWrites();
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await setupUser().click(
      await canvas.findByRole("button", { name: "Itinerary" })
    );
    const row = within(await canvas.findByRole("listitem", { name: "Museum" }));
    const card = row.getByRole("group");
    const clock = row.getByRole("textbox", { name: "Start clock for Museum" });
    const title = row.getByRole("button", { name: "Museum" });
    const dataTransfer = new DataTransfer();
    const snapshot = fn<(image: HTMLElement, x: number, y: number) => void>();
    dataTransfer.setDragImage = snapshot;

    fireEvent.pointerDown(clock);
    fireEvent.dragStart(card, { dataTransfer });
    await expect(snapshot).not.toHaveBeenCalled();
    fireEvent.pointerUp(clock);
    fireEvent.pointerDown(title);
    fireEvent.dragStart(card, { dataTransfer });
    const [[image]] = snapshot.mock.calls;
    await expect(image).toHaveTextContent("Museum");
    await expect(
      within(image).getByLabelText("Start clock for Museum")
    ).toHaveValue("09:00");
    await expect(card).toHaveStyle({ opacity: "0.35" });

    const garden = canvas.getByRole("listitem", { name: "Garden" });
    const { top, bottom } = garden.getBoundingClientRect();
    fireEvent.dragOver(garden, { dataTransfer, clientY: top + 1 });
    await expect(
      canvas.getByRole("listitem", { name: "Drop before Garden" })
    ).toBeVisible();
    fireEvent.dragOver(garden, { dataTransfer, clientY: bottom - 1 });
    await expect(
      canvas.getByRole("listitem", { name: "Drop at the end of the day" })
    ).toBeVisible();

    fireEvent.dragEnd(card, { dataTransfer });
    await expect(
      canvas.queryByRole("listitem", { name: /^Drop / })
    ).not.toBeInTheDocument();
    await expect(card).toHaveStyle({ opacity: "1" });
    await expect(compositionWrites).not.toHaveBeenCalled();
  }
};

export const PoolDropOpensTheGapClockAndOnlySavesOnBlur: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      let saved = compositionTimeline();
      const scheduled = timelineWithScheduledLunaCafe(saved, {
        start: "09:30",
        end: "10:00",
        index: 1
      });
      server.get(itineraryUrl, () => saved);
      server.post(schedulingUrl, (_schema, request) => {
        compositionWrites(JSON.parse(request.requestBody));
        saved = scheduled;
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const drag = await canvas.findByRole("article", { name: "Luna Cafe" });

    dropItineraryItem(
      drag,
      canvas.getByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(
      canvas.queryByRole("form", { name: "Add Luna Cafe" })
    ).not.toBeInTheDocument();
    await expect(compositionWrites).not.toHaveBeenCalled();

    const body = within(
      canvas.getByRole("article", { name: "Luna Cafe" })
    ).getByText("Visit duration: 30m");
    dropItineraryItem(body, canvas.getByText("1h 30m free"));
    fireEvent.click(body, { detail: 1 });
    await expect(
      overlay(canvasElement).queryByRole("dialog")
    ).not.toBeInTheDocument();
    const draft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    const clock = draft.getByLabelText("Start clock");
    await expect(clock).toHaveFocus();
    await expect(clock).toHaveValue("09:30");
    await expect(compositionWrites).not.toHaveBeenCalled();

    await user.tab();
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenNthCalledWith(1, {
        attractionId: 8,
        date: "2099-06-10",
        startTime: "09:30"
      })
    );

    await expectLunaCafeScheduled(canvas, "09:30");
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
  }
};

export const SavesAndRemovesATransferWithOptionalDistance: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      const [museum, garden] = saved.days[0].entries;
      museum.timing.end = "2099-06-10T09:45+02:00";
      garden.timing.start = "2099-06-10T10:00+02:00";
      garden.timing.end = "2099-06-10T10:30+02:00";
      museum.warnings = ["MISSING_TRANSFER"];
      const url = `${itineraryUrl}/transfers/42/43`;
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(url, (_schema, request) => {
        const transfer: UpdateItineraryTransferRequest = JSON.parse(
          request.requestBody
        );
        compositionWrites(transfer);
        museum.outgoingTransfer = {
          fromEntryId: 42,
          toEntryId: 43,
          ...transfer
        };
        museum.warnings = [];
        return new MirageResponse(204);
      });
      server.delete(url, () => {
        museum.outgoingTransfer = undefined;
        museum.warnings = ["MISSING_TRANSFER"];
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "1 warning remains" })
    );
    const warnings = within(
      await body.findByRole("tabpanel", { name: "Warnings (1)" })
    );
    await waitFor(() =>
      expect(warnings.getByText("Museum to Garden")).toBeVisible()
    );
    await expect(warnings.getByText("Missing transfer")).toBeVisible();
    await user.keyboard("{Escape}");

    await user.click(
      await canvas.findByRole("button", {
        name: "Add transfer from Museum to Garden"
      })
    );
    const dialog = within(
      await body.findByRole("dialog", {
        name: "Transfer from Museum to Garden"
      })
    );
    await expect(dialog.getByLabelText("Distance (km)")).toHaveValue("");
    const picker = within(dialog.getByRole("group", { name: "Mode" }));
    const walking = picker.getByRole("button", {
      name: "Walking 15 min",
      pressed: true
    });
    const save = dialog.getByRole("button", { name: "Save transfer" });
    const primaryBackground = getComputedStyle(save).backgroundColor;
    await expect(walking).toHaveStyle({ backgroundColor: primaryBackground });
    await expect(picker.getAllByRole("button")).toEqual([
      walking,
      picker.getByRole("button", { name: "Bus 15 min", pressed: false }),
      picker.getByRole("button", { name: "Tram 15 min", pressed: false }),
      picker.getByRole("button", { name: "More", pressed: false })
    ]);
    const minutes = dialog.getByRole("textbox", { name: "Minutes" });
    await expect(minutes).toHaveValue("15");
    await waitFor(() =>
      expect(dialog.getByText("Time between visits")).toBeVisible()
    );
    picker.getByRole("button", { name: "More" }).focus();
    await user.keyboard("{Enter}");
    const menu = within(await body.findByRole("menu", { name: "More" }));
    await expect(menu.getAllByRole("menuitemradio")).toEqual(
      ["Metro", "Car", "Train", "Boat", "Flight"].map((name) =>
        menu.getByRole("menuitemradio", {
          name: `${name} 15 min`,
          checked: false
        })
      )
    );
    await waitFor(() =>
      expect(
        menu.getByRole("menuitemradio", { name: "Metro 15 min" })
      ).toHaveFocus()
    );
    await user.keyboard("{Enter}");
    await expect(minutes).toHaveValue("15");
    await expect(dialog.getByText("Time between visits")).toBeVisible();
    await expect(save).toBeEnabled();
    const more = picker.getByRole("button", { name: "Metro", pressed: true });
    await user.click(more);
    await expect(
      await body.findByRole("menuitemradio", {
        name: "Metro 15 min",
        checked: true
      })
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());
    const tram = picker.getByRole("button", { name: "Tram 15 min" });
    await user.click(tram);
    await user.unhover(tram);
    await expect(tram).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(tram).toHaveStyle({ backgroundColor: primaryBackground })
    );
    await expect(minutes).toHaveValue("15");
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.click(walking);
    await expect(minutes).toHaveValue("15");
    await user.clear(minutes);
    await user.type(minutes, "10");
    await user.type(
      dialog.getByLabelText("Transfer note"),
      "Use the side gate"
    );
    await user.click(save);
    const edit = await canvas.findByRole("button", {
      name: "Edit transfer from Museum to Garden"
    });
    await expect(compositionWrites).toHaveBeenCalledWith({
      steps: [{ mode: "WALKING", minutes: 10 }],
      note: "Use the side gate"
    });
    await expect(edit).toHaveTextContent(/^Walking · 10m$/);
    await expect(canvas.getByText("5m free")).toBeVisible();
    await user.click(edit);
    const reopened = within(
      await body.findByRole("dialog", {
        name: "Transfer from Museum to Garden"
      })
    );
    await expect(
      reopened.getByRole("textbox", { name: "Minutes" })
    ).toHaveValue("10");
    await expect(reopened.getByLabelText("Distance (km)")).toHaveValue("");
    await expect(reopened.getByLabelText("Transfer note")).toHaveValue(
      "Use the side gate"
    );
    await user.type(reopened.getByLabelText("Distance (km)"), "0");
    await user.click(reopened.getByRole("button", { name: "Tram 15 min" }));
    await expect(
      reopened.getByRole("textbox", { name: "Minutes" })
    ).toHaveValue("15");
    await expect(reopened.getByLabelText("Distance (km)")).toHaveValue("0");
    await user.click(reopened.getByRole("button", { name: "Walking 10 min" }));
    await user.click(reopened.getByRole("button", { name: "Save transfer" }));
    await waitFor(() =>
      expect(edit).toHaveTextContent(/^Walking · 10m · 0 km$/)
    );
    await expect(compositionWrites).toHaveBeenLastCalledWith({
      steps: [{ mode: "WALKING", minutes: 10, distanceKm: 0 }],
      note: "Use the side gate"
    });
    await expect(canvas.getByText("5m free")).toBeVisible();
    await user.click(edit);
    const measured = within(
      await body.findByRole("dialog", {
        name: "Transfer from Museum to Garden"
      })
    );
    await expect(measured.getByLabelText("Distance (km)")).toHaveValue("0");
    await user.click(measured.getByRole("button", { name: "Remove transfer" }));
    await expect(
      await canvas.findByRole("button", {
        name: "Add transfer from Museum to Garden"
      })
    ).toHaveTextContent("Missing transfer");
    await expect(canvas.getByText("15m free")).toBeVisible();
  }
};

export const EditsAndReordersTransfersBetweenTwoEntries: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      const [museum] = saved.days[0].entries;
      museum.warnings = ["MISSING_TRANSFER"];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(`${itineraryUrl}/transfers/42/43`, (_schema, request) => {
        const transfer: UpdateItineraryTransferRequest = JSON.parse(
          request.requestBody
        );
        compositionWrites(transfer);
        museum.outgoingTransfer = {
          fromEntryId: 42,
          toEntryId: 43,
          ...transfer
        };
        museum.warnings = [];
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "Add transfer from Museum to Garden"
      })
    );
    const dialog = within(await body.findByRole("dialog"));
    const firstMinutes = dialog.getByRole("textbox", { name: "Minutes" });
    await user.clear(firstMinutes);
    await user.type(firstMinutes, "10");
    const addStep = dialog.getByRole("button", { name: "Add step" });
    await user.click(addStep);

    const second = within(dialog.getByRole("group", { name: "Step 2" }));
    const save = dialog.getByRole("button", { name: "Save transfer" });
    await expect(save).toBeDisabled();
    await user.click(second.getByRole("button", { name: "Bus" }));
    await user.type(second.getByRole("textbox", { name: "Minutes" }), "15");
    await user.type(second.getByLabelText("Distance (km)"), "2.5");
    await user.click(addStep);
    await user.click(dialog.getByRole("button", { name: "Remove step 3" }));
    await user.click(dialog.getByRole("button", { name: "Move step 2 up" }));
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.click(save);

    const edit = await canvas.findByRole("button", {
      name: "Edit transfer from Museum to Garden"
    });
    await expect(edit).toHaveTextContent(/Bus · 15m · 2.5 km.*Walking · 10m/);
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(compositionWrites).toHaveBeenCalledWith({
      steps: [
        { mode: "BUS", minutes: 15, distanceKm: 2.5 },
        { mode: "WALKING", minutes: 10 }
      ]
    });
    await user.click(edit);
    const reopened = within(await body.findByRole("dialog"));
    const first = within(reopened.getByRole("group", { name: "Step 1" }));
    await expect(
      first.getByRole("button", { name: "Bus 15 min" })
    ).toHaveAttribute("aria-pressed", "true");
    await expect(first.getByLabelText("Distance (km)")).toHaveValue("2.5");
    await user.click(reopened.getByRole("button", { name: "Cancel" }));
  }
};

export const SuggestsWalkingFromBoardPinsAndKeepsTransferDrafts: Story = {
  parameters: {
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 5,
        attractionName: "Museum",
        attractionLocation: { latitude: 0, longitude: 0 }
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 6,
        attractionName: "Garden",
        attractionLocation: { latitude: 0, longitude: 0.016 }
      }
    ] satisfies TripAttractionFromServer[],
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "11:30",
        end: "12:00",
        index: 2
      });
      const [museum, garden] = saved.days[0].entries;
      const responses = [
        () =>
          new MirageResponse(
            409,
            {},
            {
              errorCode: "BAD_REQUEST",
              errorMessage:
                "That transfer conflicts with the fixed start of Garden."
            }
          ),
        (transfer: UpdateItineraryTransferRequest) => {
          museum.outgoingTransfer = {
            fromEntryId: 42,
            toEntryId: 43,
            ...transfer
          };
          return new MirageResponse(204);
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(`${itineraryUrl}/transfers/42/43`, (_schema, request) => {
        const transfer: UpdateItineraryTransferRequest = JSON.parse(
          request.requestBody
        );
        compositionWrites(transfer);
        return responses.shift()?.(transfer) ?? new MirageResponse(500);
      });
      server.put(`${itineraryUrl}/transfers/43/44`, (_schema, request) => {
        const transfer: UpdateItineraryTransferRequest = JSON.parse(
          request.requestBody
        );
        compositionWrites(transfer);
        garden.outgoingTransfer = {
          fromEntryId: 43,
          toEntryId: 44,
          ...transfer
        };
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "Add transfer from Museum to Garden"
      })
    );
    const name = "Transfer from Museum to Garden";
    const dialog = within(await body.findByRole("dialog", { name }));
    await expect(
      dialog.getByRole("button", { name: "Walking 24 min", pressed: true })
    ).toBeInTheDocument();
    await expect(
      dialog.getByText("Straight-line walking estimate at 4.5 km/h")
    ).toBeInTheDocument();
    const minutes = dialog.getByRole("textbox", { name: "Minutes" });
    const distance = dialog.getByLabelText("Distance (km)");
    const note = dialog.getByLabelText("Transfer note");
    await expect(minutes).toHaveValue("24");
    await expect(distance).toHaveValue("");
    await user.type(distance, "1.123");
    await user.click(dialog.getByRole("button", { name: "Tram 6 min" }));
    await expect(minutes).toHaveValue("6");
    await user.click(dialog.getByRole("button", { name: "More" }));
    await user.click(
      await body.findByRole("menuitemradio", { name: "Metro 4 min" })
    );
    await expect(minutes).toHaveValue("4");
    await user.click(dialog.getByRole("button", { name: "Metro" }));
    await user.click(
      await body.findByRole("menuitemradio", { name: "Car 5 min" })
    );
    await expect(minutes).toHaveValue("5");
    await user.click(dialog.getByRole("button", { name: "Car" }));
    await user.click(
      await body.findByRole("menuitemradio", { name: "Train 90 min" })
    );
    await expect(minutes).toHaveValue("90");
    await expect(dialog.getByText("Time between visits")).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Bus 8 min" }));
    await expect(minutes).toHaveValue("8");
    await expect(
      dialog.getByText("Straight-line bus estimate at 15 km/h")
    ).toBeVisible();
    await expect(distance).toHaveValue("1.123");
    await user.type(note, "Use the side gate");
    await user.clear(minutes);
    await user.type(minutes, "91");
    await user.keyboard("{Control>}s{/Control}");
    await expect(
      await dialog.findByText(
        "That transfer conflicts with the fixed start of Garden."
      )
    ).toBeInTheDocument();
    await expect(
      dialog.getByRole("button", { name: "Bus 91 min", pressed: true })
    ).toBeInTheDocument();
    await expect(minutes).toHaveValue("91");
    await expect(distance).toHaveValue("1.123");
    await expect(note).toHaveValue("Use the side gate");
    await user.clear(minutes);
    await user.type(minutes, "12");
    await user.click(dialog.getByRole("button", { name: "Save transfer" }));
    const edit = await canvas.findByRole("button", {
      name: "Edit transfer from Museum to Garden"
    });
    await expect(compositionWrites).toHaveBeenNthCalledWith(2, {
      steps: [{ mode: "BUS", minutes: 12, distanceKm: 1.123 }],
      note: "Use the side gate"
    });

    const next = await canvas.findByRole("button", {
      name: "Add transfer from Garden to Luna Cafe"
    });
    const nextName = "Transfer from Garden to Luna Cafe";
    await user.click(next);
    const nextDialog = await body.findByRole("dialog", { name: nextName });
    const newDraft = within(nextDialog);
    await expect(
      newDraft.getByRole("button", { name: "Walking", pressed: true })
    ).toBeInTheDocument();
    await expect(
      newDraft.getByRole("textbox", { name: "Minutes" })
    ).toHaveValue("");
    await expect(
      newDraft.getByRole("button", { name: "Save transfer" })
    ).toBeDisabled();
    await expect(newDraft.getByLabelText("Distance (km)")).toHaveValue("");
    await expect(newDraft.getByLabelText("Transfer note")).toHaveValue("");
    await user.click(newDraft.getByRole("button", { name: "Cancel" }));
    await waitForModalToClose(canvasElement, nextDialog);
    await expect(compositionWrites).toHaveBeenCalledTimes(2);

    await user.click(edit);
    const savedDialog = await body.findByRole("dialog", { name });
    const reopened = within(savedDialog);
    await expect(
      reopened.getByRole("button", { name: "Bus 12 min", pressed: true })
    ).toBeInTheDocument();
    await expect(
      reopened.getByRole("textbox", { name: "Minutes" })
    ).toHaveValue("12");
    await expect(reopened.getByLabelText("Distance (km)")).toHaveValue("1.123");
    await expect(reopened.getByLabelText("Transfer note")).toHaveValue(
      "Use the side gate"
    );
    await user.keyboard("{Escape}");
    await waitForModalToClose(canvasElement, savedDialog);
    await expect(compositionWrites).toHaveBeenCalledTimes(2);

    await user.click(next);
    const zero = within(await body.findByRole("dialog", { name: nextName }));
    await user.type(zero.getByRole("textbox", { name: "Minutes" }), "0");
    zero.getByRole("button", { name: "Save transfer" }).focus();
    await user.keyboard("{Enter}");
    await expect(
      await canvas.findByRole("button", {
        name: "Edit transfer from Garden to Luna Cafe"
      })
    ).toHaveTextContent(/^Walking · 0m$/);
    await expect(compositionWrites).toHaveBeenNthCalledWith(3, {
      steps: [{ mode: "WALKING", minutes: 0 }]
    });
  }
};

const museumToGarden: ItineraryTransferDto = {
  fromEntryId: 42,
  toEntryId: 43,
  steps: [{ mode: "WALKING", minutes: 20 }]
};

export const ReviewsTransfersBeforeSavingAnEarlierStart: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      timingPuts.mockClear();
      const saved = compositionTimeline();
      saved.days[0].entries[0].outgoingTransfer = museumToGarden;
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(`${entryUrl}/start`, (_schema, request) => {
        timingPuts(request.params.entryId, JSON.parse(request.requestBody));
        return new MirageResponse(
          409,
          {},
          {
            errorCode: "RESOURCE_HAS_DEPENDENCIES",
            errorMessage:
              "Review and confirm the transfers this change would remove.",
            transfersToRemove: [
              { transfer: museumToGarden, fromName: "Museum", toName: "Garden" }
            ]
          }
        );
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const clock = await canvas.findByRole("textbox", {
      name: "Start clock for Garden"
    });
    await user.clear(clock);
    await user.type(clock, "04:00{Enter}");
    const cancelled = within(await body.findByRole("alertdialog"));
    await waitFor(() =>
      expect(cancelled.getByText("Museum to Garden")).toBeVisible()
    );
    await user.click(cancelled.getByRole("button", { name: "Cancel" }));
    await expect(clock).toHaveValue("11:00");
    await expect(timingPuts).toHaveBeenCalledTimes(1);
    await expect(timingPuts).toHaveBeenCalledWith("43", { startTime: "04:00" });

    await user.clear(clock);
    await user.type(clock, "04:00{Enter}");
    const confirmation = within(await body.findByRole("alertdialog"));
    server.put(`${entryUrl}/start`, (_schema, request) => {
      timingPuts(request.params.entryId, JSON.parse(request.requestBody));
      const updated = compositionTimeline();
      const [museum, garden] = updated.days[0].entries;
      garden.timing.start = "2099-06-10T04:00+02:00";
      garden.timing.end = "2099-06-10T04:30+02:00";
      updated.days[0].entries = [garden, museum];
      server.get(itineraryUrl, () => updated, { timing: 0 });
      return new MirageResponse(204);
    });
    await user.click(
      confirmation.getByRole("button", { name: "Confirm change" })
    );
    await canvas.findByRole("img", { name: "Timing change saved" });
    await expect(timingPuts).toHaveBeenLastCalledWith("43", {
      startTime: "04:00",
      transfersToRemove: [museumToGarden]
    });
    const garden = canvas.getByRole("listitem", { name: "Garden" });
    const museum = canvas.getByRole("listitem", { name: "Museum" });
    await expect(garden.getBoundingClientRect().top).toBeLessThan(
      museum.getBoundingClientRect().top
    );
    await expect(
      within(garden).getByLabelText("Start clock for Garden")
    ).toHaveValue("04:00");
    await expect(
      within(garden).getByLabelText("End clock for Garden")
    ).toHaveValue("04:30");
    await expect(
      within(museum).getByLabelText("Start clock for Museum")
    ).toHaveValue("09:00");
  }
};

export const ListsOnlyTheTransferToRemoveWhenAddingFromThePool: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      saved.days[0].entries[0].outgoingTransfer = museumToGarden;
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(schedulingUrl, (_schema, request) => {
        compositionWrites(JSON.parse(request.requestBody));
        return new MirageResponse(
          409,
          {},
          {
            errorCode: "RESOURCE_HAS_DEPENDENCIES",
            errorMessage:
              "Review and confirm the transfers this change would remove.",
            transfersToRemove: [
              { transfer: museumToGarden, fromName: "Museum", toName: "Garden" }
            ]
          }
        );
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const drag = await canvas.findByRole("article", { name: "Luna Cafe" });
    const gap = canvas.getByText("1h 10m free");
    dropItineraryItem(drag, gap);
    const first = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    await user.click(first.getByRole("button", { name: "Add to day" }));
    const cancelled = within(await body.findByRole("alertdialog"));
    await waitFor(() =>
      expect(cancelled.getByText("Museum to Garden")).toBeVisible()
    );
    await user.click(cancelled.getByRole("button", { name: "Cancel" }));
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(gap).toBeVisible();

    dropItineraryItem(drag, gap);
    const second = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    await expect(second.getByLabelText("Start clock")).toHaveValue("09:30");
    await user.click(second.getByRole("button", { name: "Add to day" }));
    const confirmation = within(await body.findByRole("alertdialog"));
    const schedule = {
      attractionId: 8,
      date: "2099-06-10",
      startTime: "09:30"
    };
    await expect(compositionWrites).toHaveBeenLastCalledWith(schedule);

    server.post(schedulingUrl, (_schema, request) => {
      compositionWrites(JSON.parse(request.requestBody));
      const scheduled = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "09:30",
        end: "10:00",
        index: 1
      });
      server.get(itineraryUrl, () => scheduled, { timing: 0 });
      return new MirageResponse(204);
    });
    await user.click(
      confirmation.getByRole("button", { name: "Confirm and add to day" })
    );
    await expectLunaCafeScheduled(canvas, "09:30");
    await expect(compositionWrites).toHaveBeenLastCalledWith({
      ...schedule,
      transfersToRemove: [museumToGarden]
    });
  }
};

export const PoolDropCollectsMissingDurationAndKeepsTheEditedClock: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      let saved = compositionTimeline();
      saved.unscheduledAttractions[0].visitDuration = undefined;
      const scheduled = timelineWithScheduledLunaCafe(saved, {
        start: "08:00",
        end: "08:30",
        index: 0
      });
      scheduled.days[0].entries[0].visitDuration = {
        minMinutes: 30,
        maxMinutes: 30
      };
      server.get(itineraryUrl, () => saved);
      server.post(schedulingUrl, (_schema, request) => {
        compositionWrites(JSON.parse(request.requestBody));
        saved = scheduled;
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const drag = await canvas.findByRole("article", { name: "Luna Cafe" });
    const gap = canvas.getByText("1h 30m free");
    dropItineraryItem(drag, gap);
    const firstDraft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    await expect(firstDraft.getByLabelText("Start clock")).toHaveFocus();
    await expect(firstDraft.getByLabelText("Visit duration")).toHaveValue("");
    await user.click(firstDraft.getByRole("button", { name: "Cancel" }));
    await expect(
      canvas.queryByRole("form", { name: "Add Luna Cafe" })
    ).not.toBeInTheDocument();
    await expect(compositionWrites).not.toHaveBeenCalled();

    dropItineraryItem(drag, gap);
    const draft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    const duration = draft.getByLabelText("Visit duration");
    await user.type(duration, "1-2h");
    await expect(draft.getByText("Planned length: 120 min")).toBeVisible();
    await user.clear(duration);
    await user.type(duration, "3-2h");
    const clock = draft.getByLabelText("Start clock");
    await user.click(clock);
    fireEvent.change(clock, { target: { value: "08:00" } });
    await expect(
      draft.getByRole("button", { name: "Add to day" })
    ).toBeDisabled();
    await expect(duration).toHaveValue("3-2h");
    await user.clear(duration);
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.type(duration, "0,5h");
    await user.click(draft.getByRole("button", { name: "Add to day" }));
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenNthCalledWith(1, {
        attractionId: 8,
        date: "2099-06-10",
        startTime: "08:00",
        visitDuration: { minMinutes: 30, maxMinutes: 30 }
      })
    );
    await expectLunaCafeScheduled(canvas, "08:00");
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
  }
};

function alternativeLine(list: HTMLElement): SVGPathElement {
  const line = list.parentElement?.querySelector<SVGPathElement>(
    ":scope > svg > path"
  );
  expect(line).toBeInTheDocument();
  return line!;
}

export const OpenAlternativeSpansTheConcurrentMainStops: Story = {
  parameters: {
    savedAttractions: [
      ...SAVED_ATTRACTIONS,
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 8,
        attractionName: "Luna Cafe",
        attractionCategory: "EATERY",
        attractionGroup: "SECONDARY",
        mustVisit: false
      }
    ],
    configureTripServer: (server: Server) => {
      const saved = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "09:00",
        end: "11:15",
        index: 2
      });
      const cafe = saved.days[0].entries[2];
      cafe.alternativeId = 7;
      cafe.alternativeOriginator = true;
      saved.alternatives = [
        {
          alternativeId: 7,
          periodStart: cafe.timing.start,
          periodEnd: cafe.timing.end
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const path = await canvas.findByRole("list", { name: "Alternative path" });
    const rail = alternativeLine(path).getBoundingClientRect();
    const cafeMark = within(path)
      .getByTitle("Drag Luna Cafe")
      .getBoundingClientRect();
    const museum = canvas.getByRole("listitem", { name: "Museum" });
    const garden = canvas.getByRole("listitem", { name: "Garden" });
    await expect(rail.left).toBeCloseTo(cafeMark.left + cafeMark.width / 2);
    await expect(rail.width).toBe(0);
    await expect(rail.top).toBeLessThan(museum.getBoundingClientRect().top);
    await expect(rail.bottom).toBeGreaterThan(
      garden.getBoundingClientRect().bottom
    );

    await user.click(canvas.getByRole("button", { name: "Plan" }));
    const day = await canvas.findByRole("link", {
      name: "In itinerary \u00b7 Day 1"
    });
    await user.hover(day);
    await expect(
      await overlay(canvasElement).findByRole("tooltip")
    ).toHaveTextContent(/09:00.*Alternative path/);
  }
};

export const EditsAnOpenAlternativeBoundaryTransfer: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "10:00",
        end: "11:15",
        index: 2
      });
      const cafe = saved.days[0].entries[2];
      cafe.alternativeId = 7;
      cafe.alternativeOriginator = true;
      const path = {
        alternativeId: 7,
        periodStart: cafe.timing.start,
        periodEnd: cafe.timing.end,
        split: { entryId: 42, position: "AFTER" as const }
      };
      saved.alternatives = [path];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${itineraryUrl}/alternatives/7/transfers/OUTGOING`,
        (_schema, request) => {
          const transfer: UpdateItineraryBoundaryTransferRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(transfer);
          saved.alternatives = [
            {
              ...path,
              periodEnd: "2099-06-10T11:25+02:00",
              outgoingTransfer: transfer
            }
          ];
          return new MirageResponse(204);
        }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const path = within(
      await canvas.findByRole("list", { name: "Alternative path" })
    );
    const body = overlay(canvasElement);
    await user.click(
      path.getByRole("button", {
        name: "Add incoming transfer before Luna Cafe"
      })
    );
    const incoming = await body.findByRole("dialog", {
      name: "Incoming transfer before Luna Cafe"
    });
    const connected = within(incoming);
    await expect(
      connected.getByRole("button", { name: "Walking 30 min", pressed: true })
    ).toBeInTheDocument();
    await expect(
      connected.getByText("Time between visits")
    ).toBeInTheDocument();
    await user.click(connected.getByRole("button", { name: "Cancel" }));
    await waitForModalToClose(canvasElement, incoming);
    await expect(compositionWrites).not.toHaveBeenCalled();

    await user.click(
      await path.findByRole("button", {
        name: "Add outgoing transfer after Luna Cafe"
      })
    );

    const dialog = await body.findByRole("dialog", {
      name: "Outgoing transfer after Luna Cafe"
    });
    const form = within(dialog);
    await expect(
      form.getByRole("button", { name: "Walking", pressed: true })
    ).toBeInTheDocument();
    await expect(form.getByRole("textbox", { name: "Minutes" })).toHaveValue(
      ""
    );
    await user.click(form.getByRole("button", { name: "Bus" }));
    await user.type(form.getByRole("textbox", { name: /^Minutes/ }), "10");
    await user.type(form.getByLabelText("Distance (km)"), "1.25");
    await user.type(form.getByLabelText("Transfer note"), "Via the square");
    await user.click(form.getByRole("button", { name: "Save transfer" }));
    await waitForModalToClose(canvasElement, dialog);
    await expect(compositionWrites).toHaveBeenCalledOnce();
    await expect(compositionWrites).toHaveBeenCalledWith({
      mode: "BUS",
      minutes: 10,
      distanceKm: 1.25,
      note: "Via the square"
    });
    const transfer = await path.findByRole("button", {
      name: "Edit outgoing transfer after Luna Cafe"
    });
    await expect(transfer).toHaveTextContent("Bus · 10m · 1.25 km");
    await user.click(transfer);
    const reopened = within(
      await body.findByRole("dialog", {
        name: "Outgoing transfer after Luna Cafe"
      })
    );
    await expect(
      reopened.getByRole("button", { name: "Bus 10 min", pressed: true })
    ).toBeInTheDocument();
    await expect(reopened.getByLabelText("Transfer note")).toHaveValue(
      "Via the square"
    );
  }
};

export const MovesIntoTheNextDateOfAnAlternative: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      let saved = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "23:30",
        end: "23:59",
        index: 2
      });
      const [museum, garden, cafe] = saved.days[0].entries;
      cafe.timing.end = "2099-06-11T11:00+02:00";
      cafe.alternativeId = 7;
      garden.fixedStart = false;
      const alternative = {
        alternativeId: 7,
        periodStart: cafe.timing.start,
        periodEnd: cafe.timing.end
      };
      saved.alternatives = [alternative];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(`${itineraryUrl}/entries/43/position`, (_schema, request) => {
        compositionWrites(JSON.parse(request.requestBody));
        const moved = {
          ...garden,
          alternativeId: 7,
          timing: {
            zone: "Europe/Rome",
            start: "2099-06-11T11:00+02:00",
            end: "2099-06-11T11:30+02:00"
          }
        };
        const [first, second, ...rest] = saved.days;
        saved = {
          ...saved,
          days: [
            { ...first, entries: [museum, cafe] },
            { ...second, entries: [moved] },
            ...rest
          ],
          alternatives: [{ ...alternative, periodEnd: moved.timing.end }]
        };
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Actions for Garden" })
    );
    const body = overlay(canvasElement);
    await user.click(
      await body.findByRole("menuitem", { name: "Move to day..." })
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Move Garden to day" })
    );
    await user.selectOptions(dialog.getByLabelText("Day"), "2099-06-11");
    await user.selectOptions(dialog.getByLabelText("Path"), "7");
    await user.click(dialog.getByRole("button", { name: "Move entry" }));
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenCalledWith({
        date: "2099-06-11",
        alternativeId: 7
      })
    );
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    const secondDay = within(
      await canvas.findByRole("article", { name: /Jun 11, 2099/ })
    );
    const path = within(
      await secondDay.findByRole("list", { name: "Alternative path" })
    );
    await expect(path.getByRole("listitem", { name: "Garden" })).toBeVisible();
    await expect(
      path.getByRole("button", {
        name: "Add transfer from Luna Cafe to Garden"
      })
    ).toBeVisible();
    await expect(
      path.queryByRole("button", {
        name: "Add incoming transfer before Garden"
      })
    ).not.toBeInTheDocument();
    await expect(
      path.getByRole("button", { name: "Add outgoing transfer after Garden" })
    ).toBeVisible();
  }
};

export const DropsOntoAnAlternativeContinuingIntoAnEmptyDay: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "470px", maxWidth: "100%" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = compositionTimeline();
      const garden = saved.days[0].entries[1];
      garden.alternativeId = 7;
      garden.timing.start = "2099-06-10T23:30+02:00";
      garden.timing.end = "2099-06-11T00:10+02:00";
      saved.alternatives = [
        {
          alternativeId: 7,
          periodStart: garden.timing.start,
          periodEnd: garden.timing.end
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const cafe = await canvas.findByRole("article", { name: "Luna Cafe" });
    const nextDay = (): Promise<HTMLElement> =>
      canvas.findByRole("article", { name: /Jun 11, 2099/ }, { timeout: 4000 });
    await dropItineraryItemOnNextDay(
      cafe,
      canvas.getByRole("button", { name: "Next day" }),
      async () =>
        within(await nextDay()).findByText("Alternative with Garden continues")
    );
    await expect(
      await within(await nextDay()).findByLabelText("Start clock")
    ).toHaveValue("00:10");
  }
};

export const AddsAMealBeforeTheFirstAlternativeEntry: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      itemWrites.mockClear();
      const original = timelineWithScheduledLunaCafe(compositionTimeline(), {
        start: "10:20",
        end: "10:50",
        index: 2
      });
      const cafe = original.days[0].entries[2];
      cafe.alternativeId = 7;
      cafe.alternativeOriginator = true;
      cafe.fixedStart = true;
      const alternative = {
        alternativeId: 7,
        periodStart: cafe.timing.start,
        periodEnd: cafe.timing.end,
        reunionEntryId: 43
      };
      let saved: GetItineraryResponse = {
        ...original,
        alternatives: [alternative]
      };
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(`${itineraryUrl}/items`, (_schema, request) => {
        const intent: AddItineraryItemRequest = JSON.parse(request.requestBody);
        itemWrites(intent);
        const breakfast: ItineraryEntry = {
          entryId: 55,
          kind: "MEAL",
          name: "Breakfast",
          fixedStart: false,
          alternativeId: 7,
          warnings: [],
          timing: {
            start: "2099-06-10T09:50+02:00",
            end: "2099-06-10T10:20+02:00",
            zone: "Europe/Rome"
          }
        };
        const [firstDay, ...rest] = original.days;
        saved = {
          ...original,
          alternatives: [
            { ...alternative, periodStart: breakfast.timing.start }
          ],
          days: [
            {
              ...firstDay,
              entries: [...firstDay.entries.slice(0, 2), breakfast, cafe]
            },
            ...rest
          ]
        };
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "Add item before Luna Cafe on the alternative"
      })
    );
    await user.click(await body.findByRole("menuitem", { name: "Meal..." }));
    const surface = await body.findByRole("dialog", { name: "Add meal" });
    const dialog = within(surface);
    await waitFor(() =>
      expect(dialog.getByText(/Ends at 10:20/)).toBeVisible()
    );
    await expect(
      dialog.queryByLabelText(/^Start clock/)
    ).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Add item" }));
    await waitForModalToClose(canvasElement, surface);
    const alternative = within(
      await canvas.findByRole("list", { name: "Alternative path" })
    );
    await expect(
      await alternative.findByRole("listitem", { name: "Breakfast" })
    ).toBeVisible();
    await expect(
      alternative.getByRole("textbox", { name: "Start clock for Luna Cafe" })
    ).toHaveValue("10:20");
    await expect(itemWrites).toHaveBeenCalledTimes(1);
    await expect(itemWrites).toHaveBeenCalledWith({
      date: "2099-06-10",
      beforeEntryId: 44,
      kind: "MEAL",
      item: { name: "Breakfast", plannedMinutes: 30, fixedStart: false }
    });
  }
};

export const ApprovesAnAlternativeFromAnOverlappingDraft: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      let saved = compositionTimeline();
      const withCafe = timelineWithScheduledLunaCafe(saved, {
        start: "09:15",
        end: "09:45",
        index: saved.days[0].entries.length
      });
      const [cafe] = withCafe.days[0].entries.splice(-1, 1);
      withCafe.days[0].entries.push({
        ...cafe,
        alternativeId: 7,
        alternativeOriginator: true
      });
      withCafe.alternatives = [
        {
          alternativeId: 7,
          periodStart: cafe.timing.start,
          periodEnd: cafe.timing.end,
          split: { entryId: 42, position: "DURING" },
          reunionEntryId: 43
        }
      ];
      const withGardenOnAlternative = structuredClone(withCafe);
      const [garden] = withGardenOnAlternative.days[0].entries.splice(1, 1);
      withGardenOnAlternative.days[0].entries.push({
        ...garden,
        alternativeId: 7
      });
      withGardenOnAlternative.alternatives = [
        {
          alternativeId: 7,
          periodStart: cafe.timing.start,
          periodEnd: garden.timing.end,
          split: { entryId: 42, position: "DURING" }
        }
      ];
      const confirmationResponses = new Map([
        [
          "create-alternative",
          () => {
            saved = withCafe;
            return new MirageResponse(204);
          }
        ]
      ]);
      const moveResponses = new Map([
        [7, withGardenOnAlternative],
        [undefined, withCafe]
      ]);
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        schedulingUrl,
        (_schema, request) => {
          const confirmation =
            request.requestHeaders["x-itinerary-zone-review"];
          compositionWrites(confirmation);
          return (
            confirmationResponses.get(confirmation)?.() ??
            new MirageResponse(
              409,
              {},
              {
                errorCode: "RESOURCE_HAS_DEPENDENCIES",
                errorMessage: "Confirm the new alternative path before saving.",
                alternativePreview: {
                  name: "Luna Cafe",
                  timing: {
                    zone: "Europe/Rome",
                    start: "2099-06-10T09:15+02:00",
                    end: "2099-06-10T09:45+02:00"
                  },
                  transfersToRemove: []
                }
              }
            )
          );
        },
        { timing: 0 }
      );
      server.put(
        `${itineraryUrl}/entries/43/position`,
        (_schema, request) => {
          const position: MoveItineraryEntryRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(position);
          saved = moveResponses.get(position.alternativeId) ?? saved;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    dropItineraryItem(
      await canvas.findByRole("article", { name: "Luna Cafe" }),
      canvas.getByText("1h 30m free")
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    fireEvent.change(draft.getByLabelText("Start clock"), {
      target: { value: "09:15" }
    });
    await user.tab();

    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Add alternative path?"
      })
    );
    await waitFor(() =>
      expect(dialog.getByText(/Luna Cafe.*09:15/)).toBeVisible()
    );
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await user.click(dialog.getByRole("button", { name: "Add alternative" }));

    const alternativeList = await canvas.findByRole("list", {
      name: "Alternative path"
    });
    const alternative = within(alternativeList);
    const cafe = alternative.getByRole("listitem", { name: "Luna Cafe" });
    await expect(cafe).toBeVisible();
    await expect(cafe).toHaveStyle({ listStyleType: "none" });
    const main = within(canvas.getByRole("list", { name: "Main path" }));
    await expect(main.getByRole("listitem", { name: "Museum" })).toHaveStyle({
      listStyleType: "none"
    });
    await expect(
      main.queryByRole("listitem", { name: "Luna Cafe" })
    ).not.toBeInTheDocument();

    const line = alternativeLine(alternativeList);
    const svgLeft = line.ownerSVGElement!.getBoundingClientRect().left;
    const museumMark = main.getByTitle("Drag Museum").getBoundingClientRect();
    const cafeMark = alternative
      .getByTitle("Drag Luna Cafe")
      .getBoundingClientRect();
    const mainX = museumMark.left + museumMark.width / 2 - svgLeft;
    const laneX = cafeMark.left + cafeMark.width / 2 - svgLeft;
    const length = line.getTotalLength();
    await expect(line.getBoundingClientRect().top).toBeGreaterThan(
      museumMark.bottom
    );
    await expect(laneX - mainX).toBeCloseTo(14);
    await expect(line.getPointAtLength(0).x).toBeCloseTo(mainX);
    await expect(line.getPointAtLength(24).x).toBeCloseTo(laneX);
    await expect(line.getPointAtLength(length - 24).x).toBeCloseTo(laneX);
    await expect(line.getPointAtLength(length).x).toBeCloseTo(mainX);
    await expect(compositionWrites).toHaveBeenNthCalledWith(
      2,
      "create-alternative"
    );

    await user.click(main.getByRole("button", { name: "Actions for Garden" }));
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: "Move to day..."
      })
    );
    const move = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Move Garden to day"
      })
    );
    await user.selectOptions(move.getByLabelText("Day"), "2099-06-10");
    await user.selectOptions(move.getByLabelText("Path"), "7");
    await user.click(move.getByRole("button", { name: "Move entry" }));
    const garden = within(
      await alternative.findByRole("listitem", { name: "Garden" })
    );
    await expect(
      garden.getByRole("button", { name: "Fixed start for Garden" })
    ).toHaveAttribute("aria-pressed", "true");
    const openLine = alternativeLine(alternativeList);
    await expect(
      openLine.getPointAtLength(openLine.getTotalLength()).x
    ).toBeCloseTo(laneX);
    await expect(compositionWrites).toHaveBeenNthCalledWith(3, {
      date: "2099-06-10",
      alternativeId: 7
    });

    dropItineraryItem(
      garden.getByRole("group"),
      main.getByRole("button", { name: "Add item after Museum" })
    );
    await expect(
      await main.findByRole("listitem", { name: "Garden" })
    ).toBeVisible();
    await expect(
      alternative.queryByRole("listitem", { name: "Garden" })
    ).not.toBeInTheDocument();
    await expect(compositionWrites).toHaveBeenNthCalledWith(4, {
      date: "2099-06-10"
    });
  }
};

export const PoolDropKeepsAnOverlapDraftAndBlursTheCorrectedClock: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      let saved = compositionTimeline();
      const scheduled = timelineWithScheduledLunaCafe(saved, {
        start: "08:00",
        end: "08:30",
        index: 0
      });
      const rejected = new MirageResponse(
        400,
        {},
        {
          errorCode: "BAD_REQUEST",
          errorMessage: "The chosen time overlaps another itinerary entry."
        }
      );
      const responses = new Map([
        ["09:15", () => rejected],
        [
          "08:00",
          () => {
            saved = scheduled;
            return new MirageResponse(204);
          }
        ]
      ]);
      server.get(itineraryUrl, () => saved);
      server.post(schedulingUrl, (_schema, request) => {
        const body: { startTime: string } = JSON.parse(request.requestBody);
        compositionWrites(body.startTime);
        return responses.get(body.startTime)?.() ?? new MirageResponse(500);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    dropItineraryItem(
      await canvas.findByRole("article", { name: "Luna Cafe" }),
      canvas.getByText("1h 30m free")
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    const clock = draft.getByLabelText("Start clock");
    await expect(clock).toHaveFocus();
    fireEvent.change(clock, { target: { value: "09:15" } });
    await user.tab();
    await expect(
      await draft.findByText(
        "The chosen time overlaps another itinerary entry."
      )
    ).toBeVisible();
    await expect(clock).toHaveValue("09:15");
    await expect(
      canvas.getByRole("textbox", { name: "Start clock for Museum" })
    ).toHaveValue("09:00");
    await user.click(clock);
    fireEvent.change(clock, { target: { value: "08:00" } });
    await user.tab();
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenNthCalledWith(2, "08:00")
    );
    await expect(compositionWrites).toHaveBeenNthCalledWith(1, "09:15");
    await expectLunaCafeScheduled(canvas, "08:00");
  }
};

export const ReordersByKeyboardAndDragsToAnotherDayWithFocus: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      const [museum, garden] = saved.days[0].entries;
      const reordered = {
        ...museum,
        timing: {
          ...museum.timing,
          start: "2099-06-10T11:30+02:00",
          end: "2099-06-10T12:00+02:00"
        }
      };
      const updates = {
        "2099-06-10": [[garden, reordered], []],
        "2099-06-11": [
          [garden],
          [
            {
              ...museum,
              timing: {
                ...museum.timing,
                start: "2099-06-11T11:30+02:00",
                end: "2099-06-11T12:00+02:00"
              }
            }
          ]
        ]
      };
      server.get(itineraryUrl, () => saved);
      server.put(`${entryUrl}/position`, (_schema, request) => {
        const body: { date: keyof typeof updates; beforeEntryId?: number } =
          JSON.parse(request.requestBody);
        compositionWrites(request.params.entryId, body);
        [saved.days[0].entries, saved.days[1].entries] = updates[body.date];
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const menu = await canvas.findByRole("button", {
      name: "Actions for Museum"
    });
    menu.focus();
    await user.keyboard("{Enter}");
    const choices = overlay(canvasElement);
    const moveDown = await choices.findByRole("menuitem", {
      name: "Move down"
    });
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(moveDown).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenNthCalledWith(1, "42", {
        date: "2099-06-10"
      })
    );
    const museum = await canvas.findByRole("listitem", { name: "Museum" });
    await waitFor(() => expect(museum).toHaveFocus());
    const day = canvas.getByRole("article", { name: /Jun 10, 2099/ });
    await expect(
      within(day).getAllByRole("listitem", { name: /Garden|Museum/ })
    ).toEqual([within(day).getByRole("listitem", { name: "Garden" }), museum]);

    await dropItineraryItemOnNextDay(
      canvas.getByTitle("Drag Museum"),
      canvas.getByRole("button", { name: "Next day" }),
      () =>
        canvas.findByRole(
          "article",
          { name: /Jun 11, 2099/ },
          { timeout: 4000 }
        )
    );
    await waitFor(() =>
      expect(compositionWrites).toHaveBeenNthCalledWith(2, "42", {
        date: "2099-06-11"
      })
    );
    const moved = await canvas.findByRole("listitem", { name: "Museum" });
    await waitFor(() => expect(moved).toHaveFocus());
    await expect(
      await canvas.findByText(/Museum moved to .*Jun 11, 2099/)
    ).toHaveAttribute("role", "status");
  }
};

export const MenuAndDragReportTheSameMoveConflict: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "470px", maxWidth: "100%" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      const [, garden] = saved.days[0].entries;
      saved.days[0].entries = saved.days[0].entries.slice(0, 1);
      saved.days[1].entries = [
        {
          ...garden,
          timing: {
            zone: "Europe/Rome",
            start: "2099-06-11T11:00+02:00",
            end: "2099-06-11T11:30+02:00"
          }
        }
      ];
      server.get(itineraryUrl, () => saved);
      server.put(`${entryUrl}/position`, (_schema, request) => {
        compositionWrites(
          request.params.entryId,
          JSON.parse(request.requestBody)
        );
        return new MirageResponse(
          400,
          {},
          {
            errorCode: "BAD_REQUEST",
            errorMessage:
              "The move conflicts with the fixed start of Garden. Choose another position or day."
          }
        );
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Actions for Museum" })
    );
    const body = overlay(canvasElement);
    await user.click(
      await body.findByRole("menuitem", { name: "Move to day..." })
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Move Museum to day" })
    );
    await user.selectOptions(dialog.getByLabelText("Position"), "43");
    const unsavedMove = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(unsavedMove);
    await expect(unsavedMove.defaultPrevented).toBe(true);
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Move entry" }));
    const conflict =
      "The move conflicts with the fixed start of Garden. Choose another position or day.";
    await expect(await canvas.findByText(conflict)).toBeVisible();
    const request = { date: "2099-06-11", beforeEntryId: 43 };
    await expect(compositionWrites).toHaveBeenNthCalledWith(1, "42", request);

    await user.click(canvas.getByRole("button", { name: "Dismiss" }));
    await dropItineraryItemOnNextDay(
      canvas.getByTitle("Drag Museum"),
      canvas.getByRole("button", { name: "Next day" }),
      () => canvas.findByRole("listitem", { name: "Garden" }, { timeout: 4000 })
    );
    await expect(await canvas.findByText(conflict)).toBeVisible();
    await expect(compositionWrites).toHaveBeenNthCalledWith(2, "42", request);
    const source = within(
      canvas.getByRole("article", { name: /Jun 10, 2099/ })
    );
    const museum = source.getByRole("listitem", { name: "Museum" });
    await expect(museum).toBeVisible();
    await waitFor(() => expect(museum).toHaveFocus());
  }
};

export const CancelsRemovalThenFindsTheSavedRemovalAfterALostResponse: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      server.get(itineraryUrl, () => saved);
      server.delete(entryUrl, (_schema, request) => {
        compositionWrites(request.params.entryId);
        saved.days[0].entries = [];
        saved.unscheduledAttractions = [
          {
            attractionId: 5,
            attractionGroup: "PRIMARY",
            category: "ART_MUSEUM",
            infoFrom: "Lonely Planet",
            mustVisit: true,
            name: "Museum",
            place: "Rome"
          }
        ];
        saved.checkState = "CHANGED_SINCE_LAST_CHECK";
        saved.changeNotices = [
          { subject: "Museum", date: "2099-06-10", reasons: ["ENTRY_REMOVED"] }
        ];
        return new MirageResponse(500);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const parent = overlay(canvasElement);
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const menu = await canvas.findByRole("button", {
      name: "Actions for Museum"
    });
    await user.click(menu);
    await user.click(
      await parent.findByRole("menuitem", { name: "Remove from itinerary" })
    );
    const cancelled = await parent.findByRole("dialog", {
      name: "Remove Museum?"
    });
    await user.click(within(cancelled).getByRole("button", { name: "Cancel" }));
    await waitForModalToClose(canvasElement, cancelled);
    await expect(compositionWrites).not.toHaveBeenCalled();
    dropItineraryItem(
      canvas.getByTitle("Drag Museum"),
      canvas.getByRole("region", { name: "Unscheduled attractions" })
    );
    const confirmed = await parent.findByRole("dialog", {
      name: "Remove Museum?"
    });
    await user.click(
      within(confirmed).getByRole("button", { name: "Remove entry" })
    );

    await user.click(
      await canvas.findByRole("button", { name: "Inspect saved itinerary" })
    );
    await expect(
      await canvas.findByText("Museum removed from the itinerary.")
    ).toHaveAttribute("role", "status");
    await waitFor(() =>
      expect(canvas.getByRole("article", { name: "Museum" })).toBeVisible()
    );
    await expect(compositionWrites).toHaveBeenNthCalledWith(1, "42");
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(
      canvas.queryByRole("listitem", { name: "Museum" })
    ).not.toBeInTheDocument();
    await user.click(
      await canvas.findByRole("button", { name: /1 change to check/ })
    );
    const changes = within(
      await parent.findByRole("dialog", { name: "Itinerary check details" })
    );
    await waitFor(() => expect(changes.getByText("Museum")).toBeVisible());
    await expect(changes.getByText("Removed from the itinerary")).toBeVisible();
    await expect(
      changes.getByRole("button", { name: "Go to day" })
    ).toBeVisible();
    await expect(
      changes.queryByRole("button", { name: "Go to entry" })
    ).not.toBeInTheDocument();
  }
};

export const ChoosesBetweenRepeatedStartsBeforeMoving: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = savedTimeline(
        "2099-06-10T02:00+02:00",
        "2099-06-10T02:30+02:00"
      );
      server.get(itineraryUrl, () => saved);
      const chosenOccurrences = new Map([
        [
          "+01:00",
          () => {
            const [museum] = saved.days[0].entries.splice(0);
            saved.days[1].entries = [
              {
                ...museum,
                timing: {
                  zone: "Europe/Rome",
                  start: "2099-06-11T02:00+01:00",
                  end: "2099-06-11T02:30+01:00",
                  repeatedStart: true,
                  repeatedEnd: true
                }
              }
            ];
            return new MirageResponse(204);
          }
        ]
      ]);
      const requireChoice = (): MirageResponse =>
        new MirageResponse(
          400,
          {},
          {
            errorCode: "BAD_REQUEST",
            errorMessage:
              "This start clock occurs twice. Choose which occurrence to use.",
            moveStartChoices: { offsets: ["+02:00", "+01:00"] }
          }
        );
      server.put(`${entryUrl}/position`, (_schema, request) => {
        const body: { date: string; startOffset?: string } = JSON.parse(
          request.requestBody
        );
        compositionWrites(body);
        return (
          chosenOccurrences.get(body.startOffset ?? "") ?? requireChoice
        )();
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Actions for Museum" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move to day..." })
    );
    const move = within(
      await body.findByRole("dialog", { name: "Move Museum to day" })
    );
    await user.click(move.getByRole("button", { name: "Move entry" }));

    const choice = within(
      await body.findByRole("dialog", { name: "Choose a start for Museum" })
    );
    await expect(compositionWrites).toHaveBeenNthCalledWith(1, {
      date: "2099-06-11"
    });
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(
      choice.getByRole("button", { name: "02:00 UTC+02:00" })
    ).toBeEnabled();
    await user.click(choice.getByRole("button", { name: "02:00 UTC+01:00" }));
    const destination = within(
      await canvas.findByRole("article", { name: /Jun 11, 2099/ })
    );
    const museum = within(
      await destination.findByRole("listitem", { name: "Museum" })
    );
    await expect(museum.getAllByText("UTC+01:00")[0]).toBeVisible();
    await expect(compositionWrites).toHaveBeenNthCalledWith(2, {
      date: "2099-06-11",
      startOffset: "+01:00"
    });
  }
};

export const LocksAndUnlocksTheStartFromTheKeyboard: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      timingPuts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      const day = saved.days[0];
      const [museum] = day.entries;
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/fixed-start`,
        (_schema, request) => {
          const body: { fixedStart: boolean } = JSON.parse(request.requestBody);
          timingPuts(request.params.entryId, body);
          museum.fixedStart = body.fixedStart;
          saved.checkState = "CHANGED_SINCE_LAST_CHECK";
          saved.changeNotices = [
            {
              entryId: museum.entryId,
              subject: museum.name,
              date: day.date,
              reasons: ["FIXED_START_CHANGED"]
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const museum = within(
      await canvas.findByRole("listitem", { name: "Museum" })
    );
    const start = museum.getByRole("textbox", {
      name: "Start clock for Museum"
    });
    const end = museum.getByRole("textbox", { name: "End clock for Museum" });
    const lock = museum.getByRole("button", { name: "Lock start for Museum" });
    await expect(lock).toHaveAttribute("aria-pressed", "false");
    await expect(lock).toHaveTextContent("Lock");
    await user.click(end);
    await user.tab();
    await expect(lock).toHaveFocus();
    await user.keyboard(" ");

    await waitFor(() => expect(lock).toHaveAttribute("aria-pressed", "true"));
    await expect(lock).toHaveTextContent("Fixed");
    await expect(lock).toHaveAccessibleName("Fixed start for Museum");
    await expect(start).toHaveValue("09:00");
    await expect(end).toHaveValue("09:30");
    const firstConfirmation = await museum.findByRole("img", {
      name: "Timing change saved"
    });
    await expect(museum.getByRole("status")).toHaveTextContent(
      "Museum. Start locked: Open \u2192 Fixed"
    );

    await waitFor(() =>
      expect(lock).not.toHaveAttribute("aria-disabled", "true")
    );
    await expect(lock).toHaveFocus();
    // Separate the two expiry windows so a stale timer would be observable.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await expect(firstConfirmation).toBeVisible();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(lock).toHaveAttribute("aria-pressed", "false"));
    await expect(lock).toHaveTextContent("Lock");
    await expect(lock).toHaveAccessibleName("Lock start for Museum");
    await expect(start).toHaveValue("09:00");
    await expect(end).toHaveValue("09:30");
    const secondConfirmation = await museum.findByRole("img", {
      name: "Timing change saved"
    });
    const unlockedAt = performance.now();
    await expect(museum.getByRole("status")).toHaveTextContent(
      "Museum. Start unlocked: Fixed \u2192 Open"
    );
    await expect(timingPuts).toHaveBeenCalledTimes(2);
    await expect(timingPuts).toHaveBeenNthCalledWith(1, "42", {
      fixedStart: true
    });
    await expect(timingPuts).toHaveBeenNthCalledWith(2, "42", {
      fixedStart: false
    });

    await user.tab();
    await expect(museum.getByRole("button", { name: "Museum" })).toHaveFocus();
    await user.click(canvas.getByRole("button", { name: /1 change to check/ }));
    const changes = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Itinerary check details"
      })
    );
    await waitFor(() =>
      expect(changes.getByText("Start lock changed")).toBeVisible()
    );
    await waitFor(() => expect(secondConfirmation).not.toBeInTheDocument(), {
      timeout: 6300
    });
    await expect(performance.now() - unlockedAt).toBeGreaterThan(5750);
  }
};

const clockFeedbackStory = (viewport: "desktop" | "phone"): Story => ({
  globals: { viewport: { value: viewport, isRotated: false } },
  parameters: {
    viewport: {
      options: {
        desktop: {
          name: "Desktop",
          styles: { width: "1280px", height: "800px" }
        },
        phone: {
          name: "Narrow phone",
          styles: { width: "360px", height: "800px" }
        }
      }
    },
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = compositionTimeline();
      const [museum, garden] = saved.days[0].entries;
      museum.timing.end = "2099-06-10T10:30+02:00";
      garden.fixedStart = false;
      garden.timing.start = "2099-06-10T10:30+02:00";
      garden.timing.end = "2099-06-10T11:00+02:00";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/start`,
        () => {
          museum.timing.start = "2099-06-10T09:10+02:00";
          museum.timing.end = "2099-06-10T10:40+02:00";
          garden.timing.start = "2099-06-10T10:40+02:00";
          garden.timing.end = "2099-06-10T11:10+02:00";
          server.get(itineraryUrl, () => saved, { timing: 900 });
          return new MirageResponse(204);
        },
        { timing: 900 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const museumRow = await canvas.findByRole("listitem", { name: "Museum" });
    const museum = within(museumRow);
    const garden = canvas.getByRole("listitem", { name: "Garden" });
    const start = museum.getByRole<HTMLInputElement>("textbox", {
      name: "Start clock for Museum"
    });
    const end = museum.getByRole("textbox", { name: "End clock for Museum" });
    const nextClock = within(garden).getByRole<HTMLInputElement>("textbox", {
      name: "Start clock for Garden"
    });
    const marker = within(museum.getByTitle("Drag Museum"));
    const normalClock = getComputedStyle(start.parentElement!).backgroundColor;
    const nextRowOffset = (): number =>
      garden.getBoundingClientRect().top -
      museumRow.getBoundingClientRect().top;
    const nextTop = nextRowOffset();
    const confirmation = "Museum. Start time saved: 09:00 \u2192 09:10";
    const savedTimingMarker = { name: "Timing change saved" };
    await expect(
      marker.queryByRole("img", savedTimingMarker)
    ).not.toBeInTheDocument();

    await user.clear(start);
    await user.type(start, "09:10{Enter}");
    await expect(
      marker.getByRole("progressbar", { name: "Saving entry change..." })
    ).toBeVisible();
    await expect(
      marker.queryByRole("img", savedTimingMarker)
    ).not.toBeInTheDocument();
    await expect(nextRowOffset()).toBe(nextTop);

    await expect(
      await marker.findByRole("progressbar", { name: "Loading saved entry..." })
    ).toBeVisible();
    await expect(
      marker.queryByRole("img", savedTimingMarker)
    ).not.toBeInTheDocument();
    await expect(end).toHaveValue("10:30");
    await expect(nextRowOffset()).toBe(nextTop);
    await user.click(nextClock);
    nextClock.setSelectionRange(0, 1);
    fireEvent.keyUp(nextClock, { key: "Shift" });
    const viewportTop = garden.getBoundingClientRect().top;

    const check = await marker.findByRole("img", savedTimingMarker);
    const confirmedAt = performance.now();
    await expect(marker.getByRole("status")).toHaveTextContent(confirmation);
    await expect(start).toHaveValue("09:10");
    await expect(end).toHaveValue("10:40");
    await expect(nextClock).toHaveValue("10:40");
    await expect(
      getComputedStyle(start.parentElement!).backgroundColor
    ).not.toBe(normalClock);
    await expect(nextRowOffset()).toBe(nextTop);
    await expect(garden.getBoundingClientRect().top).toBe(viewportTop);
    await expect(nextClock).toHaveFocus();
    await expect([nextClock.selectionStart, nextClock.selectionEnd]).toEqual([
      0, 1
    ]);

    await user.hover(check);
    await expect(
      await overlay(canvasElement).findByRole("tooltip")
    ).toHaveTextContent(confirmation);
    await user.unhover(check);
    await waitFor(() => expect(check).not.toBeInTheDocument(), {
      timeout: 6300
    });
    await expect(performance.now() - confirmedAt).toBeGreaterThan(5750);
    await expect(museum.getByTitle("Drag Museum")).toBeVisible();
    await expect(getComputedStyle(start.parentElement!).backgroundColor).toBe(
      normalClock
    );
    await expect(nextRowOffset()).toBe(nextTop);
    await expect(garden.getBoundingClientRect().top).toBe(viewportTop);
    await expect(nextClock).toHaveFocus();
    await expect([nextClock.selectionStart, nextClock.selectionEnd]).toEqual([
      0, 1
    ]);
    await user.keyboard("2");
    await expect(nextClock).toHaveValue("20:40");
    await user.keyboard("{Escape}");
  }
});

export const ConfirmsTimingAtTheClockOnDesktop = clockFeedbackStory("desktop");
export const ConfirmsTimingAtTheClockOnPhone = clockFeedbackStory("phone");

export const EditsSavedTimingAndShowsUpdatedFreeTime: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      timingPuts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      const [museum] = saved.days[0].entries;
      const garden: typeof museum = {
        ...museum,
        entryId: 43,
        attractionId: 6,
        name: "Garden",
        category: "PARK",
        timing: {
          zone: "Europe/Rome",
          start: "2099-06-10T10:00+02:00",
          end: "2099-06-10T10:30+02:00"
        }
      };
      saved.days[0].entries.push(garden);
      const museumNotice = {
        entryId: museum.entryId,
        subject: museum.name,
        date: saved.days[0].date
      };
      const changes = {
        start: () => {
          museum.timing.start = "2099-06-10T09:10+02:00";
          museum.timing.end = "2099-06-10T09:40+02:00";
          saved.changeNotices = [
            { ...museumNotice, reasons: ["START_CHANGED"] }
          ];
        },
        end: () => {
          museum.timing.end = "2099-06-10T10:15+02:00";
          garden.timing.start = "2099-06-10T10:15+02:00";
          garden.timing.end = "2099-06-10T10:45+02:00";
          saved.changeNotices = [
            {
              ...museumNotice,
              reasons: ["START_CHANGED", "PLANNED_LENGTH_CHANGED"]
            },
            {
              entryId: garden.entryId,
              subject: garden.name,
              date: saved.days[0].date,
              reasons: ["START_CHANGED"]
            }
          ];
        },
        "planned-length": () => {
          museum.timing.end = "2099-06-10T09:40+02:00";
        }
      };
      server.get(itineraryUrl, () => saved, { timing: 0 });
      for (const [field, apply] of Object.entries(changes)) {
        server.put(
          `${entryUrl}/${field}`,
          (_schema, request) => {
            timingPuts(
              field,
              request.params.entryId,
              JSON.parse(request.requestBody)
            );
            apply();
            saved.checkState = "CHANGED_SINCE_LAST_CHECK";
            return new MirageResponse(204);
          },
          { timing: 500 }
        );
      }
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await expect(await canvas.findByText("30m free")).toBeVisible();
    const museum = within(canvas.getByRole("listitem", { name: "Museum" }));
    const start = museum.getByRole("textbox", {
      name: "Start clock for Museum"
    });
    const end = museum.getByRole("textbox", { name: "End clock for Museum" });
    await expect(museum.queryByText("10 Jun")).not.toBeInTheDocument();
    await expect(start).toHaveValue("09:00");
    await expect(end).toHaveValue("09:30");

    for (const clock of [start, end]) {
      await expect(clock.scrollWidth).toBeLessThanOrEqual(clock.clientWidth);
    }

    await user.click(start);
    await user.keyboard("{End}{Backspace}{Backspace}10");
    await expect(start).toHaveFocus();
    await expect(start).toHaveValue("09:10");
    await expect(timingPuts).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    await expect(end).toHaveAttribute("readonly");
    await user.click(end);
    await user.keyboard("88");
    await expect(end).toHaveValue("09:30");
    await expect(await canvas.findByText("20m free")).toBeVisible();
    await expect(start).toHaveValue("09:10");
    await expect(end).toHaveAccessibleDescription(/Planned length: 30 min\./);

    await waitFor(() => expect(end).not.toHaveAttribute("readonly"));
    await user.clear(end);
    await user.keyboard("1015");
    await expect(end).toHaveFocus();
    await expect(end).toHaveValue("1015");
    await user.tab();
    const gardenStart = canvas.getByRole("textbox", {
      name: "Start clock for Garden"
    });
    await waitFor(() => expect(gardenStart).toHaveValue("10:15"));
    await expect(end).toHaveValue("10:15");
    await expect(museum.getByRole("status")).toHaveTextContent(
      "Museum. End time saved: 09:40 \u2192 10:15"
    );
    await expect(
      within(canvas.getByRole("listitem", { name: "Garden" })).queryByRole(
        "img",
        {
          name: "Timing change saved"
        }
      )
    ).not.toBeInTheDocument();
    await expect(end).toHaveAccessibleDescription(/Planned length: 65 min\./);
    await expect(canvas.queryByText(/m free$/)).not.toBeInTheDocument();

    const timing = await openEntryTiming(canvasElement, user, "Museum");
    const length = timing.getByRole("textbox", {
      name: "Planned length for Museum"
    });
    await expect(length).toHaveValue("65");
    await user.clear(length);
    await user.type(length, "-1{Enter}");
    await expect(await timing.findByRole("alert")).toHaveTextContent(
      "Enter a planned length in whole minutes"
    );
    await expect(timingPuts).toHaveBeenCalledTimes(2);
    await expect(
      museum.queryByRole("img", { name: "Timing change saved" })
    ).not.toBeInTheDocument();
    await user.clear(length);
    await user.type(length, "30{Enter}");
    await expect(await canvas.findByText("35m free")).toBeVisible();
    await expect(museum.getByRole("status")).toHaveTextContent(
      "Museum. Planned length saved: 65 min \u2192 30 min"
    );
    await expect(gardenStart).toHaveValue("10:15");
    await expect(timingPuts).toHaveBeenCalledTimes(3);
    await expect(timingPuts).toHaveBeenNthCalledWith(1, "start", "42", {
      startTime: "09:10"
    });
    await expect(timingPuts).toHaveBeenNthCalledWith(2, "end", "42", {
      endDate: "2099-06-10",
      endTime: "10:15"
    });
    await expect(timingPuts).toHaveBeenNthCalledWith(
      3,
      "planned-length",
      "42",
      {
        plannedMinutes: 30
      }
    );

    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toBeVisible();
    await user.click(
      canvas.getByRole("button", { name: /2 changes to check/ })
    );
    const notice = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Itinerary check details"
      })
    );
    await waitFor(async () => {
      await expect(notice.getAllByText("Start clock changed")).toHaveLength(2);
      await expect(notice.getByText("Planned length changed")).toBeVisible();
    });
  }
};

export const ShowsTheVisitDurationReturnedWithARejectedLength: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/planned-length`,
        () =>
          new MirageResponse(400, {}, {
            errorCode: "BAD_REQUEST",
            errorMessage:
              "The planned length for Museum must be within its current visit duration.",
            visitDuration: { minMinutes: 45, maxMinutes: 90 }
          } satisfies ErrorResponse)
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const end = await canvas.findByRole("textbox", {
      name: "End clock for Museum"
    });
    const timing = await openEntryTiming(canvasElement, user, "Museum");
    const length = timing.getByRole("textbox", {
      name: "Planned length for Museum"
    });
    await user.clear(length);
    await user.type(length, "100{Enter}");
    await expect(await timing.findByRole("alert")).toHaveTextContent(
      "The planned length for Museum must be within its current visit duration. Allowed: 45m-1h 30m."
    );
    await expect(end).toHaveValue("09:30");
  }
};

export const RejectsASavedClockThenAcceptsAnExplicitOvernightEnd: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      timingPuts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T23:00+02:00",
        "2099-06-10T23:30+02:00"
      );
      server.put(`${entryUrl}/fixed-start`, () => {
        saved.days[0].entries[0].fixedStart = true;
        return new MirageResponse(204);
      });
      const replies = [
        () =>
          new MirageResponse(
            400,
            { "Content-Type": "application/json" },
            {
              errorCode: "BAD_REQUEST",
              errorMessage: "Include the end date if it differs."
            }
          ),
        () => {
          saved.days[0].entries[0].timing.end = "2099-06-11T01:00+02:00";
          saved.checkState = "CHANGED_SINCE_LAST_CHECK";
          saved.changeNotices = [
            {
              entryId: 42,
              subject: "Museum",
              date: saved.days[0].date,
              reasons: ["PLANNED_LENGTH_CHANGED"]
            }
          ];
          return new MirageResponse(204);
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/end`,
        (_schema, request) => {
          timingPuts(
            "end",
            request.params.entryId,
            JSON.parse(request.requestBody)
          );
          return replies.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const museum = within(
      await canvas.findByRole("listitem", { name: "Museum" })
    );
    const end = museum.getByRole("textbox", { name: "End clock for Museum" });
    await user.clear(end);
    await user.type(end, "01:00");
    await user.click(
      museum.getByRole("textbox", { name: "Start clock for Museum" })
    );
    await expect(await museum.findByRole("alert")).toHaveTextContent(
      "Include the end date if it differs."
    );
    await expect(
      museum.queryByRole("img", { name: "Timing change saved" })
    ).not.toBeInTheDocument();
    await expect(end).toHaveValue("23:30");
    await expect(end).toHaveAccessibleDescription(
      /Include the end date if it differs/
    );

    await user.click(end);
    await expect(museum.getByRole("alert")).toBeVisible();
    await expect(end).toHaveValue("01:00");
    await user.click(await findCheckSign(canvasElement));
    const dialog = await overlay(canvasElement).findByRole("dialog", {
      name: "Itinerary check details"
    });
    await waitFor(() => expect(dialog).toBeVisible());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(museum.queryByRole("alert")).not.toBeInTheDocument();

    const lock = museum.getByRole("button", { name: "Lock start for Museum" });
    await user.click(lock);
    await waitFor(() => expect(lock).toHaveAttribute("aria-pressed", "true"));
    await user.click(end);
    await expect(end).toHaveValue("01:00");
    await expect(timingPuts).toHaveBeenCalledTimes(1);

    await user.clear(end);
    await user.type(end, "2099-06-11 01:00{Enter}");
    await expect(await museum.findByText("11 Jun")).toBeVisible();
    await expect(end).toHaveValue("01:00");
    await expect(museum.getByRole("status")).toHaveTextContent(
      "Museum. End time saved: 2099-06-10 23:30 \u2192 2099-06-11 01:00"
    );
    await expect(end).toHaveAccessibleDescription(/Planned length: 120 min\./);
    await expect(timingPuts).toHaveBeenNthCalledWith(1, "end", "42", {
      endDate: "2099-06-10",
      endTime: "01:00"
    });
    await expect(timingPuts).toHaveBeenNthCalledWith(2, "end", "42", {
      endDate: "2099-06-11",
      endTime: "01:00"
    });
  }
};

function timingRecoveryStory(
  writeStatus: number,
  failedReloadStatuses: number[],
  notice: string,
  recoveryAction: "Inspect saved itinerary" | "Refresh"
): Story {
  return {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      configureTripServer: (server: Server) => {
        timingPuts.mockClear();
        const saved = savedTimeline(
          "2099-06-10T09:00+02:00",
          "2099-06-10T10:30+02:00"
        );
        const [museum] = saved.days[0].entries;
        const readFailures: MirageResponse[] = [];
        const replies = [
          () => {
            museum.timing.start = "2099-06-10T09:10+02:00";
            museum.timing.end = "2099-06-10T10:40+02:00";
            return new MirageResponse(204);
          },
          () => {
            museum.timing.start = "2099-06-10T09:20+02:00";
            museum.timing.end = "2099-06-10T10:50+02:00";
            readFailures.push(
              ...failedReloadStatuses.map(
                (status) => new MirageResponse(status)
              )
            );
            return new MirageResponse(writeStatus);
          }
        ];
        server.get(itineraryUrl, () => readFailures.shift() ?? saved, {
          timing: 0
        });
        server.put(
          `${entryUrl}/start`,
          () => {
            timingPuts();
            return replies.shift()?.() ?? new MirageResponse(500);
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const user = setupUser();
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      const museum = within(
        await canvas.findByRole("listitem", { name: "Museum" })
      );
      const start = museum.getByRole("textbox", {
        name: "Start clock for Museum"
      });
      await user.clear(start);
      await user.type(start, "09:10{Enter}");
      const check = await museum.findByRole("img", {
        name: "Timing change saved"
      });

      await user.clear(start);
      await expect(check).not.toBeInTheDocument();
      await user.type(start, "09:20{Enter}");
      await expect(await canvas.findByText(notice)).toBeVisible();
      await expect(start).toHaveValue("09:10");
      await expect(
        museum.queryByRole("img", { name: "Timing change saved" })
      ).not.toBeInTheDocument();

      await user.click(canvas.getByRole("button", { name: recoveryAction }));
      await waitFor(() => expect(start).toHaveValue("09:20"));
      await expect(
        museum.queryByRole("img", { name: "Timing change saved" })
      ).not.toBeInTheDocument();
      await expect(timingPuts).toHaveBeenCalledTimes(2);
    }
  };
}

export const InspectsALostTimingReplyWithoutConfirming = timingRecoveryStory(
  503,
  [],
  "The entry save couldn't be confirmed. Inspect the saved itinerary before editing again.",
  "Inspect saved itinerary"
);

export const RecoversAFailedTimingReloadWithoutConfirming = timingRecoveryStory(
  204,
  [503],
  "The entry change was saved, but the itinerary couldn't be refreshed.",
  "Refresh"
);

export const ChecksAnEmptyItineraryExplicitly: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-11");
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        () => {
          checkPosts();
          saved.checkState = "MANUALLY_CHECKED";
          saved.lastCheckedAt = "2026-11-23T16:00:00Z";
          return new MirageResponse(204);
        },
        { timing: 500 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const body = overlay(canvasElement);
    await findCheckSign(canvasElement, "Not yet checked");
    const itinerary = canvas.getByRole("button", { name: "Itinerary" });
    await user.click(itinerary);
    const plan = canvas.getByRole("button", { name: /^Plan$/ });
    const details = await openCheckDetails(canvasElement, user);
    const trigger = details.getByRole("button", { name: "Check itinerary" });
    await waitFor(() =>
      expect(trigger).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(trigger);
    const confirmation = within(
      await body.findByRole("dialog", { name: "Check itinerary" })
    );
    await waitFor(async () => {
      await expect(
        confirmation.getByText(/No attractions or other items are scheduled/)
      ).toBeVisible();
      await expect(
        confirmation.getByText(
          /does not guarantee that the itinerary is feasible/
        )
      ).toBeVisible();
    });
    await user.keyboard("{Escape}");
    const sign = await findCheckSign(canvasElement, "Not yet checked");
    await waitFor(() => expect(sign).toHaveFocus());
    await expect(checkPosts).not.toHaveBeenCalled();

    await user.click(
      (await openCheckDetails(canvasElement, user)).getByRole("button", {
        name: "Check itinerary"
      })
    );
    await user.click(
      await body.findByRole("button", { name: "Mark empty itinerary checked" })
    );
    await expect(await canvas.findByText("Saving check...")).toBeVisible();
    await user.click(plan);
    // The closing dialog can still hide the page; the step is held while saving.
    await expect(itinerary).toHaveAttribute("aria-current", "step");
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(plan).toHaveAttribute("aria-current", "step"));
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
  }
};

export const ChecksANoteOnlyItineraryWithoutReviewingDayNotes: Story = {
  parameters: {
    savedAttractions: [],
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2099-06-10",
      toDate: "2099-06-11",
      hasItineraryEntries: false,
      hasItineraryDayNotes: true
    },
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      itineraryNoteWrites.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-11");
      const [day] = saved.days;
      day.note = "Bring the tickets.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        () => {
          checkPosts();
          saved.checkState = "MANUALLY_CHECKED";
          saved.lastCheckedAt = "2099-05-31T10:00:00Z";
          saved.checkContext = "after-check";
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.put(
        `${itineraryUrl}/days/2099-06-10/note`,
        (_schema, request) => {
          const body: UpdateItineraryDayNoteRequest = JSON.parse(
            request.requestBody
          );
          itineraryNoteWrites(body);
          day.note = body.note || undefined;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    await expect(
      canvas.getByRole("button", { name: "Itinerary" })
    ).toHaveAttribute("aria-current", "step");
    await expect(day.getByRole("note", { name: "Day note" })).toHaveTextContent(
      "Bring the tickets."
    );
    await expect(
      day.queryByRole("list", { name: "Main path" })
    ).not.toBeInTheDocument();

    await user.click(
      (await openCheckDetails(canvasElement, user)).getByRole("button", {
        name: "Check itinerary"
      })
    );
    const confirmation = await body.findByRole("dialog", {
      name: "Check itinerary"
    });
    const check = within(confirmation);
    await waitFor(() =>
      expect(
        check.getByText(/No attractions or other items are scheduled/)
      ).toBeVisible()
    );
    await expect(
      check.queryByText("Bring the tickets.")
    ).not.toBeInTheDocument();
    await user.click(
      check.getByRole("button", { name: "Mark empty itinerary checked" })
    );
    await waitForModalToClose(canvasElement, confirmation);
    await findCheckSign(canvasElement, "Manually checked");
    await expect(checkPosts).toHaveBeenCalledTimes(1);

    await user.click(
      within(day.getByRole("note", { name: "Day note" })).getByRole("button", {
        name: "Edit day note"
      })
    );
    const editor = within(
      await body.findByRole("dialog", { name: "Edit day note" })
    );
    const field = editor.getByRole("textbox", { name: "Day note" });
    await expect(field).toHaveValue("Bring the tickets.");
    const overlong = "x".repeat(2001);
    fireEvent.change(field, { target: { value: overlong } });
    await expect(field).toHaveValue(overlong);
    await waitFor(() =>
      expect(
        editor.getByText("Day note may not be longer than 2000 characters.")
      ).toBeVisible()
    );
    await user.keyboard("{Control>}s{/Control}");
    await expect(itineraryNoteWrites).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "Bring the tickets." } });
    await user.type(field, "{Enter}Bring an ID too.  ");
    await expect(field).toHaveValue("Bring the tickets.\nBring an ID too.  ");
    await user.keyboard("{Control>}s{/Control}");
    await expect(
      await day.findByRole("status", { name: /^Marked change for Day note/ })
    ).toHaveTextContent("Saved");
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();

    await user.click(await day.findByRole("button", { name: "Edit day note" }));
    const reopened = within(
      await body.findByRole("dialog", { name: "Edit day note" })
    );
    const savedText = reopened.getByRole("textbox", { name: "Day note" });
    await expect(savedText).toHaveValue(
      "Bring the tickets.\nBring an ID too.  "
    );
    await user.clear(savedText);
    await user.click(reopened.getByRole("button", { name: "Save" }));
    const addItem = await day.findByRole("button", { name: /Add item to/ });
    await waitFor(() => expect(addItem).toHaveFocus());
    await expect(
      day.queryByRole("note", { name: "Day note" })
    ).not.toBeInTheDocument();
    await expect(
      day.queryByRole("button", { name: "Add day note" })
    ).not.toBeInTheDocument();
    await user.click(addItem);
    await waitFor(() =>
      expect(body.getByRole("menuitem", { name: "Day note..." })).toBeVisible()
    );
    await user.keyboard("{Escape}");
    await expect(itineraryNoteWrites.mock.calls).toEqual([
      [{ note: "Bring the tickets.\nBring an ID too.  " }],
      [{ note: "" }]
    ]);
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /changes? to check/ })
    ).not.toBeInTheDocument();
  }
};

export const InspectsADayNoteSaveWithoutChangingTheTripNote: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      itineraryNoteWrites.mockClear();
      const saved = compositionTimeline();
      const [day] = saved.days;
      const [museum] = day.entries;
      museum.tripNote = "Use the side entrance.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${itineraryUrl}/days/${day.date}/note`,
        (_schema, request) => {
          const body: UpdateItineraryDayNoteRequest = JSON.parse(
            request.requestBody
          );
          itineraryNoteWrites(body);
          day.note = body.note;
          return new MirageResponse(503);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    const museum = within(day.getByRole("listitem", { name: "Museum" }));
    await expect(
      museum.getByRole("note", { name: "Trip note" })
    ).toHaveTextContent("Use the side entrance.");
    await expect(
      museum.queryByRole("button", { name: /note/i })
    ).not.toBeInTheDocument();

    await user.click(
      day.getByRole("button", { name: "Add item after Museum" })
    );
    const gapMenu = within(
      await body.findByRole("menu", { name: "Add item after Museum" })
    );
    await expect(
      gapMenu.queryByRole("menuitem", { name: "Day note..." })
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    const add = day.getByRole("button", { name: /Add item to/ });
    await user.click(add);
    const dayMenu = within(
      await body.findByRole("menu", { name: /Add item to/ })
    );
    await user.click(dayMenu.getByRole("menuitem", { name: "Day note..." }));
    const editor = within(
      await body.findByRole("dialog", { name: "Edit day note" })
    );
    const field = editor.getByRole("textbox", { name: "Day note" });
    await expect(field).toHaveFocus();
    await expect(field).toHaveValue("");

    const note = " Ask at the desk.\nCollect the passes. ";
    fireEvent.change(field, { target: { value: note } });
    await user.click(editor.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(editor.getByText(/The save couldn't be confirmed/)).toBeVisible()
    );
    await expect(field).toHaveValue(note);
    await user.click(
      editor.getByRole("button", { name: "Inspect saved itinerary" })
    );
    await expect(
      await day.findByRole("status", {
        name: /^Marked change for Day note/
      })
    ).toHaveTextContent("Saved");
    await expect(
      museum.getByRole("note", { name: "Trip note" })
    ).toHaveTextContent("Use the side entrance.");
    const edit = day.getByRole("button", { name: "Edit day note" });
    await waitFor(() => expect(edit).toHaveFocus());
    await expect(itineraryNoteWrites.mock.calls).toEqual([[{ note }]]);

    await user.click(edit);
    const reopened = within(
      await body.findByRole("dialog", { name: "Edit day note" })
    );
    await expect(
      reopened.getByRole("textbox", { name: "Day note" })
    ).toHaveValue(note);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(edit).toHaveFocus());
    await user.click(add);
    const menu = within(await body.findByRole("menu"));
    await expect(
      menu.queryByRole("menuitem", { name: "Day note..." })
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
  }
};

export const ATripWithOnlyDayNotesOpensInReviewAfterTheTrip: Story = {
  parameters: {
    savedAttractions: [],
    trip: {
      ...ITINERARY_TRIP,
      hasItineraryEntries: false,
      hasItineraryDayNotes: true
    },
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture(
        ITINERARY_TRIP.fromDate,
        ITINERARY_TRIP.toDate
      );
      saved.days[0].note = "Return the keys.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: "Review" })
    ).toHaveAttribute("aria-current", "step");
  }
};

const dayMoveWrites = fn();
const dayMoveUrl = `${itineraryUrl}/days/2099-06-10/move`;
const dayMoveParams = {
  savedAttractions: SAVED_ATTRACTIONS,
  trip: { ...ITINERARY_TRIP, fromDate: "2099-06-10", toDate: "2099-06-14" }
};

export const DayMovePlanning: Story = {
  parameters: {
    ...dayMoveParams,
    configureTripServer: (server: Server) => {
      dayMoveWrites.mockClear();
      const saved = itineraryFixture<ItineraryEntry>(
        "2099-06-10",
        "2099-06-14"
      );
      saved.days[0].note = "Bring the tickets.";
      saved.days[4].note = "Collect the keys.";
      saved.days[1].entries.push({
        entryId: 51,
        kind: "OTHER",
        name: "Night tour",
        fixedStart: false,
        timing: {
          zone: "Europe/Rome",
          start: "2099-06-11T23:30+02:00",
          end: "2099-06-12T06:30+02:00"
        },
        warnings: []
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(dayMoveUrl, (_schema, request) => {
        dayMoveWrites(JSON.parse(request.requestBody));
        saved.days[3].note = saved.days[0].note;
        delete saved.days[0].note;
        return new MirageResponse(204);
      });
    }
  }
};

export const MovedDaysUntilTheNextCheck: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2088-06-11",
      toDate: "2088-06-21",
      hasItineraryEntries: true
    },
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        "2088-06-11",
        "2088-06-21"
      );
      const sunday = saved.days[9];
      const monday = saved.days[10];
      const zone = "Europe/Rome";
      const stay = { stayId: 1, arrivalDate: sunday.date, nights: 1 };
      saved.timeZone = zone;
      saved.checkState = "CHANGED_SINCE_LAST_CHECK";
      saved.lastCheckedAt = "2088-06-10T12:00:00Z";
      saved.changeNotices = [
        {
          date: sunday.date,
          subject: "Day plans",
          reasons: ["DAY_CONTENTS_MOVED"]
        }
      ];
      sunday.move = {
        fromDate: "2088-06-11",
        departedDates: ["2088-06-11"],
        clockChanges: [
          {
            entryId: 51,
            name: "Vatican Museums",
            previousStart: "2088-06-11T06:00+02:00",
            previousEnd: "2088-06-11T06:30+02:00",
            previousZone: zone,
            start: "2088-06-20T06:30+02:00",
            end: "2088-06-20T07:00+02:00",
            zone,
            startChanged: true,
            endChanged: true,
            afterEntry: "Night train to Rome"
          }
        ],
        stayChanges: [
          {
            stayId: stay.stayId,
            name: "Guesthouse",
            previousArrival: "2088-06-11",
            previousNights: 3,
            arrival: sunday.date,
            nights: 1
          }
        ]
      };
      monday.move = {
        fromDate: "2088-06-14",
        departedDates: [],
        clockChanges: [],
        stayChanges: []
      };
      sunday.entries = [
        {
          entryId: 51,
          attractionId: 41,
          name: "Vatican Museums",
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          workingHours: {
            ...dailyMuseumHours,
            week: { ...dailyMuseumHours.week, SUNDAY: { state: "CLOSED" } }
          },
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: "2088-06-20T06:30+02:00",
            end: "2088-06-20T07:00+02:00"
          },
          groupedAttractions: [
            {
              attractionId: 42,
              name: "Sistine Chapel",
              category: "ART_MUSEUM",
              infoFrom: "Lonely Planet",
              attractionGroup: "PRIMARY",
              mustVisit: true,
              contributionMinutes: 10,
              workingHours: dailyWorkingHours({
                opens: "10:00",
                closes: "16:00"
              }),
              tripNote: "Visits by reservation",
              warnings: []
            },
            {
              attractionId: 43,
              name: "St Peter's Square",
              category: "HISTORIC_SITE",
              infoFrom: "Lonely Planet",
              attractionGroup: "PRIMARY",
              mustVisit: false,
              contributionMinutes: 5,
              workingHours: dailyWorkingHours({ span: "00-24" }),
              warnings: []
            }
          ],
          outgoingTransfer: {
            fromEntryId: 51,
            toEntryId: 52,
            steps: [{ mode: "BUS", minutes: 15 }]
          }
        },
        {
          entryId: 52,
          kind: "TRANSPORT",
          name: "Termini to Tivoli",
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: "2088-06-20T08:30+02:00",
            end: "2088-06-20T09:00+02:00"
          },
          transport: {
            mode: "TRAIN",
            origin: "Termini",
            destination: "Tivoli"
          },
          outgoingTransfer: {
            fromEntryId: 52,
            toEntryId: 54,
            steps: [{ mode: "WALKING", minutes: 20 }]
          }
        },
        {
          entryId: 54,
          kind: "CHECK_IN",
          name: "Guesthouse",
          stay,
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: "2088-06-20T17:00+02:00",
            end: "2088-06-20T17:20+02:00"
          }
        },
        {
          entryId: 53,
          kind: "OTHER",
          name: "Market",
          alternativeId: 1,
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: "2088-06-20T07:40+02:00",
            end: "2088-06-20T08:00+02:00"
          }
        }
      ];
      monday.entries = [
        {
          entryId: 55,
          kind: "CHECK_OUT",
          name: "Guesthouse",
          stay,
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: "2088-06-21T09:00+02:00",
            end: "2088-06-21T09:20+02:00"
          }
        }
      ];
      saved.alternatives = [
        {
          alternativeId: 1,
          periodStart: "2088-06-20T07:30+02:00",
          periodEnd: "2088-06-20T08:00+02:00",
          incomingTransfer: { mode: "METRO", minutes: 10 }
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(`${itineraryUrl}/check`, () => {
        saved.checkState = "MANUALLY_CHECKED";
        saved.lastCheckedAt = "2088-06-20T10:00:00Z";
        saved.changeNotices = [];
        delete sunday.move;
        delete monday.move;
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await expect(
      await canvas.findByRole("button", { name: "Plans moved to Sun 20 Jun" })
    ).toBeVisible();
    const details = await openCheckDetails(canvasElement, user);
    const movedDays = within(details.getByRole("list", { name: "Moved days" }));
    await expect(movedDays.getByText("Moved from Fri 11 Jun")).toBeVisible();
    await expect(movedDays.getByText("Moved from Mon 14 Jun")).toBeVisible();
    await user.click(
      movedDays.getByRole("button", { name: "Go to day: Monday, Jun 21, 2088" })
    );
    const monday = await canvas.findByRole("heading", {
      name: "Monday, Jun 21, 2088"
    });
    await waitFor(() => expect(monday).toHaveFocus());
    await expect(canvas.getByText("Still a Monday")).toBeVisible();

    const reopened = await openCheckDetails(canvasElement, user);
    await user.click(
      reopened.getByRole("button", { name: "Go to day: Sunday, Jun 20, 2088" })
    );
    const heading = await canvas.findByRole("heading", {
      name: "Sunday, Jun 20, 2088"
    });
    await waitFor(() => expect(heading).toHaveFocus());
    const day = within(
      canvas.getByRole("article", { name: "Sunday, Jun 20, 2088" })
    );
    const card = within(day.getByRole("region", { name: "Moved day" }));
    await expect(card.getByText("Moved from Fri 11 Jun")).toBeVisible();
    await expect(card.getByText("Changed since last check")).toBeVisible();
    await expect(card.getByText("Now a Sunday, was a Friday")).toBeVisible();
    await expect(
      card.getByText(/06:30, was 06:00, after Night train to Rome/)
    ).toBeVisible();
    await expect(
      card.getByText(
        /Guesthouse: Arrival Sun 20 Jun, was Fri 11 Jun; 1 night, was 3 nights/
      )
    ).toBeVisible();
    await expect(card.getByText("Recheck for Sun 20 Jun")).toBeVisible();
    await expect(card.getByText("Vatican Museums: Closed")).toBeVisible();
    await expect(card.getByText("Sistine Chapel: 10:00-16:00")).toBeVisible();
    await expect(card.getByText(/Bus.*15m/)).toBeVisible();
    await expect(
      card.getByText(/Termini to Tivoli.*08:30.*09:00/)
    ).toBeVisible();
    await expect(card.getByText(/Metro.*10m/)).toBeVisible();
    await expect(card.queryByText(/Walking/)).not.toBeInTheDocument();
    await expect(
      card.queryByText(/St Peter's Square:/)
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "2 warnings" })
    ).toBeVisible();

    const check = await openCheckDetails(canvasElement, user);
    await user.click(check.getByRole("button", { name: "Check itinerary" }));
    const confirmation = await body.findByRole("dialog", {
      name: "Check itinerary"
    });
    const review = within(confirmation);
    await waitFor(() =>
      expect(review.getByText("Closed on Sun 20 Jun.")).toBeVisible()
    );
    await expect(
      review.getByText("Sistine Chapel", { exact: true })
    ).toBeVisible();
    await expect(review.getByText("In Vatican Museums")).toBeVisible();
    await expect(review.getAllByRole("listitem")).toHaveLength(2);
    await user.click(
      review.getByRole("button", { name: "Accept warnings and mark checked" })
    );
    await waitForModalToClose(canvasElement, confirmation);
    await findCheckSign(canvasElement, "Manually checked");
    await expect(
      canvas.getByRole("button", { name: "2 warnings remain" })
    ).toBeVisible();
    await expect(
      day.queryByRole("region", { name: "Moved day" })
    ).not.toBeInTheDocument();
    const checked = await openCheckDetails(canvasElement, user);
    await expect(
      checked.queryByRole("list", { name: "Moved days" })
    ).not.toBeInTheDocument();
  }
};

export const MovesDayPlansWithTheKeyboard: Story = {
  ...DayMovePlanning,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const source = await canvas.findByRole("button", {
      name: /Actions for .*Jun 10, 2099/
    });
    source.focus();
    await user.keyboard("{Enter}");
    const move = await body.findByRole("menuitem", { name: "Move plans to" });
    await waitFor(() => expect(move).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    await body.findByRole("menuitem", { name: /Jun 11, 2099.*Swap/ });
    await body.findByRole("menuitem", {
      name: /Jun 12, 2099.*Free from 06:30/
    });
    await body.findByRole("menuitem", { name: /Jun 13, 2099.*Empty/ });
    await body.findByRole("menuitem", { name: /Jun 14, 2099.*Swap/ });
    await body.findByRole("menuitem", { name: "Change trip dates..." });
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(move).toHaveFocus());
    await user.keyboard("{ArrowRight}{Escape}");
    await waitFor(() => expect(source).toHaveFocus());
    await expect(dayMoveWrites).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    const reopened = await body.findByRole("menuitem", {
      name: "Move plans to"
    });
    await waitFor(() => expect(reopened).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    const first = await body.findByRole("menuitem", {
      name: /Jun 11, 2099.*Swap/
    });
    await waitFor(() => expect(first).toHaveFocus());
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    const target = await canvas.findByRole("heading", { name: /Jun 13, 2099/ });
    await waitFor(() => expect(target).toHaveFocus());
    const day = within(canvas.getByRole("article", { name: /Jun 13, 2099/ }));
    await expect(day.getByRole("note")).toHaveTextContent("Bring the tickets.");
    await expect(dayMoveWrites.mock.calls).toEqual([
      [{ targetDate: "2099-06-13" }]
    ]);
  }
};

export const InspectsAnUnconfirmedDayMoveWithoutReplayingIt: Story = {
  parameters: {
    ...dayMoveParams,
    configureTripServer: (server: Server) => {
      dayMoveWrites.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-14");
      saved.days[0].note = "Bring the camera.";
      saved.days[1].note = "Collect the keys.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(dayMoveUrl, (_schema, request) => {
        dayMoveWrites(JSON.parse(request.requestBody));
        [saved.days[0].note, saved.days[1].note] = [
          saved.days[1].note,
          saved.days[0].note
        ];
        return new MirageResponse(503);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Actions for .*Jun 10, 2099/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move plans to" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 11, 2099.*Swap/ })
    );
    const recovery = within(
      await body.findByRole("dialog", { name: "Inspect saved day plans" })
    );
    await waitFor(() =>
      expect(recovery.getByText(/save couldn't be confirmed/)).toBeVisible()
    );
    await user.click(
      recovery.getByRole("button", { name: "Reload saved itinerary" })
    );
    await expect(await recovery.findByText("Bring the camera.")).toBeVisible();
    await expect(recovery.getByText("Collect the keys.")).toBeVisible();
    await user.click(recovery.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: /Jun 11, 2099/ })
      ).toHaveFocus()
    );
    await expect(dayMoveWrites.mock.calls).toEqual([
      [{ targetDate: "2099-06-11" }]
    ]);
  }
};

const dayContentsRemovalWrites = fn();
const dayContentsUrl = `${itineraryUrl}/days/2099-06-10/contents`;

export const ConfirmsRemovalOfDayContentsAndKeepsTheStay: Story = {
  parameters: {
    ...dayMoveParams,
    configureTripServer: (server: Server) => {
      dayContentsRemovalWrites.mockClear();
      const initial = compositionTimeline();
      const [museum, garden] = initial.days[0].entries;
      const saved: ItineraryFixture<ItineraryEntry> = initial;
      const [day, nextDay] = saved.days;
      day.note = "Bring the tickets.";
      museum.groupedAttractions = [
        {
          attractionId: 9,
          name: "Sculpture Court",
          category: "PARK",
          infoFrom: "Lonely Planet",
          attractionGroup: "SECONDARY",
          mustVisit: false,
          contributionMinutes: 10,
          warnings: []
        }
      ];
      const walk = {
        fromEntryId: museum.entryId,
        toEntryId: garden.entryId,
        steps: [{ mode: "WALKING", minutes: 10 }],
        note: "Via the arcade"
      } satisfies ItineraryTransferDto;
      museum.outgoingTransfer = walk;
      day.entries.push({
        entryId: 44,
        kind: "MEAL",
        name: "Lunch",
        note: "Window table",
        fixedStart: false,
        timing: {
          zone: "Europe/Rome",
          start: `${day.date}T12:00+02:00`,
          end: `${day.date}T12:30+02:00`
        },
        warnings: []
      });
      const stay = { stayId: 7, arrivalDate: day.date, nights: 1 };
      const checkIn: TypedItineraryEntryResponse = {
        entryId: 88,
        kind: "CHECK_IN",
        name: "Guesthouse",
        fixedStart: false,
        warnings: [],
        timing: {
          zone: "Europe/Rome",
          start: `${day.date}T18:00+02:00`,
          end: `${day.date}T18:15+02:00`
        },
        stay
      };
      nextDay.entries.push({
        ...checkIn,
        entryId: 89,
        kind: "CHECK_OUT",
        timing: {
          zone: "Europe/Rome",
          start: `${nextDay.date}T09:00+02:00`,
          end: `${nextDay.date}T09:15+02:00`
        }
      });
      day.entries.push(checkIn);
      day.entries.push({
        ...garden,
        entryId: 46,
        attractionId: 11,
        name: "Gallery",
        alternativeId: 55,
        alternativeOriginator: true
      });
      saved.alternatives = [
        {
          alternativeId: 55,
          periodStart: garden.timing.start,
          periodEnd: garden.timing.end,
          incomingTransfer: {
            mode: "WALKING",
            minutes: 5,
            note: "Through the square"
          },
          boundaryRemovalApproval: "reviewed-boundary"
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.del(
        dayContentsUrl,
        (_schema, request) => {
          dayContentsRemovalWrites(JSON.parse(request.requestBody));
          day.entries = [checkIn];
          delete day.note;
          delete saved.alternatives;
          saved.unscheduledAttractions.push(
            { ...museum, place: "Rome" },
            { ...garden, place: "Rome" }
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    const actions = day.getByRole("button", {
      name: /Actions for .*Jun 10, 2099/
    });
    actions.focus();
    await user.keyboard("{Enter}");
    const remove = await body.findByRole("menuitem", {
      name: "Remove plans..."
    });
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(remove).toHaveFocus());
    await user.keyboard("{Enter}");
    const review = within(
      await body.findByRole("dialog", { name: "Remove day plans?" })
    );
    await waitFor(() =>
      expect(review.getByText("Back to Unscheduled")).toBeVisible()
    );
    await expect(
      review.getByText("Museum, Sculpture Court, Garden, Gallery")
    ).toBeVisible();
    await expect(review.getByText("Deleted")).toBeVisible();
    await expect(review.getByText("Lunch")).toBeVisible();
    await expect(review.getByText("Day note")).toBeVisible();
    await expect(review.getByText("1 entry note")).toBeVisible();
    await expect(review.getByText("1 alternative path ends")).toBeVisible();
    await expect(review.getByText("Museum to Garden")).toBeVisible();
    await expect(review.getByText("Through the square")).toBeVisible();
    await expect(review.getByText("Stays", { exact: true })).toBeVisible();
    await expect(review.getByText("Check-in: Guesthouse")).toBeVisible();
    await user.click(await review.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(actions).toHaveFocus());
    await expect(day.getByRole("note", { name: "Day note" })).toHaveTextContent(
      "Bring the tickets."
    );
    await expect(dayContentsRemovalWrites).not.toHaveBeenCalled();

    await user.click(actions);
    await user.click(
      await body.findByRole("menuitem", { name: "Remove plans..." })
    );
    const reopened = within(
      await body.findByRole("dialog", { name: "Remove day plans?" })
    );
    const confirm = await reopened.findByRole("button", {
      name: "Remove plans"
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    await waitFor(() => expect(actions).toHaveFocus());
    await expect(
      await day.findByRole("listitem", { name: /Guesthouse/ })
    ).toBeVisible();
    await expect(day.queryByRole("note")).not.toBeInTheDocument();
    await expect(
      day.queryByRole("listitem", { name: "Museum" })
    ).not.toBeInTheDocument();
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      [
        {
          dayNote: "Bring the tickets.",
          entriesToRemove: [
            { entryId: 42, name: "Museum", groupedAttractionIds: [9] },
            { entryId: 43, name: "Garden", groupedAttractionIds: [] },
            {
              entryId: 44,
              name: "Lunch",
              note: "Window table",
              groupedAttractionIds: []
            },
            { entryId: 46, name: "Gallery", groupedAttractionIds: [] }
          ],
          keptStayEndpointIds: [88],
          transfersToRemove: [
            {
              fromEntryId: 42,
              toEntryId: 43,
              steps: [{ mode: "WALKING", minutes: 10 }],
              note: "Via the arcade"
            }
          ],
          endingAlternatives: [
            { alternativeId: 55, boundaryRemovalApproval: "reviewed-boundary" }
          ]
        }
      ]
    ]);
    await user.click(actions);
    await expect(
      await body.findByRole("menuitem", { name: "Remove plans..." })
    ).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Escape}");
  }
};

export const InspectsUnconfirmedDayContentsRemovalWithoutReplayingIt: Story = {
  parameters: {
    ...dayMoveParams,
    configureTripServer: (server: Server) => {
      dayContentsRemovalWrites.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-14");
      const [day] = saved.days;
      day.note = "Bring the tickets.";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.del(
        dayContentsUrl,
        (_schema, request) => {
          dayContentsRemovalWrites(JSON.parse(request.requestBody));
          delete day.note;
          return new MirageResponse(503);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    await user.click(day.getByRole("button", { name: /Actions for/ }));
    await user.click(
      await body.findByRole("menuitem", { name: "Remove plans..." })
    );
    const review = within(
      await body.findByRole("dialog", { name: "Remove day plans?" })
    );
    const confirm = review.getByRole("button", { name: "Remove plans" });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    const recovery = within(
      await body.findByRole("dialog", { name: "Inspect saved day plans" })
    );
    await waitFor(() =>
      expect(recovery.getByText(/save couldn't be confirmed/)).toBeVisible()
    );
    await expect(recovery.queryByText("Empty")).not.toBeInTheDocument();
    await user.click(
      recovery.getByRole("button", { name: "Reload saved itinerary" })
    );
    await expect(await recovery.findByText("Empty")).toBeVisible();
    await user.click(recovery.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(day.getByRole("heading", { level: 2 })).toHaveFocus()
    );
    await expect(
      day.queryByRole("button", { name: /Actions for/ })
    ).not.toBeInTheDocument();
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      [
        {
          dayNote: "Bring the tickets.",
          entriesToRemove: [],
          keptStayEndpointIds: [],
          transfersToRemove: [],
          endingAlternatives: []
        }
      ]
    ]);
  }
};

export const ReviewsCurrentDayContentsAfterStaleConfirmation: Story = {
  parameters: {
    ...dayMoveParams,
    configureTripServer: (server: Server) => {
      dayContentsRemovalWrites.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-14");
      const [day] = saved.days;
      day.note = "Original note";
      const replies = [
        () => {
          day.note = "Current note";
          return new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              errorMessage:
                "The day's plans have changed. Reload the itinerary to review the current plans."
            }
          );
        },
        () => {
          delete day.note;
          return new MirageResponse(204);
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.del(
        dayContentsUrl,
        (_schema, request) => {
          dayContentsRemovalWrites(JSON.parse(request.requestBody).dayNote);
          return replies.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Jun 10, 2099/ })
    );
    await user.click(
      day.getByRole("button", { name: /Actions for .*Jun 10, 2099/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Remove plans..." })
    );
    const review = within(
      await body.findByRole("dialog", { name: "Remove day plans?" })
    );
    const remove = await review.findByRole("button", { name: "Remove plans" });
    await waitFor(() =>
      expect(review.getByText("Original note")).toBeVisible()
    );
    await user.click(remove);

    await expect(
      await review.findByText(/The day's plans have changed/)
    ).toBeVisible();
    await expect(remove).toBeDisabled();
    await user.click(review.getByRole("button", { name: "Reload itinerary" }));
    await waitFor(() => expect(remove).toBeEnabled());
    await expect(review.getByText("Current note")).toBeVisible();
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      ["Original note"]
    ]);
    await user.click(remove);
    await waitFor(() =>
      expect(day.getByRole("heading", { level: 2 })).toHaveFocus()
    );
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      ["Original note"],
      ["Current note"]
    ]);
  }
};

export const ReviewsZoneEffectsOnlyAfterConfirmingDayContents: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...ITINERARY_TRIP, fromDate: "2027-10-30", toDate: "2027-10-31" },
    configureTripServer: (server: Server) => {
      dayContentsRemovalWrites.mockClear();
      const saved = itineraryFixture<ItineraryEntry>(
        "2027-10-30",
        "2027-10-31"
      );
      saved.timeZone = "Europe/Rome";
      const [day, following] = saved.days;
      const [museum] = savedTimeline(
        "2027-10-31T02:30+01:00",
        "2027-10-31T03:00+01:00"
      ).days[0].entries;
      const journey: TypedItineraryEntryResponse = {
        entryId: 60,
        kind: "TRANSPORT",
        name: "Rome to Tunis",
        fixedStart: false,
        timing: {
          start: `${day.date}T12:00+02:00`,
          end: `${day.date}T12:00+01:00`,
          zone: "Europe/Rome"
        },
        warnings: [],
        transport: {
          mode: "FLIGHT",
          origin: "Rome",
          destination: "Tunis",
          destinationZone: "Africa/Tunis"
        }
      };
      day.entries = [journey];
      const before = {
        ...museum.timing,
        zone: "Africa/Tunis"
      };
      const after = {
        ...before,
        zone: "Europe/Rome"
      };
      following.entries = [{ ...museum, timing: before }];
      const replies = [
        () =>
          new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              errorMessage: "Choose which start to use.",
              zoneStartChoices: {
                entryId: 42,
                name: "Museum",
                options: [
                  { zone: "Europe/Rome", offset: "+02:00" },
                  { zone: "Europe/Rome", offset: "+01:00" }
                ]
              }
            }
          ),
        () =>
          new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              errorMessage:
                "Review and confirm the resulting itinerary time zone and clock changes.",
              zonePreview: {
                approval: "reviewed-zone-effects",
                initialZone: "Europe/Rome",
                previousInitialZone: "Europe/Rome",
                entries: [{ entryId: 42, name: "Museum", before, after }]
              }
            }
          ),
        () => {
          following.entries = [{ ...museum, timing: after }];
          day.entries = [];
          return new MirageResponse(204);
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.del(
        `${itineraryUrl}/days/2027-10-30/contents`,
        (_schema, request) => {
          dayContentsRemovalWrites(
            request.requestHeaders["x-itinerary-zone-review"]
          );
          return replies.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("article", { name: /Oct 30, 2027/ })
    );
    await user.click(
      day.getByRole("button", { name: /Actions for .*Oct 30, 2027/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Remove plans..." })
    );
    const review = within(
      await body.findByRole("dialog", { name: "Remove day plans?" })
    );
    const remove = await review.findByRole("button", { name: "Remove plans" });
    await expect(dayContentsRemovalWrites).not.toHaveBeenCalled();

    await user.click(remove);
    const choice = await review.findByRole("combobox", {
      name: /Choose the start occurrence/
    });
    await expect(remove).toBeDisabled();
    await user.selectOptions(choice, "+01:00");
    await expect(await review.findByText("Review zone changes")).toBeVisible();
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      [undefined],
      [";42=+01:00"]
    ]);
    await user.click(remove);
    await waitFor(() =>
      expect(day.getByRole("heading", { level: 2 })).toHaveFocus()
    );
    await expect(dayContentsRemovalWrites.mock.calls).toEqual([
      [undefined],
      [";42=+01:00"],
      ["reviewed-zone-effects;42=+01:00"]
    ]);
    await expect(
      day.queryByRole("listitem", { name: "Rome to Tunis" })
    ).not.toBeInTheDocument();
  }
};

export const ConfirmsARepeatedClockInOneDayMoveDialog: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...ITINERARY_TRIP, fromDate: "2027-10-30", toDate: "2027-10-31" },
    configureTripServer: (server: Server) => {
      dayMoveWrites.mockClear();
      const saved = itineraryFixture<ItineraryEntry>(
        "2027-10-30",
        "2027-10-31"
      );
      const earlyStart: TypedItineraryEntryResponse = {
        entryId: 51,
        kind: "OTHER",
        name: "Early start",
        fixedStart: false,
        timing: {
          zone: "Europe/Rome",
          start: "2027-10-30T02:30+02:00",
          end: "2027-10-30T02:40+02:00"
        },
        warnings: []
      };
      saved.days[0].entries.push(earlyStart);
      const preview = {
        swap: false,
        blocked: false,
        startChoices: [
          {
            entryId: earlyStart.entryId,
            name: earlyStart.name,
            date: "2027-10-31",
            clock: "02:30",
            options: ["+02:00", "+01:00"].map((offset) => ({
              zone: "Europe/Rome",
              offset
            }))
          }
        ],
        stays: [],
        timings: []
      };
      const review = (dayMovePreview: typeof preview): MirageResponse =>
        new MirageResponse(
          409,
          {},
          {
            errorCode: "RESOURCE_HAS_DEPENDENCIES",
            errorMessage: "Review the proposed day move before saving it.",
            dayMovePreview
          }
        );
      const refined = { ...preview, confirmation: "current-day-move" };
      const responses = [
        () => review(preview),
        () => review(refined),
        () => {
          saved.days[0].entries = [];
          saved.days[1].entries.push({
            ...earlyStart,
            timing: {
              zone: "Europe/Rome",
              start: "2027-10-31T02:30+01:00",
              end: "2027-10-31T02:40+01:00",
              repeatedStart: true
            }
          });
          return new MirageResponse(204);
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/days/2027-10-30/move`,
        (_schema, request) => {
          dayMoveWrites(JSON.parse(request.requestBody));
          return responses.shift()?.() ?? new MirageResponse(500);
        }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /Actions for .*Oct 30, 2027/ })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move plans to" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Oct 31, 2027.*Empty/ })
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Move day plans" })
    );
    const confirm = dialog.getByRole("button", { name: "Move plans" });
    await expect(confirm).toBeDisabled();
    await user.selectOptions(
      dialog.getByRole("combobox", { name: /Early start: 02:30/ }),
      "+01:00"
    );
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: /Oct 31, 2027/ })
      ).toHaveFocus()
    );
    await expect(dayMoveWrites.mock.calls).toEqual([
      [{ targetDate: "2027-10-31" }],
      [
        {
          targetDate: "2027-10-31",
          startOffsets: { 51: "+01:00" },
          reviewOnly: true
        }
      ],
      [
        {
          targetDate: "2027-10-31",
          startOffsets: { 51: "+01:00" },
          confirmation: "current-day-move"
        }
      ]
    ]);
  }
};

export const ShowsGroupedChangesAndFocusesTheExistingEntry: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "390px", maxWidth: "100%" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    trip: ITINERARY_TRIP,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = itineraryFixture("2025-06-10", "2025-06-24");
      saved.lastCheckedAt = "2025-06-01T10:00:00Z";
      saved.checkState = "CHANGED_SINCE_LAST_CHECK";
      saved.days[10].entries.push({
        entryId: 42,
        attractionId: 5,
        name: "Garden",
        attractionGroup: "PRIMARY",
        category: "PARK",
        infoFrom: "Lonely Planet",
        fixedStart: false,
        mustVisit: true,
        workingHours: dailyWorkingHours({ span: "00-24" }),
        warnings: [],
        timing: {
          start: "2025-06-20T09:00+02:00",
          end: "2025-06-20T09:45+02:00",
          zone: "Europe/Rome"
        }
      });
      saved.changeNotices = [
        {
          entryId: 42,
          subject: "Garden",
          date: "2025-06-20",
          reasons: ["ATTRACTION_ADDED"]
        },
        {
          entryId: 24,
          subject: "Former entry",
          date: "2025-06-21",
          reasons: ["ATTRACTION_ADDED"]
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        () => {
          checkPosts();
          saved.lastCheckedAt = "2025-06-22T10:00:00Z";
          saved.checkState = "MANUALLY_CHECKED";
          saved.changeNotices = [];
          return new MirageResponse(503);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const body = overlay(canvasElement);
    const header = await canvas.findByRole("region", { name: "Trip overview" });
    const changes = await findCheckSign(
      canvasElement,
      "Changed since last check"
    );
    await expect(changes).toBeVisible();
    await expect(changes).toHaveAccessibleName(
      /^Changed since last check\. Last checked Jun 1, 2025, .+\. 2 changes to check$/
    );
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
    within(header).getByRole("button", { name: "My Trips" }).focus();
    await user.tab();
    await expect(changes).toHaveFocus();
    const tooltip = await body.findByRole("tooltip");
    await expect(tooltip).toHaveTextContent("Changed since last check");
    await expect(tooltip).toHaveTextContent(/Last checked Jun 1, 2025/);
    await expect(tooltip).toHaveTextContent("2 changes to check");
    await user.keyboard("{Enter}");
    const dialog = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    await waitFor(() =>
      expect(
        dialog.getByText("Changed since last check on Jun 1, 2025")
      ).toBeVisible()
    );
    const tab = dialog.getByRole("tab", { name: "Changes to check (2)" });
    await expect(tab).toHaveAttribute("aria-selected", "true");
    const panel = within(
      dialog.getByRole("tabpanel", { name: "Changes to check (2)" })
    );
    await waitFor(async () => {
      await expect(panel.getByText("Garden")).toBeVisible();
      await expect(panel.getByText("Friday, Jun 20, 2025")).toBeVisible();
      await expect(panel.getByText("Former entry")).toBeVisible();
    });
    await expect(panel.getAllByRole("button")).toHaveLength(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(changes).toHaveFocus());

    await user.click(changes);
    await user.click(await body.findByRole("button", { name: "Go to entry" }));
    const entry = await canvas.findByRole("listitem", { name: "Garden" });
    await waitFor(() => expect(entry).toHaveFocus());
    await expect(
      canvas.getByRole("heading", { name: "Friday, Jun 20, 2025" })
    ).toBeVisible();

    const details = await openCheckDetails(canvasElement, user);
    const check = details.getByRole("button", { name: "Check itinerary" });
    await waitFor(() =>
      expect(check).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(check);
    const confirmation = await body.findByRole("dialog", {
      name: "Check itinerary"
    });
    await user.click(
      within(confirmation).getByRole("button", { name: "Mark as checked" })
    );
    await waitForModalToClose(canvasElement, confirmation);
    const inspect = await canvas.findByRole("button", {
      name: "Inspect saved check state"
    });
    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /2 changes to check/ })
    ).toBeInTheDocument();
    await expect(
      within(entry).getByRole("button", { name: "Actions for Garden" })
    ).toHaveAttribute("aria-disabled", "true");
    await user.click(canvas.getByRole("button", { name: "Refresh itinerary" }));
    await canvas.findByText(/Newer itinerary data is available/);
    await expect(inspect).toBeVisible();
    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toBeVisible();
    await user.click(inspect);
    await expect(
      await canvas.findByText("The saved itinerary has a newer manual check.")
    ).toBeVisible();
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /2 changes to check/ })
    ).not.toBeInTheDocument();
    const checked = await openCheckDetails(canvasElement, user);
    await expect(
      checked.queryByRole("button", { name: "Check itinerary" })
    ).not.toBeInTheDocument();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
  }
};

export const InspectsAnUnconfirmedCheckBeforeConfirmingAgain: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = itineraryFixture("2099-06-10", "2099-06-11");
      const readFailures: MirageResponse[] = [];
      server.get(itineraryUrl, () => readFailures.shift() ?? saved, {
        timing: 0
      });
      const failedReply = (): MirageResponse => {
        readFailures.push(new MirageResponse(503));
        return new MirageResponse(503);
      };
      const successfulReply = (): MirageResponse => {
        saved.lastCheckedAt = "2026-11-23T16:00:00Z";
        saved.checkState = "MANUALLY_CHECKED";
        return new MirageResponse(204);
      };
      const replies = [failedReply, successfulReply];
      server.post(
        `${itineraryUrl}/check`,
        () => {
          checkPosts();
          return (replies.shift() ?? successfulReply)();
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const trigger = (await openCheckDetails(canvasElement, user)).getByRole(
      "button",
      { name: "Check itinerary" }
    );
    await waitFor(() =>
      expect(trigger).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(trigger);
    await user.click(
      await body.findByRole("button", { name: "Mark empty itinerary checked" })
    );

    const inspect = await canvas.findByRole("button", {
      name: "Inspect saved check state"
    });
    const unconfirmed = await openCheckDetails(canvasElement, user);
    const blocked = unconfirmed.getByRole("button", {
      name: "Check itinerary"
    });
    await expect(blocked).toHaveAttribute("aria-disabled", "true");
    await expect(blocked).toHaveAccessibleDescription(
      "Inspect the saved check state before confirming again."
    );
    await closeCheckDetails(canvasElement, user, unconfirmed);
    await user.click(inspect);
    await expect(
      await canvas.findByText(/The saved check state couldn't be loaded/)
    ).toBeVisible();
    const stillUnconfirmed = await openCheckDetails(canvasElement, user);
    await expect(
      stillUnconfirmed.getByRole("button", { name: "Check itinerary" })
    ).toHaveAttribute("aria-disabled", "true");
    await closeCheckDetails(canvasElement, user, stillUnconfirmed);

    await user.click(inspect);
    await expect(
      await canvas.findByText(/No newer check was found/)
    ).toBeVisible();
    await expect(
      await findCheckSign(canvasElement, "Not yet checked")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
    await user.click(
      (await openCheckDetails(canvasElement, user)).getByRole("button", {
        name: "Check itinerary"
      })
    );
    await user.click(
      await body.findByRole("button", { name: "Mark empty itinerary checked" })
    );
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenCalledTimes(2);
  }
};

export const ShowsWatchedSourceValuesAndKeepsLaterNotices: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      delete saved.lastCheckedAt;
      saved.checkState = "NOT_YET_CHECKED";
      const target = {
        entryId: 42,
        subject: "Museum",
        date: "2099-06-10",
        reasons: []
      };
      saved.changeNotices = [
        {
          ...target,
          sourceBaseline: "WHEN_SCHEDULED",
          sourceChanges: [
            {
              field: "WORKING_HOURS",
              baseline: "09:00-17:00",
              current: "09:00-17:00",
              restored: true
            },
            {
              field: "TRIP_NOTE",
              current: "Enter from the courtyard",
              restored: false
            }
          ]
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        (_schema, request) => {
          checkPosts(JSON.parse(request.requestBody));
          saved.lastCheckedAt = "2026-11-26T09:00:00Z";
          saved.checkContext = "after-check-and-later-catalogue-edit";
          saved.checkState = "CHANGED_SINCE_LAST_CHECK";
          saved.changeNotices = [
            {
              ...target,
              sourceBaseline: "AT_LAST_CHECK",
              sourceChanges: [
                {
                  field: "CATALOGUE_TIP",
                  baseline: "Use the side gate",
                  current: "Use the main gate",
                  restored: false
                },
                {
                  field: "OPTIMAL_VISIT_PERIOD",
                  baseline: "2026-04-01/2026-10-01",
                  current: "2026-05-01/2026-09-01",
                  restored: false
                }
              ]
            }
          ];
          return new MirageResponse(503);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: /1 change to check/ })
    );
    const notices = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    await waitFor(() =>
      expect(notices.getByText("Working hours")).toBeVisible()
    );
    await expect(notices.getAllByText("When scheduled")).toHaveLength(2);
    await expect(notices.getAllByText("09:00-17:00")).toHaveLength(2);
    await expect(
      notices.getByText("Changed in between and restored.")
    ).toBeVisible();
    await expect(notices.getByText("Not recorded")).toBeVisible();
    await expect(notices.getByText("Enter from the courtyard")).toBeVisible();

    const check = notices.getByRole("button", { name: "Check itinerary" });
    await waitFor(() =>
      expect(check).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(check);
    const confirmation = await body.findByRole("dialog", {
      name: "Check itinerary"
    });
    await user.click(
      within(confirmation).getByRole("button", { name: "Mark as checked" })
    );
    await waitForModalToClose(canvasElement, confirmation);
    await user.click(
      await canvas.findByRole("button", { name: "Inspect saved check state" })
    );

    await expect(
      await canvas.findByText("The saved itinerary has a newer manual check.")
    ).toBeVisible();
    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
    await expect(checkPosts).toHaveBeenCalledWith({
      checkContext: "displayed-itinerary"
    });
    await user.click(canvas.getByRole("button", { name: /1 change to check/ }));
    const later = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    await waitFor(() => expect(later.getByText("Catalogue tip")).toBeVisible());
    await expect(later.getAllByText("At last check")).toHaveLength(2);
    await expect(later.getByText("Use the side gate")).toBeVisible();
    await expect(later.getByText("Use the main gate")).toBeVisible();
    await expect(later.getByText("May 1, 2026 to Sep 1, 2026")).toBeVisible();
    await expect(later.queryByText("Working hours")).not.toBeInTheDocument();
  }
};

const changedMuseumHoursLabel =
  "20:00-02:00 (last admission 01:00); Season from 2099-06-20 (confirmed 2099-06-10 to 2099-06-24): Mon 10:00-18:00; 2099-06-21 Closed; 2099-06-25 Unknown";

export const ShowsTripFactChangesForHostAndMember: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = groupedContributionTimeline();
      const [host] = saved.days[0].entries;
      const [member] = host.groupedAttractions!;
      host.workingHours = nightMuseumHours;
      host.visitDuration = { minMinutes: 45, maxMinutes: 60 };
      member.workingHours = dailyWorkingHours({
        opens: "09:00",
        closes: "17:00"
      });
      delete member.visitDuration;
      member.warnings = ["UNUSABLE_SOURCE_DURATION"];
      saved.checkState = "CHANGED_SINCE_LAST_CHECK";
      saved.changeNotices = [
        {
          entryId: host.entryId,
          subject: host.name,
          date: saved.days[0].date,
          reasons: [],
          sourceBaseline: "AT_LAST_CHECK",
          sourceChanges: [
            {
              field: "WORKING_HOURS",
              baseline: "By appointment except Mondays",
              current: changedMuseumHoursLabel,
              restored: false
            },
            {
              field: "VISIT_DURATION",
              baselineVisitDuration: { minMinutes: 90, maxMinutes: 90 },
              currentVisitDuration: host.visitDuration,
              restored: false
            }
          ],
          groupedSourceChanges: [
            {
              attractionId: member.attractionId,
              subject: member.name,
              sourceBaseline: "AT_LAST_CHECK",
              sourceChanges: [
                {
                  field: "WORKING_HOURS",
                  baseline: "09:00-17:00",
                  current: "09:00-17:00",
                  restored: true
                },
                {
                  field: "VISIT_DURATION",
                  baselineVisitDuration: { minMinutes: 0, maxMinutes: 5 },
                  restored: false
                }
              ]
            }
          ]
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(
      await canvas.findByRole("button", { name: /1 change to check/ })
    );
    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Itinerary check details"
      })
    );
    const changes = within(
      dialog.getByRole("tabpanel", { name: "Changes to check (1)" })
    );
    await waitFor(() => expect(changes.getByText("1h 30m")).toBeVisible());
    await expect(changes.getAllByText("Working hours")).toHaveLength(2);
    await expect(
      changes.getByText("By appointment except Mondays")
    ).toBeVisible();
    await expect(changes.getByText(changedMuseumHoursLabel)).toBeVisible();
    await expect(changes.getAllByText("09:00-17:00")).toHaveLength(2);
    await expect(
      changes.getByText("Changed in between and restored.")
    ).toBeVisible();
    await expect(changes.getAllByText("Visit duration")).toHaveLength(2);
    await expect(changes.getByText("45m-1h")).toBeVisible();
    await expect(changes.getByText("Luna Cafe")).toBeVisible();
    await expect(changes.getByText("0m-5m")).toBeVisible();
    await expect(changes.getByText("Not recorded")).toBeVisible();
  }
};

export const OpensOnlyTheSelectedDaysWarnings: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = groupedCompositionTimeline();
      const [museum] = saved.days[0].entries;
      const [cafe, courtyard] = museum.groupedAttractions ?? [];
      const openHours = dailyWorkingHours({ span: "00-24" });
      cafe.workingHours = openHours;
      courtyard.workingHours = openHours;
      museum.warnings = ["MISSING_TRANSFER"];
      courtyard.warnings = ["PERMANENTLY_CLOSED"];
      saved.days[1].entries.push({
        ...savedCasinoEntry,
        workingHours: dailyWorkingHours({ span: "00-24" }),
        warnings: ["UNUSABLE_SOURCE_DURATION"]
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const day = within(
      await canvas.findByRole("heading", { name: /Jun 10, 2099/ })
    );
    const badge = day.getByRole("button", { name: /2 warnings/ });
    const count = within(badge).getByText("2");
    count.scrollIntoView({ block: "center" });
    const { left, top, width, height } = count.getBoundingClientRect();
    const hit = canvasElement.ownerDocument.elementFromPoint(
      left + width / 2,
      top + height / 2
    );
    await expect(hit?.closest("button")).toBe(badge);
    await user.click(count);
    const details = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: /Jun 10, 2099: 2 warnings/
      })
    );
    const [transfer, member] = details.getAllByRole("listitem");
    await waitFor(() =>
      expect(within(transfer).getByText("Missing transfer")).toBeVisible()
    );
    await expect(within(transfer).getByText("Museum to Garden")).toBeVisible();
    await expect(within(member).getByText("Courtyard")).toBeVisible();
    await expect(within(member).getByText("In Museum")).toBeVisible();
    await expect(within(member).getByText("Permanently closed")).toBeVisible();
    await expect(details.getAllByRole("listitem")).toHaveLength(2);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(badge).toHaveFocus());
    await expect(badge).toHaveAttribute("aria-expanded", "false");

    await user.click(badge);
    await user.click(
      await overlay(canvasElement).findByRole("button", {
        name: "Go to entry: Courtyard"
      })
    );
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Courtyard" })).toHaveFocus()
    );
  }
};

export const AcceptsTwoWarningsOnOneEntryWithoutClearingThem: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = savedTimeline(
        "2099-06-20T09:00+02:00",
        "2099-06-20T11:30+02:00"
      );
      const [entry] = saved.days[0].entries.splice(0, 1);
      saved.days[10].entries.push({
        ...entry,
        visitDuration: { minMinutes: 180, maxMinutes: 240 },
        warnings: ["PERMANENTLY_CLOSED", "PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE"]
      });
      saved.checkState = "CHANGED_SINCE_LAST_CHECK";
      saved.changeNotices = [
        {
          entryId: entry.entryId,
          subject: entry.name,
          date: "2099-06-20",
          reasons: [],
          sourceBaseline: "AT_LAST_CHECK",
          sourceChanges: [
            {
              field: "PERMANENT_CLOSURE",
              baseline: "NOT_PERMANENTLY_CLOSED",
              current: "PERMANENTLY_CLOSED",
              restored: false
            }
          ]
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        (_schema, request) => {
          checkPosts(JSON.parse(request.requestBody));
          saved.lastCheckedAt = "2099-06-20T10:00:00Z";
          saved.checkContext = "warnings-accepted";
          saved.checkState = "MANUALLY_CHECKED";
          saved.changeNotices = [];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    const closure = "Permanently closed";
    const length =
      "Planned length is outside the current visit duration range.";
    await expect(
      await canvas.findByRole("button", { name: /1 change to check/ })
    ).toBeVisible();
    const warnings = await canvas.findByRole("button", { name: "2 warnings" });
    await user.click(warnings);
    const details = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    const warningTab = details.getByRole("tab", { name: "Warnings (2)" });
    await expect(warningTab).toHaveAttribute("aria-selected", "true");
    const changesTab = details.getByRole("tab", {
      name: "Changes to check (1)"
    });
    await user.click(changesTab);
    await expect(changesTab).toHaveAttribute("aria-selected", "true");
    await user.click(warningTab);
    const warningPanel = within(
      details.getByRole("tabpanel", { name: "Warnings (2)" })
    );
    await expect(warningPanel.getAllByRole("listitem")).toHaveLength(2);
    await waitFor(async () => {
      await expect(warningPanel.getByText(closure)).toBeVisible();
      await expect(warningPanel.getByText(length)).toBeVisible();
    });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(warnings).toHaveFocus());
    await user.click(warnings);
    await user.click(
      (await body.findAllByRole("button", { name: "Go to entry: Museum" }))[0]
    );

    const museum = await canvas.findByRole("listitem", { name: "Museum" });
    await waitFor(() => expect(museum).toHaveFocus());
    const day = within(canvas.getByRole("article", { name: /Jun 20, 2099/ }));
    const date = within(day.getByRole("heading", { name: /Jun 20, 2099/ }));
    await expect(
      date.getByRole("button", { name: /Jun 20, 2099: 2 warnings/ })
    ).toBeVisible();
    await expect(within(museum).getByText(closure)).toBeVisible();
    await expect(within(museum).getByText(length)).toBeVisible();

    const check = (await openCheckDetails(canvasElement, user)).getByRole(
      "button",
      { name: "Check itinerary" }
    );
    await waitFor(() =>
      expect(check).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(check);
    const confirmation = within(
      await body.findByRole("dialog", { name: "Check itinerary" })
    );
    await waitFor(() => expect(confirmation.getByText(closure)).toBeVisible());
    await expect(confirmation.getByText(length)).toBeVisible();
    await expect(
      confirmation.getByText(/does not repair or retime/)
    ).toBeVisible();
    await user.click(
      confirmation.getByRole("button", {
        name: "Accept warnings and mark checked"
      })
    );

    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(
      await canvas.findByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("11:30");
    const remaining = await canvas.findByRole("button", {
      name: "2 warnings remain"
    });
    await expect(
      canvas.queryByRole("button", { name: /changes? to check/ })
    ).not.toBeInTheDocument();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
    await expect(checkPosts).toHaveBeenCalledWith({
      checkContext: "displayed-itinerary"
    });
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toHaveAccessibleName(/Nothing has changed since\. 2 warnings remain$/);
    await user.click(remaining);
    const accepted = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    await expect(
      accepted.getByRole("tab", { name: "Warnings (2)" })
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      accepted.queryByRole("button", { name: "Check itinerary" })
    ).not.toBeInTheDocument();
  }
};

function savedAdmissionExample(start: string, end: string): ItineraryFixture {
  const date = "2099-06-10";
  const saved = itineraryFixture(date, date);
  const museum = hoursVisit(
    42,
    "Museum",
    `${date}T${start}`,
    `${date}T${end}`,
    dailyWorkingHours({
      opens: "09:00",
      closes: "18:00",
      lastAdmission: "17:00"
    })
  );
  museum.warnings = ["UNUSABLE_SOURCE_DURATION"];
  saved.days[0].entries.push(museum);
  saved.timeZone = "Europe/Rome";
  saved.lastCheckedAt = "2099-06-01T10:00:00Z";
  saved.checkState = "CHANGED_SINCE_LAST_CHECK";
  saved.checkContext = `${start}-${end}`;
  saved.changeNotices = [
    {
      entryId: museum.entryId,
      date,
      subject: museum.name,
      reasons: ["START_CHANGED"]
    }
  ];
  return saved;
}

export const KeepsWarningRowsTogetherUntilTheSavedRead: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      server.get(itineraryUrl, () => savedAdmissionExample("17:15", "18:15"), {
        timing: 0
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    timingPuts.mockClear();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const row = await canvas.findByRole("listitem", { name: "Museum" });
    const museum = within(row);
    const end = museum.getByRole("textbox", { name: "End clock for Museum" });
    const duration = "Missing or invalid visit duration.";
    const admission = "Last admission 17:00. Planned start 17:15.";
    const closure = "Closes at 18:00. Planned end 18:15.";
    const twoWarnings = { name: "2 warnings" };
    await user.click(await canvas.findByRole("button", twoWarnings));
    const details = within(
      await body.findByRole("dialog", { name: "Itinerary check details" })
    );
    const warnings = within(
      details.getByRole("tabpanel", { name: "Warnings (2)" })
    );
    const [durationRow, hoursRow] = warnings.getAllByRole("listitem");
    await expect(durationRow).toHaveTextContent(duration);
    await expect(hoursRow).toHaveTextContent(admission);
    await expect(hoursRow).toHaveTextContent(closure);
    await expect(warnings.getAllByRole("listitem")).toHaveLength(2);
    await closeCheckDetails(canvasElement, user, details);

    const obsoleteRead = Promise.withResolvers<ResponseData>();
    const saveReply = Promise.withResolvers<ResponseData>();
    const failedRead = Promise.withResolvers<ResponseData>();
    server.pretender.get(itineraryUrl, () => obsoleteRead.promise, false);
    server.pretender.put(
      `${entryUrl}/end`,
      (request) => {
        timingPuts(JSON.parse(request.requestBody));
        return saveReply.promise;
      },
      false
    );
    const readMarker = row.closest("[aria-busy]");
    const showingPrevious = "Showing previous itinerary.";
    const stale = "Previous itinerary may be out of date.";
    try {
      await user.click(
        canvas.getByRole("button", { name: "Refresh itinerary" })
      );
      await waitFor(() =>
        expect(readMarker).toHaveAttribute("aria-busy", "true")
      );
      await expect(canvas.queryByText(showingPrevious)).not.toBeInTheDocument();
      await user.clear(end);
      await user.type(end, "17:45{Enter}");
      await expect(
        await museum.findByRole("progressbar", {
          name: "Saving entry change..."
        })
      ).toBeVisible();
      await expect(await canvas.findByText(showingPrevious)).toBeVisible();
      await expect(end).toHaveValue("18:15");
      await expect(canvas.getByRole("button", twoWarnings)).toBeVisible();

      obsoleteRead.resolve([
        200,
        { "Content-Type": "application/json" },
        JSON.stringify(savedAdmissionExample("17:00", "17:30"))
      ]);
      await waitFor(() =>
        expect(readMarker).toHaveAttribute("aria-busy", "false")
      );
      await expect(museum.getByText(closure, { exact: false })).toBeVisible();
      await expect(canvas.getByRole("button", twoWarnings)).toBeVisible();

      server.pretender.get(itineraryUrl, () => failedRead.promise, false);
      saveReply.resolve([204, {}, ""]);
      await expect(
        await museum.findByRole("progressbar", {
          name: "Loading saved entry..."
        })
      ).toBeVisible();
      await expect(canvas.getByText(showingPrevious)).toBeVisible();
      await expect(end).toHaveValue("18:15");
      await expect(canvas.getByRole("button", twoWarnings)).toBeVisible();

      failedRead.resolve([503, {}, ""]);
      await expect(await canvas.findByText(stale)).toBeVisible();
      await expect(museum.getByText(closure, { exact: false })).toBeVisible();
      await expect(canvas.getByRole("button", twoWarnings)).toBeVisible();
      await expect(
        canvas.getByRole("button", { name: /Jun 10, 2099: 2 warnings/ })
      ).toBeVisible();
    } finally {
      obsoleteRead.resolve([503, {}, ""]);
      saveReply.resolve([204, {}, ""]);
      failedRead.resolve([503, {}, ""]);
    }

    const shortened = savedAdmissionExample("17:15", "17:45");
    server.get(itineraryUrl, () => shortened, { timing: 0 });
    await user.click(canvas.getByRole("button", { name: /^Refresh$/ }));
    await waitFor(() => expect(end).toHaveValue("17:45"));
    await expect(museum.getByText(admission, { exact: false })).toBeVisible();
    await expect(
      museum.queryByText(closure, { exact: false })
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText(stale)).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", twoWarnings)).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: /Jun 10, 2099: 2 warnings/ })
    ).toBeVisible();
    await expect(timingPuts.mock.calls).toEqual([
      [{ endDate: "2099-06-10", endTime: "17:45" }]
    ]);

    const saved = savedAdmissionExample("17:00", "17:30");
    server.put(
      `${entryUrl}/start`,
      (_schema, request) => {
        timingPuts(JSON.parse(request.requestBody));
        server.get(itineraryUrl, () => saved, { timing: 0 });
        return new MirageResponse(204);
      },
      { timing: 0 }
    );
    const start = museum.getByRole("textbox", {
      name: "Start clock for Museum"
    });
    await user.clear(start);
    await user.type(start, "17:00{Enter}");
    await expect(
      await canvas.findByRole("button", { name: "1 warning" })
    ).toBeVisible();
    await expect(end).toHaveValue("17:30");
    await expect(
      museum.queryByText(admission, { exact: false })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /Jun 10, 2099: 1 warning/ })
    ).toBeVisible();
    await expect(timingPuts).toHaveBeenLastCalledWith({ startTime: "17:00" });
    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toHaveAccessibleName(/1 change to check/);
  }
};

export const ReopensWithOneAcceptedHoursWarning: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = savedAdmissionExample("17:15", "17:45");
      saved.days[0].entries[0].warnings = [];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/check`,
        (_schema, request) => {
          checkPosts(JSON.parse(request.requestBody));
          saved.checkState = "MANUALLY_CHECKED";
          saved.lastCheckedAt = "2099-06-10T16:00:00Z";
          saved.changeNotices = [];
          saved.checkContext = "checked";
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const check = await openCheckDetails(canvasElement, user);
    const checkItinerary = check.getByRole("button", {
      name: "Check itinerary"
    });
    await waitFor(() =>
      expect(checkItinerary).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(checkItinerary);
    const confirmation = await overlay(canvasElement).findByRole("dialog", {
      name: "Check itinerary"
    });
    const review = within(confirmation);
    await expect(review.getAllByRole("listitem")).toHaveLength(1);
    await waitFor(() =>
      expect(
        review.getByText("Last admission 17:00. Planned start 17:15.")
      ).toBeVisible()
    );
    await user.click(
      review.getByRole("button", { name: "Accept warnings and mark checked" })
    );
    await waitForModalToClose(canvasElement, confirmation);
    await expect(
      await canvas.findByRole("button", { name: "1 warning remains" })
    ).toBeVisible();

    await reopenTrip(canvas, user);
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "1 warning remains" })
    ).toBeVisible();
    await expect(checkPosts.mock.calls).toEqual([
      [{ checkContext: "17:15-17:45" }]
    ]);
  }
};

const museumClosesAtFive = dailyWorkingHours({
  opens: "09:00",
  closes: "17:00"
});
const cityMuseumHours: WorkingHoursDto = {
  ...museumClosesAtFive,
  week: { ...museumClosesAtFive.week, MONDAY: { state: "CLOSED" } }
};

export const UpdatesWarningsAfterATransferSwapAndHoursCorrection: Story = {
  parameters: {
    trip: { ...nightMuseumTrip, fromDate: closedMonday, toDate: openTuesday },
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      dayMoveWrites.mockClear();
      boardHours.mockClear();
      const saved = itineraryFixture(closedMonday, openTuesday);
      saved.timeZone = "Europe/Rome";
      const [monday, tuesday] = saved.days;
      const alwaysOpen = dailyWorkingHours({ span: "00-24" });
      const square = hoursVisit(
        41,
        "Market Square",
        `${closedMonday}T10:00`,
        `${closedMonday}T10:30`,
        alwaysOpen
      );
      const roseGarden = hoursVisit(
        42,
        "Rose Garden",
        `${openTuesday}T15:15`,
        `${openTuesday}T15:45`,
        alwaysOpen
      );
      const museum = hoursVisit(
        43,
        "City Museum",
        `${openTuesday}T16:00`,
        `${openTuesday}T17:00`,
        cityMuseumHours
      );
      roseGarden.outgoingTransfer = {
        fromEntryId: roseGarden.entryId,
        toEntryId: museum.entryId,
        steps: [{ mode: "WALKING", minutes: 15 }]
      };
      monday.entries = [square];
      tuesday.entries = [roseGarden, museum];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${itineraryUrl}/transfers/42/43`,
        (_schema, request) => {
          const change: UpdateItineraryTransferRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(change);
          roseGarden.outgoingTransfer = {
            fromEntryId: 42,
            toEntryId: 43,
            ...change
          };
          museum.timing.start = `${openTuesday}T16:30+02:00`;
          museum.timing.end = `${openTuesday}T17:30+02:00`;
          saved.checkState = "CHANGED_SINCE_LAST_CHECK";
          saved.lastCheckedAt = "2027-06-26T14:00:00Z";
          saved.changeNotices = [
            {
              entryId: museum.entryId,
              subject: museum.name,
              date: openTuesday,
              reasons: ["FOLLOWING_STARTS_PUSHED"]
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.post(
        `${itineraryUrl}/days/${openTuesday}/move`,
        (_schema, request) => {
          dayMoveWrites(JSON.parse(request.requestBody));
          roseGarden.timing.start = `${closedMonday}T15:15+02:00`;
          roseGarden.timing.end = `${closedMonday}T15:45+02:00`;
          museum.timing.start = `${closedMonday}T16:30+02:00`;
          museum.timing.end = `${closedMonday}T17:30+02:00`;
          square.timing.start = `${openTuesday}T10:00+02:00`;
          square.timing.end = `${openTuesday}T10:30+02:00`;
          monday.entries = [roseGarden, museum];
          tuesday.entries = [square];
          saved.changeNotices[0].date = closedMonday;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      const boardUrl = "http://localhost:8080/trips/1/attractions";
      server.get(
        boardUrl,
        () => [
          {
            ...SAVED_ATTRACTIONS[0],
            attractionId: museum.attractionId,
            attractionName: museum.name,
            cityName: "Rome",
            regionName: "Lazio",
            countryName: "Italy",
            attractionCategory: museum.category,
            workingHours: museum.workingHours
          } satisfies TripAttractionFromServer
        ],
        { timing: 0 }
      );
      server.put(
        `${boardUrl}/43/working-hours`,
        (_schema, request) => {
          const change: UpdateTripAttractionWorkingHoursRequest = JSON.parse(
            request.requestBody
          );
          boardHours(change);
          museum.workingHours = change.workingHours ?? undefined;
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    const monday = "Monday, Jun 28, 2027";
    const tuesday = "Tuesday, Jun 29, 2027";
    const museumName = { name: "City Museum" };
    const oneWarning = { name: /^1 warning$/ };
    const transferName = {
      name: "Edit transfer from Rose Garden to City Museum"
    };
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pager = within(
      await canvas.findByRole("navigation", {
        name: "Itinerary day navigation"
      })
    );
    await user.click(pager.getByRole("button", { name: /^Days? .* of 2$/ }));
    await user.click(await body.findByRole("menuitem", { name: tuesday }));
    const tuesdayDay = within(
      await canvas.findByRole("article", { name: tuesday })
    );
    await expect(
      canvas.queryByRole("button", oneWarning)
    ).not.toBeInTheDocument();

    await user.click(await tuesdayDay.findByRole("button", transferName));
    const transferDialog = await body.findByRole("dialog", {
      name: "Transfer from Rose Garden to City Museum"
    });
    const transfer = within(transferDialog);
    const minutes = transfer.getByRole("textbox", { name: "Minutes" });
    await expect(minutes).toHaveValue("15");
    await user.clear(minutes);
    await user.type(minutes, "45");
    await user.click(transfer.getByRole("button", { name: "Save transfer" }));
    await waitForModalToClose(canvasElement, transferDialog);
    await expect(compositionWrites.mock.calls).toEqual([
      [{ steps: [{ mode: "WALKING", minutes: 45 }] }]
    ]);
    await expect(await canvas.findByRole("button", oneWarning)).toBeVisible();
    const delayed = within(tuesdayDay.getByRole("listitem", museumName));
    const closingWarning = "Closes at 17:00. Planned end 17:30.";
    await expect(delayed.getByText(closingWarning)).toBeVisible();
    await expect(
      delayed.getByRole("textbox", { name: "Start clock for City Museum" })
    ).toHaveValue("16:30");
    await expect(
      tuesdayDay.getByRole("button", { name: `${tuesday}: 1 warning` })
    ).toBeVisible();
    await waitFor(() =>
      expect(tuesdayDay.getByRole("button", transferName)).toHaveFocus()
    );
    await expect(body.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(
      tuesdayDay.getByRole("button", { name: `Actions for ${tuesday}` })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Move plans to" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 28, 2027.*Swap/ })
    );
    const mondayDay = within(
      await canvas.findByRole("article", { name: monday })
    );
    const swapped = within(await mondayDay.findByRole("listitem", museumName));
    await expect(swapped.getByText("Closed on Mon 28 Jun.")).toBeVisible();
    await expect(swapped.queryByText(closingWarning)).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", oneWarning)).toBeVisible();
    await expect(
      mondayDay.getByRole("button", { name: `${monday}: 1 warning` })
    ).toBeVisible();
    await waitFor(() =>
      expect(mondayDay.getByRole("heading", { name: monday })).toHaveFocus()
    );
    await expect(dayMoveWrites.mock.calls).toEqual([
      [{ targetDate: closedMonday }]
    ]);

    await user.click(canvas.getByRole("button", { name: "Edit" }));
    const card = within(
      (await canvas.findByRole("link", museumName)).closest("li")!
    );
    await expect(canvas.getByRole("button", oneWarning)).toBeVisible();
    await user.click(card.getByTitle("Edit working hours"));
    await user.clear(card.getByRole("textbox", { name: "Working hours" }));
    await user.paste("Mon 09-18; Tue-Sun 09-17");
    await user.click(
      card.getByRole("button", {
        name: "Save Mon 09:00\u201318:00; Tue-Sun 09:00\u201317:00"
      })
    );
    await waitFor(() =>
      expect(canvas.queryByRole("button", oneWarning)).not.toBeInTheDocument()
    );
    await expect(boardHours.mock.calls).toEqual([
      [
        {
          workingHours: {
            ...cityMuseumHours,
            week: {
              ...cityMuseumHours.week,
              MONDAY: { periods: [{ opens: "09:00", closes: "18:00" }] }
            }
          }
        }
      ]
    ]);
    await expect(
      await findCheckSign(canvasElement, "Changed since last check")
    ).toHaveAccessibleName(/1 change to check/);

    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    const corrected = within(
      await canvas.findByRole("article", { name: monday })
    );
    await expect(corrected.getByRole("listitem", museumName)).toBeVisible();
    await expect(
      corrected.queryByRole("button", { name: `${monday}: 1 warning` })
    ).not.toBeInTheDocument();
    await expect(
      corrected.queryByText("Closed on Mon 28 Jun.")
    ).not.toBeInTheDocument();
  }
};

export const RefreshesAStaleCheckBeforeAllowingFreshConfirmation: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      const saved = savedTimeline(
        "2099-06-10T09:00+02:00",
        "2099-06-10T09:30+02:00"
      );
      delete saved.lastCheckedAt;
      saved.checkState = "NOT_YET_CHECKED";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      const replies = [
        () => {
          saved.checkContext = "after-catalogue-edit";
          saved.changeNotices = [
            {
              entryId: 42,
              subject: "Museum",
              date: "2099-06-10",
              reasons: [],
              sourceBaseline: "WHEN_SCHEDULED",
              sourceChanges: [
                {
                  field: "CATALOGUE_TIP",
                  current: "Use the east gate",
                  restored: false
                }
              ]
            }
          ];
          return new MirageResponse(
            409,
            {},
            {
              errorCode: "ITINERARY_CHECK_STALE",
              errorMessage:
                "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."
            }
          );
        },
        () => {
          saved.lastCheckedAt = "2026-11-26T09:00:00Z";
          saved.checkContext = "after-check";
          saved.changeNotices = [];
          saved.checkState = "MANUALLY_CHECKED";
          return new MirageResponse(204);
        }
      ];
      server.post(
        `${itineraryUrl}/check`,
        (_schema, request) => {
          checkPosts(JSON.parse(request.requestBody));
          return replies.shift()?.() ?? new MirageResponse(500);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const check = (await openCheckDetails(canvasElement, user)).getByRole(
      "button",
      { name: "Check itinerary" }
    );
    await waitFor(() =>
      expect(check).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(check);
    await user.click(
      await body.findByRole("button", { name: "Mark as checked" })
    );

    const refresh = await canvas.findByRole("button", {
      name: "Refresh before checking"
    });
    await expect(
      canvas.getByText(/The itinerary or its attraction sources changed/)
    ).toBeVisible();
    const stale = await openCheckDetails(canvasElement, user);
    const blocked = stale.getByRole("button", { name: "Check itinerary" });
    await expect(blocked).toHaveAccessibleDescription(
      "Refresh the itinerary before confirming again."
    );
    await expect(blocked).toHaveAttribute("aria-disabled", "true");
    await closeCheckDetails(canvasElement, user, stale);
    await user.click(refresh);

    await expect(
      await canvas.findByRole("button", { name: /1 change to check/ })
    ).toBeVisible();
    await expect(
      await findCheckSign(canvasElement, "Not yet checked")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenCalledTimes(1);
    await expect(checkPosts).toHaveBeenCalledWith({
      checkContext: "displayed-itinerary"
    });
    const refreshed = await openCheckDetails(canvasElement, user);
    await waitFor(() => expect(refreshed.getByText("Museum")).toBeVisible());
    await user.click(
      refreshed.getByRole("button", { name: "Check itinerary" })
    );
    await user.click(
      await body.findByRole("button", { name: "Mark as checked" })
    );
    await expect(
      await findCheckSign(canvasElement, "Manually checked")
    ).toBeVisible();
    await expect(checkPosts).toHaveBeenNthCalledWith(2, {
      checkContext: "after-catalogue-edit"
    });
  }
};

export const NewerDataRequiresAFreshCheckConfirmation: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      checkPosts.mockClear();
      server.get(itineraryUrl, () => {
        const saved = savedTimeline(
          "2099-06-10T09:00+02:00",
          "2099-06-10T09:30+02:00"
        );
        delete saved.lastCheckedAt;
        saved.checkState = "NOT_YET_CHECKED";
        return saved;
      });
      server.post(`${itineraryUrl}/check`, () => {
        checkPosts();
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await canvas.findByRole("listitem", { name: "Museum" });
    const check = (await openCheckDetails(canvasElement, user)).getByRole(
      "button",
      { name: "Check itinerary" }
    );
    await waitFor(() =>
      expect(check).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(check);
    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Check itinerary"
      })
    );
    const confirm = dialog.getByRole("button", { name: "Mark as checked" });
    const newer = savedTimeline(
      "2099-06-10T10:00+02:00",
      "2099-06-10T10:30+02:00"
    );
    delete newer.lastCheckedAt;
    newer.checkState = "NOT_YET_CHECKED";
    newer.days[0].entries[0].name = "Renamed Museum";
    server.get(itineraryUrl, () => newer);
    const document = canvasElement.ownerDocument;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible"
    });
    try {
      fireEvent(document, new Event("visibilitychange"));
      await dialog.findByText(
        "Refresh the itinerary to review the newer data before checking it."
      );
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await user.click(confirm);
    await expect(checkPosts).not.toHaveBeenCalled();

    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await user.click(
      await canvas.findByRole("button", { name: "Refresh itinerary" })
    );
    await expect(
      await canvas.findByRole("listitem", { name: "Renamed Museum" })
    ).toBeVisible();
    await expect(
      (await openCheckDetails(canvasElement, user)).getByRole("button", {
        name: "Check itinerary"
      })
    ).not.toHaveAttribute("aria-disabled", "true");
  }
};

export const OpensTheSavedItineraryAndSavesTheSuggestedClockOnBlur: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2099-10-25",
      toDate: "2099-10-25",
      hasItineraryEntries: true
    },
    configureTripServer: (server: Server) => {
      schedulingPosts.mockClear();
      const saved = itineraryFixture("2099-10-25", "2099-10-25", [
        {
          attractionId: 42,
          name: "Market steps",
          place: "Florence",
          attractionGroup: "SECONDARY",
          mustVisit: false,
          category: "HISTORIC_SITE",
          infoFrom: "Lonely Planet",
          visitDuration: { minMinutes: 0, maxMinutes: 0 }
        }
      ]);
      saved.timeZone = "Europe/Belgrade";
      saved.days[0].entries = [
        {
          entryId: 21,
          attractionId: 41,
          name: "Garden",
          category: "PARK",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          timing: {
            zone: "Europe/Belgrade",
            start: "2099-10-25T02:30+02:00",
            end: "2099-10-25T02:30+01:00"
          }
        }
      ];
      const timing = {
        zone: "Europe/Belgrade",
        start: "2099-10-25T02:30+02:00",
        end: "2099-10-25T02:30+02:00"
      };
      server.get("http://localhost:8080/trips/1/itinerary", () => saved);
      server.post(schedulingUrl, (_schema, request) => {
        schedulingPosts(JSON.parse(request.requestBody));
        saved.days[0].entries.unshift({
          entryId: 22,
          attractionId: 42,
          name: "Market steps",
          category: "HISTORIC_SITE",
          infoFrom: "Lonely Planet",
          attractionGroup: "SECONDARY",
          mustVisit: false,
          fixedStart: false,
          warnings: [],
          timing
        });
        saved.unscheduledAttractions = [];
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await expect(
      await canvas.findByRole("button", { name: "Itinerary" })
    ).toHaveAttribute("aria-current", "step");
    const day = within(await canvas.findByRole("list", { name: "Main path" }));
    const garden = within(day.getByRole("listitem", { name: "Garden" }));
    const start = garden.getByRole("textbox", {
      name: "Start clock for Garden"
    });
    const end = garden.getByRole("textbox", { name: "End clock for Garden" });
    await expect(start).toBeVisible();
    await expect(start).toHaveValue("02:30");
    await expect(end).toBeVisible();
    await expect(end).toHaveValue("02:30");
    await expect(garden.getByText("UTC+02:00")).toBeVisible();
    await expect(garden.getByText("UTC+01:00")).toBeVisible();
    await expect(garden.queryByText("Brief stop")).not.toBeInTheDocument();
    await user.click(
      await canvas.findByRole("button", { name: "Add Market steps" })
    );
    await user.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: /Oct 25, 2099/
      })
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Market steps" })
    );
    const clock = draft.getByLabelText("Start clock");
    await expect(clock).toHaveValue("02:30");
    await expect(clock).toHaveFocus();
    await expect(schedulingPosts).not.toHaveBeenCalled();

    await user.tab();
    const stop = within(
      await day.findByRole("listitem", { name: "Market steps" })
    );
    await expect(stop.getByText("Brief stop")).toBeVisible();
    const stopClock = stop.getByRole("textbox", {
      name: "Start clock for Market steps"
    });
    await expect(stopClock).toBeVisible();
    await expect(stopClock).toHaveValue("02:30");
    await expect(
      stop.queryByRole("textbox", { name: "End clock for Market steps" })
    ).not.toBeInTheDocument();
    await expect(stop.getByText("If passing by")).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Add Market steps" })
    ).not.toBeInTheDocument();
    await expect(schedulingPosts).toHaveBeenCalledTimes(1);
    await expect(schedulingPosts).toHaveBeenCalledWith({
      attractionId: 42,
      date: "2099-10-25",
      startTime: "02:30"
    });
  }
};

export const EditsTheSuggestedStartBeforeSavingOnBlur: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      ...ITINERARY_TRIP,
      fromDate: "2099-06-10",
      toDate: "2099-06-10",
      hasItineraryEntries: true
    },
    configureTripServer: (server: Server) => {
      schedulingPosts.mockClear();
      const date = "2099-06-10";
      const zone = "Europe/Paris";
      const saved = itineraryFixture(date, date, [
        {
          attractionId: 42,
          name: "Louvre",
          place: "Paris",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          visitDuration: { minMinutes: 90, maxMinutes: 90 }
        }
      ]);
      saved.timeZone = zone;
      saved.days[0].entries = [
        {
          entryId: 21,
          attractionId: 41,
          name: "Eiffel Tower",
          category: "HISTORIC_SITE",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: `${date}T09:00+02:00`,
            end: `${date}T11:00+02:00`
          }
        }
      ];
      const refreshFailures: MirageResponse[] = [];
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () => refreshFailures.shift() ?? saved
      );
      server.post(schedulingUrl, (_schema, request) => {
        schedulingPosts(JSON.parse(request.requestBody));
        saved.days[0].entries.push({
          entryId: 22,
          attractionId: 42,
          name: "Louvre",
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          timing: {
            zone,
            start: `${date}T11:45+02:00`,
            end: `${date}T13:15+02:00`
          }
        });
        saved.unscheduledAttractions = [];
        refreshFailures.push(new MirageResponse(503));
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const user = setupUser();
    const addLouvre = async (): Promise<HTMLElement> => {
      await user.click(
        await canvas.findByRole("button", { name: "Add Louvre" })
      );
      await user.click(
        await body.findByRole("menuitem", { name: /Jun 10, 2099/ })
      );
      return canvas.findByRole("form", { name: "Add Louvre" });
    };
    const canceled = within(await addLouvre());
    await expect(canceled.getByLabelText("Start clock")).toHaveFocus();
    await user.click(canceled.getByRole("button", { name: "Cancel" }));
    await expect(
      canvas.queryByRole("form", { name: "Add Louvre" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Add Louvre" })
    ).toHaveFocus();
    await expect(schedulingPosts).not.toHaveBeenCalled();

    const dismissed = within(await addLouvre());
    await expect(dismissed.getByLabelText("Start clock")).toHaveFocus();
    await user.keyboard("{Escape}");
    await expect(
      canvas.queryByRole("form", { name: "Add Louvre" })
    ).not.toBeInTheDocument();
    await expect(schedulingPosts).not.toHaveBeenCalled();

    const draft = within(await addLouvre());
    const clock = draft.getByLabelText("Start clock");
    await expect(clock).toHaveValue("11:00");
    await expect(clock).toHaveFocus();
    fireEvent.change(clock, { target: { value: "11:45" } });
    await expect(clock).toHaveValue("11:45");
    await expect(schedulingPosts).not.toHaveBeenCalled();
    await user.click(canvas.getByRole("listitem", { name: "Eiffel Tower" }));

    await expect(
      await canvas.findByText(/The itinerary couldn't be refreshed/)
    ).toBeVisible();
    await expect(
      canvas.getByText("Louvre is saved in the itinerary.")
    ).toBeVisible();
    await expect(
      canvas.queryByRole("form", { name: "Add Louvre" })
    ).not.toBeInTheDocument();
    await user.click(canvas.getByRole("button", { name: "Refresh itinerary" }));
    const louvre = within(
      await canvas.findByRole("listitem", { name: "Louvre" })
    );
    const start = louvre.getByRole("textbox", {
      name: "Start clock for Louvre"
    });
    await expect(start).toBeVisible();
    await expect(start).toHaveValue("11:45");
    await expect(schedulingPosts).toHaveBeenCalledTimes(1);
    await expect(schedulingPosts).toHaveBeenCalledWith({
      attractionId: 42,
      date: "2099-06-10",
      startTime: "11:45"
    });
  }
};

export const InspectsSavedItineraryBeforeRetryingAnUnconfirmedEntry: Story = {
  parameters: {
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 42,
        attractionName: "Art museum",
        attractionCategory: "ART_MUSEUM",
        cityName: "Florence",
        regionName: "Tuscany",
        countryName: "Italy"
      }
    ],
    configureTripServer: (server: Server) => {
      schedulingPosts.mockClear();
      const day = "2099-06-10";
      const original = itineraryFixture(day, day, [
        {
          attractionId: 42,
          name: "Art museum",
          place: "Florence",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          visitDuration: { minMinutes: 120, maxMinutes: 180 }
        }
      ]);
      const timing = {
        zone: "Europe/Belgrade",
        start: `${day}T09:00+02:00`,
        end: `${day}T09:45+02:00`
      };
      const saved = itineraryFixture(day, day);
      saved.timeZone = timing.zone;
      saved.days[0].entries = [
        {
          entryId: 21,
          attractionId: 42,
          name: "Art museum",
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          visitDuration: { minMinutes: 30, maxMinutes: 45 },
          timing
        }
      ];
      let current = original;
      const inspectionFailures: MirageResponse[] = [];
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () => inspectionFailures.shift() ?? current
      );
      const writes = [
        () =>
          new MirageResponse(
            400,
            {},
            {
              errorCode: "BAD_REQUEST",
              errorMessage:
                "Enter the required details to add this attraction.",
              schedulingInputs: { requiredInputs: ["VISIT_DURATION"] }
            }
          ),
        () => {
          inspectionFailures.push(new MirageResponse(503));
          return new MirageResponse(503);
        },
        () => {
          current = saved;
          return new MirageResponse(204);
        }
      ];
      server.post(schedulingUrl, (_schema, request) => {
        schedulingPosts(JSON.parse(request.requestBody));
        return writes.shift()?.() ?? new MirageResponse(500);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Add Art museum" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: /Jun 10, 2099/ })
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Art museum" })
    );
    await expect(draft.getByText("Planned length: 180 min")).toBeVisible();
    fireEvent.change(await draft.findByLabelText("Start clock"), {
      target: { value: "09:00" }
    });
    await user.type(
      draft.getByLabelText("Itinerary time zone"),
      "Europe/Belgrade"
    );
    await user.click(draft.getByRole("button", { name: "Add to day" }));
    await expect(schedulingPosts).toHaveBeenCalledTimes(1);
    await expect(schedulingPosts).toHaveBeenCalledWith({
      attractionId: 42,
      date: "2099-06-10",
      startTime: "09:00",
      timeZone: "Europe/Belgrade"
    });
    const duration = await draft.findByLabelText("Visit duration");
    await expect(
      draft.queryByText("Planned length: 180 min")
    ).not.toBeInTheDocument();
    await user.type(duration, "30-45m");
    await user.click(draft.getByRole("button", { name: "Add to day" }));

    await user.click(
      await draft.findByRole("button", { name: "Inspect saved itinerary" })
    );
    await draft.findByText(
      "The saved itinerary couldn't be loaded. Try inspecting it again."
    );
    await expect(
      draft.queryByRole("button", { name: "Add to day" })
    ).not.toBeInTheDocument();
    await user.click(
      draft.getByRole("button", { name: "Inspect saved itinerary" })
    );
    await draft.findByText(
      /The saved itinerary does not contain this attraction/
    );
    await expect(draft.getByLabelText("Visit duration")).toHaveValue("30-45m");
    await expect(schedulingPosts).toHaveBeenCalledTimes(2);
    const request = {
      attractionId: 42,
      date: "2099-06-10",
      startTime: "09:00",
      visitDuration: { minMinutes: 30, maxMinutes: 45 },
      timeZone: "Europe/Belgrade"
    };
    await expect(schedulingPosts).toHaveBeenNthCalledWith(2, request);

    await user.click(draft.getByRole("button", { name: "Add to day" }));
    await expect(
      await canvas.findByRole("listitem", { name: "Art museum" })
    ).toBeVisible();
    await expect(schedulingPosts).toHaveBeenCalledTimes(3);
    await expect(schedulingPosts).toHaveBeenNthCalledWith(3, request);
    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await expect(
      await canvas.findByText("30m-45m", { exact: true })
    ).toBeVisible();
  }
};

export const InspectsALostSuccessfulAdditionWithoutSubmittingAgain: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      schedulingPosts.mockClear();
      let saved = compositionTimeline();
      delete saved.lastCheckedAt;
      saved.checkState = "NOT_YET_CHECKED";
      const scheduled = timelineWithScheduledLunaCafe(saved, {
        start: "08:00",
        end: "08:30",
        index: 0
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(schedulingUrl, (_schema, request) => {
        schedulingPosts(JSON.parse(request.requestBody));
        saved = scheduled;
        return new MirageResponse(503);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Add Luna Cafe" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: /Jun 10, 2099/
      })
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Luna Cafe" })
    );
    fireEvent.change(draft.getByLabelText("Start clock"), {
      target: { value: "08:00" }
    });
    await user.click(draft.getByRole("button", { name: "Add to day" }));
    const inspect = await draft.findByRole("button", {
      name: "Inspect saved itinerary"
    });
    const details = await openCheckDetails(canvasElement, user);
    await expect(
      details.getByRole("button", { name: "Check itinerary" })
    ).toHaveAttribute("aria-disabled", "true");
    await closeCheckDetails(canvasElement, user, details);

    await user.click(canvas.getByRole("button", { name: "Refresh itinerary" }));
    await canvas.findByText(/Newer itinerary data is available/);
    await expect(inspect).toBeVisible();
    await expect(draft.getByLabelText("Start clock")).toHaveValue("08:00");
    await expect(
      canvas.queryByRole("listitem", { name: "Luna Cafe" })
    ).not.toBeInTheDocument();

    await user.click(inspect);
    await expectLunaCafeScheduled(canvas, "08:00");
    await expect(schedulingPosts).toHaveBeenCalledTimes(1);
  }
};

export const ATripWithSavedEntriesStillOpensInReviewAfterTheTrip: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: { ...ITINERARY_TRIP, hasItineraryEntries: true }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Review" })
    ).toHaveAttribute("aria-current", "step");
  }
};

export const KeepsAnInvalidSpringClockAndSavesTheFirstFallOccurrenceWithoutAPrompt: Story =
  {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      trip: { ...ITINERARY_TRIP, fromDate: "2027-03-28", toDate: "2027-10-31" },
      configureTripServer: (server: Server) => {
        schedulingPosts.mockClear();
        // Only the two dates exercised here; the server's timing is not simulated in the browser.
        const original = itineraryFixture("2027-03-28", "2027-03-28", [
          {
            attractionId: 42,
            name: "Art museum",
            place: "Florence",
            attractionGroup: "PRIMARY",
            mustVisit: true,
            category: "ART_MUSEUM",
            infoFrom: "Lonely Planet",
            visitDuration: { minMinutes: 30, maxMinutes: 30 }
          }
        ]);
        original.days.push({
          id: 2,
          date: "2027-10-31",
          entries: [],
          statistics: emptyDayStatistics
        });
        original.timeZone = "Europe/Belgrade";
        const saved = structuredClone(original);
        saved.unscheduledAttractions = [];
        saved.days[1].entries.push({
          entryId: 21,
          attractionId: 42,
          name: "Art museum",
          category: "ART_MUSEUM",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          timing: {
            zone: "Europe/Belgrade",
            start: "2027-10-31T02:30+02:00",
            end: "2027-10-31T02:00+01:00"
          }
        });
        let current = original;
        server.get(itineraryUrl, () => current);
        const writes = [
          () =>
            new MirageResponse(
              400,
              {},
              {
                errorCode: "BAD_REQUEST",
                errorMessage:
                  "That start clock does not occur in Europe/Belgrade on this date. Choose another time."
              }
            ),
          () => {
            current = saved;
            return new MirageResponse(204);
          }
        ];
        server.post(schedulingUrl, (_schema, request) => {
          schedulingPosts(JSON.parse(request.requestBody));
          return writes.shift()?.() ?? new MirageResponse(500);
        });
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const body = within(canvasElement.ownerDocument.body);
      const user = setupUser();
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      await user.click(
        await canvas.findByRole("button", { name: "Add Art museum" })
      );
      await user.click(
        await body.findByRole("menuitem", { name: /Mar 28, 2027/ })
      );
      const spring = within(
        await canvas.findByRole("form", { name: "Add Art museum" })
      );
      fireEvent.change(await spring.findByLabelText("Start clock"), {
        target: { value: "02:30" }
      });
      await user.click(spring.getByRole("button", { name: "Add to day" }));
      await expect(
        await spring.findByText(/That start clock does not occur/)
      ).toBeVisible();
      await expect(spring.getByLabelText("Start clock")).toHaveValue("02:30");
      await user.click(spring.getByRole("button", { name: "Cancel" }));

      await user.click(canvas.getByRole("button", { name: "Add Art museum" }));
      await user.click(
        await body.findByRole("menuitem", { name: /Oct 31, 2027/ })
      );
      const fall = within(
        await canvas.findByRole("form", { name: "Add Art museum" })
      );
      fireEvent.change(await fall.findByLabelText("Start clock"), {
        target: { value: "02:30" }
      });
      await user.click(fall.getByRole("button", { name: "Add to day" }));
      const museum = within(
        await canvas.findByRole("listitem", { name: "Art museum" })
      );
      const start = museum.getByRole("textbox", {
        name: "Start clock for Art museum"
      });
      const end = museum.getByRole("textbox", {
        name: "End clock for Art museum"
      });
      await expect(start).toBeVisible();
      await expect(start).toHaveValue("02:30");
      await expect(end).toBeVisible();
      await expect(end).toHaveValue("02:00");
      await expect(schedulingPosts).toHaveBeenLastCalledWith({
        attractionId: 42,
        date: "2027-10-31",
        startTime: "02:30"
      });
    }
  };

export const PagesThroughTheItineraryAt768Pixels: Story = {
  parameters: { trip: ITINERARY_TRIP },
  decorators: [
    (Story) => (
      <div style={{ width: "768px", maxWidth: "100%" }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const itinerary = await canvas.findByRole("button", { name: "Itinerary" });
    await user.click(itinerary);

    const days = await canvas.findByRole("region", { name: "Itinerary days" });
    const pager = within(canvas.getByRole("region", { name: "Trip overview" }));
    await pager.findByRole("button", { name: "Day 1 of 15" });
    const [day] = within(days).getAllByRole("article");
    await expect(days.scrollWidth).toBeLessThanOrEqual(days.clientWidth);
    await expect(day.getBoundingClientRect().right).toBeCloseTo(
      days.getBoundingClientRect().right,
      0
    );
    await expect(
      within(days).getByRole("heading", { name: "Tuesday, Jun 10, 2025" })
    ).toBeVisible();
    await expect(
      pager.getByRole("button", { name: "Previous day" })
    ).toBeDisabled();

    await user.click(pager.getByRole("button", { name: "Next day" }));
    await pager.findByRole("button", { name: "Day 2 of 15" });
    await user.click(pager.getByRole("button", { name: "Previous day" }));
    await user.click(pager.getByRole("button", { name: "Day 1 of 15" }));
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: "Friday, Jun 20, 2025"
      })
    );
    await pager.findByRole("button", { name: "Day 11 of 15" });

    await user.keyboard("{Alt>}4{/Alt}");
    await expect(canvas.getByRole("button", { name: "Plan" })).toHaveAttribute(
      "aria-current",
      "step"
    );
    await expect(
      canvas.queryByRole("region", { name: "Itinerary days" })
    ).not.toBeInTheDocument();
    await user.keyboard("{Alt>}3{/Alt}");
    await pager.findByRole("button", { name: "Day 11 of 15" });
    await expect(
      canvas.getByRole("heading", { name: "Friday, Jun 20, 2025" })
    ).toBeVisible();
  }
};

const lookupCafe = "Caffè & Musée des Arts et Traditions de Rome";
const lookupAttractions: GetItineraryResponse["unscheduledAttractions"] = [
  {
    attractionId: 7,
    name: "Galleria Borghese",
    place: "Rome",
    attractionGroup: "PRIMARY",
    mustVisit: true,
    category: "ART_MUSEUM",
    infoFrom: "Lonely Planet",
    visitDuration: { minMinutes: 60, maxMinutes: 60 }
  },
  {
    attractionId: 10,
    name: "Villa Borghese",
    place: "Rome",
    attractionGroup: "PRIMARY",
    mustVisit: false,
    category: "PARK",
    infoFrom: "Lonely Planet"
  },
  {
    attractionId: 9,
    name: "Pincio Terrace",
    place: "Rome",
    attractionGroup: "SECONDARY",
    mustVisit: true,
    category: "OTHER_LANDMARK",
    infoFrom: "Lonely Planet",
    visitDuration: { minMinutes: 30, maxMinutes: 30 }
  },
  {
    attractionId: 8,
    name: lookupCafe,
    place: "Rome",
    attractionGroup: "SECONDARY",
    mustVisit: false,
    category: "EATERY",
    infoFrom: "Lonely Planet",
    workingHours: dailyWorkingHours({ opens: "11:00", closes: "20:00" }),
    tripNote: "Ask for a table outside."
  }
];

export const UnscheduledLookup: Story = {
  parameters: {
    savedAttractions: lookupAttractions.map((attraction) => ({
      ...SAVED_ATTRACTIONS[0],
      attractionId: attraction.attractionId,
      attractionName: attraction.name,
      cityName: attraction.place,
      regionName: "Lazio",
      countryName: "Italy",
      attractionCategory: attraction.category,
      attractionGroup: attraction.attractionGroup,
      mustVisit: attraction.mustVisit
    })),
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture(
        "2099-06-10",
        "2099-06-24",
        lookupAttractions.map((attraction) => ({ ...attraction, cityId: 12 }))
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/8", () => ({
        ...museumCatalogue,
        attractionId: 8,
        attractionName: lookupCafe,
        attractionCategory: "EATERY"
      }));
      for (const id of [7, 9]) {
        server.put(
          `http://localhost:8080/trips/1/board/attractions/${id}`,
          (_schema, request) => {
            const move: MoveAttractionOnBoardRequest = JSON.parse(
              request.requestBody
            );
            const cards = saved.unscheduledAttractions;
            const source = cards.findIndex(
              ({ attractionId }) => attractionId === id
            );
            const [moved] = cards.splice(source, 1);
            const anchor = cards.findIndex(
              ({ attractionId }) => attractionId === move.previousAttractionId
            );
            cards.splice(anchor + 1, 0, moved);
            return new MirageResponse(204);
          },
          { timing: 0 }
        );
      }
    }
  }
};

export const ShowsUnscheduledAttractionsInBoardOrder: Story = {
  parameters: {
    trip: ITINERARY_TRIP,
    configureTripServer: (server: Server) => {
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () =>
          itineraryFixture("2025-06-10", "2025-06-24", [
            {
              attractionId: 7,
              name: "Zurich Zoo",
              place: "Zurich",
              attractionGroup: "PRIMARY",
              mustVisit: true,
              category: "ZOO_AND_AQUARIUM",
              infoFrom: "Lonely Planet",
              workingHours: dailyMuseumHours,
              visitDuration: { minMinutes: 45, maxMinutes: 60 }
            },
            {
              attractionId: 5,
              name: "Arcade",
              place: "Zurich",
              attractionGroup: "PRIMARY",
              mustVisit: false,
              category: "HISTORIC_SITE",
              infoFrom: "Lonely Planet"
            },
            {
              attractionId: 8,
              name: "Greenhouse",
              place: "Zurich",
              attractionGroup: "PRIMARY",
              mustVisit: true,
              category: "PARK",
              infoFrom: "Lonely Planet"
            },
            {
              attractionId: 3,
              name: "Temple",
              place: "Athens",
              attractionGroup: "PRIMARY",
              mustVisit: false,
              category: "HISTORIC_SITE",
              infoFrom: "Lonely Planet"
            },
            {
              attractionId: 6,
              name: "Viewpoint",
              place: "Zurich",
              attractionGroup: "SECONDARY",
              mustVisit: true,
              category: "OTHER_LANDMARK",
              infoFrom: "Lonely Planet"
            },
            {
              attractionId: 4,
              name: "Bistro",
              place: "Florence",
              attractionGroup: "SECONDARY",
              mustVisit: false,
              category: "EATERY",
              infoFrom: "Lonely Planet"
            }
          ]),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(
      unscheduled.getByRole("heading", { level: 2, name: "Unscheduled 6" })
    ).toBeVisible();
    await expect(
      unscheduled.getByText("From your board. Drag one onto a day.")
    ).toBeVisible();
    const headings = unscheduled.getAllByRole("heading", { level: 3 });
    await expect(headings).toHaveLength(3);
    const [zurich, athens, florence] = headings;
    await expect(zurich).toHaveAccessibleName("Zurich 4 2 Must see");
    await expect(athens).toHaveAccessibleName("Athens 1");
    await expect(florence).toHaveAccessibleName("Florence 1");
    const [zoo, arcade, greenhouse, viewpoint, temple, bistro] =
      unscheduled.getAllByRole("article");
    await expect(zoo).toHaveAccessibleName("Zurich Zoo");
    await expect(zoo).toHaveAccessibleDescription(/Must see/);
    await expect(
      within(zoo).queryByText("Working hours: 09:00\u201317:00")
    ).not.toBeInTheDocument();
    await expect(within(zoo).getByText("Visit duration: 45m-1h")).toBeVisible();
    await expect(arcade).toHaveAccessibleName("Arcade");
    await expect(arcade).toHaveAccessibleDescription(/Worth seeing/);
    await expect(greenhouse).toHaveAccessibleName("Greenhouse");
    await expect(viewpoint).toHaveAccessibleName("Viewpoint");
    await expect(viewpoint).toHaveAccessibleDescription(/Fit in nearby/);
    await expect(temple).toHaveAccessibleName("Temple");
    await expect(bistro).toHaveAccessibleName("Bistro");
    await expect(bistro).toHaveAccessibleDescription(/Eatery.*If passing by/);
  }
};

export const BrowsesCategoriesWithoutChangingBoardOrder: Story = {
  parameters: ShowsUnscheduledAttractionsInBoardOrder.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menus = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    const arcade = await unscheduled.findByRole("article", { name: "Arcade" });
    await expect(within(arcade).getByText("Historic site")).toBeVisible();
    await expect(
      within(unscheduled.getByRole("article", { name: "Bistro" })).getByText(
        "Eatery"
      )
    ).toBeVisible();

    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(
      await menus.findByRole("menuitemradio", { name: "Historic site" })
    );
    await expect(unscheduled.getByText("1 of 2")).toBeVisible();
    await expect(arcade).toHaveAttribute("aria-current", "true");
    await expect(
      unscheduled.getByRole("button", { name: "Zurich 1 of 4 2 Must see" })
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(unscheduled.getByRole("button", { name: "Next match" }));
    await expect(unscheduled.getByText("2 of 2")).toBeVisible();
    await expect(
      unscheduled.getByRole("article", { name: "Temple" })
    ).toHaveAttribute("aria-current", "true");
    await user.click(
      unscheduled.getByRole("button", { name: "Previous match" })
    );
    await expect(arcade).toHaveAttribute("aria-current", "true");
    await expect(
      unscheduled
        .getAllByRole("article")
        .map((card) => within(card).getByRole("link").textContent)
    ).toEqual([
      "Zurich Zoo",
      "Arcade",
      "Greenhouse",
      "Viewpoint",
      "Temple",
      "Bistro"
    ]);
    await expect(boardMoves).not.toHaveBeenCalled();
  }
};

export const JumpsToCollapsedPlacesAndReturns: Story = {
  parameters: ShowsUnscheduledAttractionsInBoardOrder.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menus = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await user.click(unscheduled.getByRole("button", { name: "Collapse all" }));
    await expect(unscheduled.queryAllByRole("article")).toHaveLength(0);
    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(
      await menus.findByRole("menuitemradio", { name: "Historic site" })
    );
    await expect(unscheduled.getByText("2 matches")).toBeVisible();
    const zurich = unscheduled.getByRole("button", {
      name: "Zurich 1 of 4 2 Must see"
    });
    const athens = unscheduled.getByRole("button", { name: "Athens 1 of 1" });
    await expect(zurich).toHaveAttribute("aria-expanded", "false");
    await user.click(zurich);
    await expect(
      unscheduled.getByRole("article", { name: "Arcade" })
    ).toHaveAttribute("aria-current", "true");
    await expect(athens).toHaveAttribute("aria-expanded", "false");

    await user.click(
      unscheduled.getByRole("button", { name: "Jump to place" })
    );
    await expect(
      await menus.findByRole("menuitem", { name: /Florence/ })
    ).toHaveAttribute("aria-disabled", "true");
    await user.click(menus.getByRole("menuitem", { name: /Athens/ }));
    await expect(
      unscheduled.getByRole("article", { name: "Temple" })
    ).toHaveAttribute("aria-current", "true");
    await expect(zurich).toHaveAttribute("aria-expanded", "true");
    await user.click(unscheduled.getByRole("button", { name: "Back" }));
    await expect(unscheduled.queryAllByRole("article")).toHaveLength(0);

    await user.click(
      unscheduled.getByRole("button", { name: "Jump to place" })
    );
    await user.click(await menus.findByRole("menuitem", { name: /Florence/ }));
    await user.click(unscheduled.getByRole("button", { name: "Stay here" }));
    await expect(
      unscheduled.getByRole("article", { name: "Bistro" })
    ).toBeVisible();
    await expect(unscheduled.queryAllByRole("article")).toHaveLength(1);
    await user.click(unscheduled.getByRole("button", { name: "Collapse all" }));
    await user.click(unscheduled.getByRole("button", { name: "Expand all" }));
    await expect(unscheduled.getAllByRole("article")).toHaveLength(6);
  }
};

const largeWalkPlaces = [
  { place: "Tokyo", cityId: 1, primary: 400, secondary: 320 },
  { place: "Yokohama", cityId: 2, primary: 150, secondary: 110 },
  { place: "Kanto", primary: 20, secondary: 15 },
  { place: "Nagoya", cityId: 3, primary: 130, secondary: 120 },
  { place: "Chubu", primary: 20, secondary: 15 },
  { place: "Kyoto", cityId: 4, primary: 240, secondary: 190 },
  { place: "Osaka", cityId: 5, primary: 230, secondary: 190 },
  { place: "Nara", cityId: 6, primary: 120, secondary: 105 },
  { place: "Kansai", primary: 15, secondary: 10 }
];
const largeWalkKinds = [
  { name: "market", category: "SHOPPING" },
  { name: "temple and garden", category: "RELIGIOUS_SITE" },
  { name: "local art museum", category: "ART_MUSEUM" },
  { name: "noodle shop", category: "EATERY" },
  { name: "tea room", category: "BEVERAGE_SPOT" },
  { name: "regional history museum", category: "HISTORY_MUSEUM" }
] as const;
const largeWalkNamedStops = new Map<
  string,
  Pick<UnscheduledAttraction, "name" | "category">
>([
  ["Tokyo 8", { name: "Ueno Onshi Koen", category: "PARK" }],
  ["Tokyo 431", { name: "Edo-Tokyo Museum Annex", category: "HISTORY_MUSEUM" }],
  ["Tokyo 432", { name: "Kiyosumi Teien", category: "PARK" }],
  ["Kanto 14", { name: "Showa Kinen Park", category: "PARK" }],
  ["Kyoto 1", { name: "Kennin-ji", category: "RELIGIOUS_SITE" }],
  ["Kyoto 248", { name: "Maruyama Park", category: "PARK" }]
]);

function largeWalkAttractions(): UnscheduledAttraction[] {
  let attractionId = 0;
  return largeWalkPlaces.flatMap(({ primary, secondary, ...place }) =>
    (
      [
        { count: primary, start: 0, attractionGroup: "PRIMARY" },
        { count: secondary, start: primary, attractionGroup: "SECONDARY" }
      ] as const
    ).flatMap(({ count, start, attractionGroup }) =>
      Array.from({ length: count }, (_, index) => {
        const number = start + index + 1;
        const kind = largeWalkKinds[number % largeWalkKinds.length];
        const namedStop = largeWalkNamedStops.get(`${place.place} ${number}`);
        return {
          ...place,
          ...(namedStop ?? {
            name: `${place.place} ${kind.name} ${number}`,
            category: kind.category
          }),
          attractionId: ++attractionId,
          attractionGroup,
          mustVisit: number % 11 === 0,
          infoFrom: "Example trip",
          visitDuration: [undefined, { minMinutes: 20, maxMinutes: 45 }][
            number % 2
          ]
        };
      })
    )
  );
}

export const ReturnsToTheSameSpotInALargeWalk: Story = {
  parameters: {
    trip: { ...ITINERARY_TRIP, tripName: "Japan in autumn" },
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture(
        ITINERARY_TRIP.fromDate,
        ITINERARY_TRIP.toDate,
        largeWalkAttractions()
      );
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menus = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(
      unscheduled.getByRole("heading", { name: "Unscheduled 2,400" })
    ).toBeVisible();
    const walk = unscheduled.getByRole("group", { name: "Board order" });
    await user.click(unscheduled.getByRole("button", { name: "Collapse all" }));
    await user.click(unscheduled.getByRole("button", { name: /^Tokyo / }));
    walk.scrollTop = 155;
    const originTop = walk.scrollTop;
    await expect(originTop).toBeGreaterThan(0);

    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(await menus.findByRole("menuitemradio", { name: "Park" }));
    await expect(
      unscheduled.getByText("1 of 4", { exact: true })
    ).toBeVisible();
    await user.click(unscheduled.getByRole("button", { name: "Next match" }));
    const park = await unscheduled.findByRole("article", {
      name: "Kiyosumi Teien"
    });
    await expect(park).toHaveAttribute("aria-current", "true");
    await waitFor(() => {
      const bounds = walk.getBoundingClientRect();
      const target = park.getBoundingClientRect();
      expect(target.top).toBeGreaterThan(bounds.top);
      expect(target.bottom).toBeLessThan(bounds.bottom);
    });
    await expect(
      unscheduled.getByRole("article", { name: "Edo-Tokyo Museum Annex" })
    ).toBeVisible();

    await user.click(
      unscheduled.getByRole("button", { name: "Jump to place" })
    );
    await user.click(await menus.findByRole("menuitem", { name: /Kyoto/ }));
    await expect(
      await unscheduled.findByRole("article", { name: "Maruyama Park" })
    ).toHaveAttribute("aria-current", "true");
    await user.click(unscheduled.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(walk.scrollTop).toBe(originTop));
    await expect(
      unscheduled.getByRole("button", { name: /^Tokyo / })
    ).toHaveAttribute("aria-expanded", "true");
    await expect(
      unscheduled.getByRole("button", { name: /^Kyoto / })
    ).toHaveAttribute("aria-expanded", "false");

    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(await menus.findByRole("menuitemradio", { name: "Park" }));
    await user.click(unscheduled.getByRole("button", { name: "Next match" }));
    const here = await unscheduled.findByRole("article", {
      name: "Kiyosumi Teien"
    });
    const currentTop = walk.scrollTop;
    await user.click(unscheduled.getByRole("button", { name: "Stay here" }));
    await expect(here).not.toHaveAttribute("aria-current");
    await expect(walk.scrollTop).toBe(currentTop);

    await user.click(unscheduled.getByRole("button", { name: "Collapse all" }));
    await user.click(unscheduled.getByRole("button", { name: "Expand all" }));
    await user.click(
      unscheduled.getByRole("button", { name: "Jump to place" })
    );
    await user.click(await menus.findByRole("menuitem", { name: /Kyoto/ }));
    const kyotoStop = await unscheduled.findByRole("article", {
      name: "Kennin-ji"
    });
    const kyotoHeading = unscheduled.getByRole("heading", { name: /^Kyoto / });
    await waitFor(() => {
      const bounds = walk.getBoundingClientRect();
      const heading = kyotoHeading.getBoundingClientRect();
      expect(Math.abs(heading.top - bounds.top)).toBeLessThanOrEqual(1);
      expect(kyotoStop.getBoundingClientRect().bottom).toBeLessThan(
        bounds.bottom
      );
    });
    await user.click(unscheduled.getByRole("button", { name: "Stay here" }));

    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(await menus.findByRole("menuitemradio", { name: "Park" }));
    await user.click(unscheduled.getByRole("button", { name: "Collapse all" }));
    await user.click(
      unscheduled.getByRole("button", { name: "Jump to place" })
    );
    await user.click(await menus.findByRole("menuitem", { name: /Tokyo/ }));
    await user.click(unscheduled.getByRole("button", { name: "Back" }));
    await waitFor(() => {
      const restored = unscheduled.getByRole("article", {
        name: "Kennin-ji"
      });
      const bounds = walk.getBoundingClientRect();
      const card = restored.getBoundingClientRect();
      expect(card.top).toBeGreaterThanOrEqual(bounds.top);
      expect(card.bottom).toBeLessThan(bounds.bottom);
    });
    await expect(
      unscheduled.getByRole("button", { name: /^Kansai / })
    ).toHaveAttribute("aria-expanded", "true");
    await expect(boardMoves).not.toHaveBeenCalled();
  }
};

export const CollapsesUnscheduledCitiesIndependently: Story = {
  parameters: ShowsUnscheduledAttractionsInBoardOrder.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pool = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    const zurich = pool.getByRole("button", { name: "Zurich 4 2 Must see" });
    const florence = pool.getByRole("button", { name: "Florence 1" });
    await user.click(zurich);
    await expect(zurich).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(
        pool.queryByRole("article", { name: "Zurich Zoo" })
      ).not.toBeInTheDocument()
    );
    await expect(
      pool.queryByRole("article", { name: "Viewpoint" })
    ).not.toBeInTheDocument();
    await expect(pool.getByRole("article", { name: "Temple" })).toBeVisible();
    await expect(pool.getByRole("article", { name: "Bistro" })).toBeVisible();

    await user.click(florence);
    zurich.focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(pool.getByRole("article", { name: "Viewpoint" })).toBeVisible()
    );
    await expect(florence).toHaveAttribute("aria-expanded", "false");
    await user.click(pool.getByRole("button", { name: "Add Zurich Zoo" }));
    await waitFor(() =>
      expect(
        overlay(canvasElement).getByRole("menuitem", { name: /Jun 11, 2025/ })
      ).toBeVisible()
    );
  }
};

const poznan = "Pozna\u0144";
const poznanTrip = {
  ...ITINERARY_TRIP,
  tripName: poznan,
  fromDate: "2099-06-10",
  toDate: "2099-06-12"
};

export const SchedulesFourAttractionsWithoutReselectingPoznan: Story = {
  parameters: {
    trip: poznanTrip,
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const stops: UnscheduledAttraction[] = (
        [
          ["Gniezno Cathedral", "Gniezno", "PRIMARY", true],
          ["Old Market Square", poznan, "PRIMARY", true],
          ["Town Hall", poznan, "PRIMARY", true],
          ["Pozna\u0144 Cathedral", poznan, "PRIMARY", true],
          ["Imperial Castle", poznan, "PRIMARY", true],
          ["Croissant Museum", poznan, "PRIMARY", false],
          ["Palm House", poznan, "PRIMARY", false],
          ["Citadel Park", poznan, "PRIMARY", false],
          ["Bamberka Fountain", poznan, "SECONDARY", true],
          ["Merchants' Houses", poznan, "SECONDARY", false],
          ["Fawor Bakery", poznan, "SECONDARY", false],
          ["Market Hall", "Wroclaw", "SECONDARY", false]
        ] as const
      ).map(([name, place, attractionGroup, mustVisit], index) => ({
        attractionId: index + 1,
        name,
        place,
        attractionGroup,
        mustVisit,
        category: "HISTORIC_SITE",
        infoFrom: "Example trip",
        visitDuration: { minMinutes: 30, maxMinutes: 30 }
      }));
      const saved = itineraryFixture(poznanTrip.fromDate, poznanTrip.toDate);
      saved.timeZone = "Europe/Warsaw";
      const day = saved.days[0];
      server.get(
        itineraryUrl,
        () => ({
          ...saved,
          unscheduledAttractions: stops.filter(
            ({ attractionId }) =>
              !day.entries.some((entry) => entry.attractionId === attractionId)
          )
        }),
        { timing: 0 }
      );
      server.post(
        schedulingUrl,
        (_schema, request) => {
          const { attractionId, date, startTime }: ScheduleAttractionRequest =
            JSON.parse(request.requestBody);
          const { place: _place, ...attraction } = stops[attractionId - 1];
          const start = `${date}T${startTime}`;
          const end = new Date(Date.parse(`${start}Z`) + 30 * 60_000)
            .toISOString()
            .slice(0, 16);
          day.entries.push({
            ...attraction,
            entryId: attractionId,
            fixedStart: false,
            warnings: [],
            timing: {
              start: `${start}+02:00`,
              end: `${end}+02:00`,
              zone: "Europe/Warsaw"
            }
          });
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.delete(
        entryUrl,
        (_schema, request) => {
          day.entries = day.entries.filter(
            ({ entryId }) => entryId !== Number(request.params.entryId)
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialogs = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pool = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    const city = within(
      pool.getByRole("heading", { name: /^Pozna/ })
    ).getByRole("button");
    const gniezno = pool.getByRole("button", { name: "Gniezno 1 1 Must see" });
    await user.click(gniezno);
    await expect(city).toHaveAccessibleName(`${poznan} 10 4 Must see`);

    for (const { name, clock, remaining } of [
      { name: "Old Market Square", clock: "09:00", remaining: "9 3" },
      { name: "Town Hall", clock: "09:30", remaining: "8 2" },
      { name: "Bamberka Fountain", clock: "10:00", remaining: "7 2" },
      { name: "Pozna\u0144 Cathedral", clock: "10:30", remaining: "6 1" }
    ]) {
      await user.click(pool.getByRole("button", { name: `Add ${name}` }));
      await user.click(
        await dialogs.findByRole("menuitem", { name: /Jun 10, 2099/ })
      );
      const draft = within(
        await canvas.findByRole("form", { name: `Add ${name}` })
      );
      const start = draft.getByLabelText("Start clock");
      await waitFor(() => expect(start).toHaveFocus());
      await user.clear(start);
      await user.type(start, clock);
      await user.keyboard("{Enter}");
      await expect(await canvas.findByRole("listitem", { name })).toBeVisible();
      await expect(city).toHaveAccessibleName(
        `${poznan} ${remaining} Must see`
      );
      await expect(city).toHaveAttribute("aria-expanded", "true");
    }
    const refresh = canvas.getByRole("button", { name: "Refresh itinerary" });
    await user.click(refresh);
    await waitFor(() => expect(refresh).toBeEnabled());
    await expect(city).toHaveAccessibleName(`${poznan} 6 1 Must see`);
    await expect(city).toHaveAttribute("aria-expanded", "true");
    await expect(gniezno).toHaveAttribute("aria-expanded", "false");
    await expect(
      pool.getByRole("button", { name: "Wroclaw 1" })
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(city);
    await user.click(
      canvas.getByRole("button", { name: "Actions for Town Hall" })
    );
    await user.click(
      await dialogs.findByRole("menuitem", { name: "Remove from itinerary" })
    );
    const confirmation = within(
      await dialogs.findByRole("dialog", { name: "Remove Town Hall?" })
    );
    await user.click(
      confirmation.getByRole("button", { name: "Remove entry" })
    );
    await waitFor(() =>
      expect(
        pool.getByRole("button", { name: "Details for Town Hall" })
      ).toHaveFocus()
    );
    await expect(city).toHaveAccessibleName(`${poznan} 7 2 Must see`);
    await expect(gniezno).toHaveAttribute("aria-expanded", "false");
  }
};

const sameNamedDestinations = [
  ...SAVED_ATTRACTIONS,
  {
    ...SAVED_ATTRACTIONS[0],
    attractionId: 6329,
    attractionName: "City museum",
    attractionGroup: "EXCLUDED"
  },
  {
    ...SAVED_ATTRACTIONS[0],
    cityName: undefined,
    attractionId: 3259,
    attractionName: "Coastal path"
  }
] satisfies TripAttractionFromServer[];

export const MovesToExcludedOnlyInTheSameNamedRegion: Story = {
  parameters: { savedAttractions: sameNamedDestinations },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const city = await canvas.findByRole("group", { name: "Monaco (City)" });
    const region = canvas.getByRole("group", { name: "Monaco (Region)" });
    await expect(within(city).getByText("City")).toBeVisible();
    await expect(within(region).getByText("Region")).toBeVisible();
    await expect(within(city).getAllByRole("region")).toHaveLength(3);
    await expect(within(region).getAllByRole("region")).toHaveLength(3);
    await user.click(
      canvas.getByRole("button", { name: "Collapse Monaco (City)" })
    );
    await expect(within(city).queryByRole("link")).not.toBeInTheDocument();
    await expect(
      within(region).getByRole("link", { name: "Coastal path" })
    ).toBeVisible();
    await user.click(
      canvas.getByRole("button", { name: "Expand Monaco (City)" })
    );

    const source = within(columnFor(region, "Top Attractions")).getByRole(
      "listitem"
    );
    const cityTarget = columnFor(city, "Excluded Attractions");
    const regionTarget = columnFor(region, "Excluded Attractions");
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(source, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(cityTarget, { dataTransfer });
    await expect(boardMoves).not.toHaveBeenCalled();

    fireEvent.dragStart(source, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(regionTarget, { dataTransfer });
    await within(regionTarget).findByRole("link", { name: "Coastal path" });
    await expect(boardMoves).toHaveBeenCalledTimes(1);
    await expect(boardMoves).toHaveBeenCalledWith("1", "3259", {
      targetGroup: "EXCLUDED",
      previousAttractionId: null,
      nextAttractionId: null
    });
    await user.click(canvas.getByRole("button", { name: "Plan" }));
    await expect(
      within(cityTarget).getByRole("link", { name: "City museum" })
    ).toBeVisible();
    await expect(
      within(regionTarget).getByRole("link", { name: "Coastal path" })
    ).toBeVisible();
  }
};

export const ContinuesInBoardOrderAfterSchedulingAMatch: Story = {
  parameters: SchedulesFourAttractionsWithoutReselectingPoznan.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menus = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await user.click(unscheduled.getByRole("button", { name: "Kind of stop" }));
    await user.click(
      await menus.findByRole("menuitemradio", { name: "Historic site" })
    );
    const next = unscheduled.getByRole("button", { name: "Next match" });
    await user.click(next);
    await user.click(next);
    await expect(
      unscheduled.getByRole("article", { name: "Town Hall" })
    ).toHaveAttribute("aria-current", "true");
    await user.click(
      unscheduled.getByRole("button", { name: "Add Town Hall" })
    );
    await user.click(
      await menus.findByRole("menuitem", { name: /Jun 10, 2099/ })
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Town Hall" })
    );
    const start = draft.getByLabelText("Start clock");
    await waitFor(() => expect(start).toHaveFocus());
    await user.clear(start);
    await user.type(start, "09:00");
    await user.keyboard("{Enter}");
    await expect(
      await canvas.findByRole("listitem", { name: "Town Hall" })
    ).toBeVisible();
    await user.click(next);
    await expect(
      unscheduled.getByRole("article", { name: "Pozna\u0144 Cathedral" })
    ).toHaveAttribute("aria-current", "true");
  }
};

export const SameNamedUnscheduledDestinationsFollowTheBoard: Story = {
  parameters: {
    savedAttractions: sameNamedDestinations,
    configureTripServer: (server: Server) => {
      const coast = {
        attractionId: 3259,
        name: "Coastal path",
        place: "Monaco",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        category: "HISTORIC_SITE",
        infoFrom: "Guide"
      } as const;
      const saved = itineraryFixture("2099-06-10", "2099-06-24", [
        coast,
        { ...coast, attractionId: 0, name: "Casino of Monte-Carlo", cityId: 0 }
      ]);
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pool = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    const headings = pool.getAllByRole("heading", { level: 3 });
    await expect(headings).toHaveLength(2);
    await expect(headings[0]).toHaveAccessibleName("Monaco City 1 1 Must see");
    await expect(headings[1]).toHaveAccessibleName(
      "Monaco Region 1 1 Must see"
    );
    await user.click(within(headings[0]).getByRole("button"));
    await waitFor(() =>
      expect(
        pool.queryByRole("article", { name: "Casino of Monte-Carlo" })
      ).not.toBeInTheDocument()
    );
    await expect(
      pool.getByRole("article", { name: "Coastal path" })
    ).toBeVisible();
    await user.click(pool.getByRole("button", { name: "Add Coastal path" }));
    const menu = within(await overlay(canvasElement).findByRole("menu"));
    await expect(
      menu.queryByRole("menuitem", { name: /Move (up|down)/ })
    ).not.toBeInTheDocument();
  }
};

export const CardMoveKeepsPlacesInOpenBoardOrder: Story = {
  name: "Edit and Unscheduled share card order within each city",
  parameters: {
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 7,
        attractionName: "Colosseum",
        cityName: "Rome"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 8,
        attractionName: "Uffizi",
        cityName: "Florence"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 9,
        attractionName: "Pantheon",
        cityName: "Rome"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 10,
        attractionName: "Roman Forum",
        cityName: "Rome",
        attractionGroup: "SECONDARY"
      }
    ],
    configureTripServer: (server: Server) => {
      const colosseum = {
        attractionId: 7,
        name: "Colosseum",
        cityId: 12,
        place: "Rome",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        category: "HISTORIC_SITE",
        infoFrom: "Lonely Planet"
      } as const;
      const uffizi = {
        ...colosseum,
        attractionId: 8,
        name: "Uffizi",
        cityId: 13,
        place: "Florence"
      };
      const pantheon = { ...colosseum, attractionId: 9, name: "Pantheon" };
      const forum = {
        ...pantheon,
        attractionId: 10,
        name: "Roman Forum",
        attractionGroup: "SECONDARY"
      } as const;
      let savedUnscheduled = [colosseum, pantheon, forum, uffizi];
      server.put(
        "http://localhost:8080/trips/1/board/attractions/7",
        (_schema, request) => {
          const move: MoveAttractionOnBoardRequest = JSON.parse(
            request.requestBody
          );
          boardMoves("1", "7", move);
          const rome = [pantheon];
          const previous = rome.findIndex(
            ({ attractionId }) => attractionId === move.previousAttractionId
          );
          rome.splice(previous + 1, 0, colosseum);
          savedUnscheduled = [uffizi, ...rome, forum];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () => itineraryFixture("2099-06-10", "2099-06-24", savedUnscheduled),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const itinerary = await canvas.findByRole("button", { name: "Itinerary" });
    await user.click(itinerary);
    const unscheduled = await canvas.findByRole("region", {
      name: "Unscheduled attractions"
    });
    const [first, second, forum, third] =
      within(unscheduled).getAllByRole("article");
    await expect(first).toHaveAccessibleName("Colosseum");
    await expect(second).toHaveAccessibleName("Pantheon");
    await expect(forum).toHaveAccessibleName("Roman Forum");
    await expect(third).toHaveAccessibleName("Uffizi");

    await user.click(canvas.getByRole("button", { name: "Edit" }));
    const rome = canvas
      .getByRole("heading", { name: "Rome" })
      .closest(".city-group") as HTMLElement;
    const top = columnFor(rome, "Top Attractions");
    const source = within(top)
      .getByRole("link", { name: "Colosseum" })
      .closest("li") as HTMLElement;
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(source, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(top, { dataTransfer });

    await waitFor(() =>
      expect(boardMoves).toHaveBeenCalledWith("1", "7", {
        targetGroup: "PRIMARY",
        previousAttractionId: 9,
        nextAttractionId: null
      })
    );
    await waitFor(() =>
      expect(
        within(top)
          .getAllByRole("link")
          .map((card) => card.textContent)
      ).toEqual(["Pantheon", "Colosseum"])
    );
    await expect(
      canvas
        .getAllByRole("heading", { name: /^(Rome|Florence)$/ })
        .map((city) => city.textContent)
    ).toEqual(["Rome", "Florence"]);

    await user.click(itinerary);
    const refreshedUnscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await waitFor(async () => {
      await expect(
        refreshedUnscheduled.getAllByRole("article")[0]
      ).toHaveAccessibleName("Pantheon");
    });
    const [, moved, secondary, florence] =
      refreshedUnscheduled.getAllByRole("article");
    await expect(moved).toHaveAccessibleName("Colosseum");
    await expect(florence).toHaveAccessibleName("Uffizi");
    dropItineraryItem(moved, florence);
    dropItineraryItem(moved, secondary);
    await expect(boardMoves).toHaveBeenCalledTimes(1);
    dropItineraryItem(
      moved,
      refreshedUnscheduled.getByRole("article", { name: "Pantheon" })
    );
    await waitFor(() =>
      expect(boardMoves).toHaveBeenLastCalledWith("1", "7", {
        targetGroup: "PRIMARY",
        previousAttractionId: null,
        nextAttractionId: 9
      })
    );
    await waitFor(() =>
      expect(
        refreshedUnscheduled.getAllByRole("article")[0]
      ).toHaveAccessibleName("Colosseum")
    );
    const popup = overlay(canvasElement);
    const add = refreshedUnscheduled.getByRole("button", {
      name: "Add Colosseum"
    });
    await user.click(add);
    await user.click(
      await popup.findByRole("menuitem", { name: "Move down in this city" })
    );
    await waitFor(() =>
      expect(boardMoves).toHaveBeenNthCalledWith(3, "1", "7", {
        targetGroup: "PRIMARY",
        previousAttractionId: 9,
        nextAttractionId: null
      })
    );
    await waitFor(() =>
      expect(
        refreshedUnscheduled.getAllByRole("article")[0]
      ).toHaveAccessibleName("Pantheon")
    );
    await user.click(add);
    await waitFor(() =>
      expect(
        popup.getByRole("menuitem", { name: "Move up in this city" })
      ).toBeVisible()
    );
    await expect(
      popup.queryByRole("menuitem", { name: "Move down in this city" })
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(canvas.getByRole("button", { name: "Edit" }));
    const reordered = canvas
      .getByRole("heading", { name: "Rome" })
      .closest(".city-group") as HTMLElement;
    await expect(
      within(columnFor(reordered, "Top Attractions"))
        .getAllByRole("link")
        .map((card) => card.textContent)
    ).toEqual(["Pantheon", "Colosseum"]);
  }
};

export const GoesToPrepareWithoutUnscheduledAttractions: Story = {
  parameters: { trip: ITINERARY_TRIP },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const unscheduled = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(
      unscheduled.getByRole("heading", { level: 2, name: "Unscheduled 0" })
    ).toBeVisible();
    await expect(
      unscheduled.queryByText("From your board. Drag one onto a day.")
    ).not.toBeInTheDocument();
    await expect(
      unscheduled.getByText("No attractions are available to schedule.")
    ).toBeVisible();
    await user.click(
      unscheduled.getByRole("button", {
        name: "Find more attractions on the board"
      })
    );
    await expect(
      canvas.getByRole("button", { name: "Prepare" })
    ).toHaveAttribute("aria-current", "step");
    await expect(
      canvas.getByRole("button", { name: "Add attractions" })
    ).toBeVisible();
  }
};

export const ReloadsTheItineraryAndKeepsStaleDaysVisible: Story = {
  parameters: {
    trip: ITINERARY_TRIP,
    configureTripServer: (server: Server) => {
      const zoo = {
        attractionId: 7,
        name: "Zurich Zoo",
        place: "Zurich",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        category: "ZOO_AND_AQUARIUM",
        infoFrom: "Lonely Planet"
      } as const;
      const arcade = {
        attractionId: 5,
        name: "Arcade",
        place: "Zurich",
        attractionGroup: "PRIMARY",
        mustVisit: false,
        category: "HISTORIC_SITE",
        infoFrom: "Lonely Planet"
      } as const;
      const changed: GetItineraryResponse["unscheduledAttractions"] = [
        { ...arcade, mustVisit: true },
        { ...zoo, attractionGroup: "SECONDARY", mustVisit: false }
      ];
      const responses = [
        new MirageResponse(503), // The check state is loaded in the header before opening the itinerary.
        new MirageResponse(503),
        itineraryFixture("2025-06-10", "2025-06-24", [zoo, arcade]),
        new MirageResponse(503),
        itineraryFixture("2025-06-10", "2025-06-25", changed),
        itineraryFixture("2025-06-10", "2025-06-26", changed)
      ];
      server.get(
        "http://localhost:8080/trips/1/itinerary",
        () => responses.shift() ?? new MirageResponse(500),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const day = "Tuesday, Jun 10, 2025";
    const stale =
      "The itinerary couldn't be refreshed. Days and unscheduled attractions may be out of date.";
    await findCheckSign(canvasElement, "Check state unavailable");
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await canvas.findByText("The itinerary couldn't be loaded.");
    await expect(
      canvas.queryByRole("region", { name: "Itinerary days" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("region", { name: "Unscheduled attractions" })
    ).not.toBeInTheDocument();

    const retry = canvas.getByRole("button", { name: "Retry" });
    await waitFor(() =>
      expect(retry).not.toHaveAttribute("aria-disabled", "true")
    );
    await user.click(retry);
    await canvas.findByRole("heading", { name: day });
    const unscheduled = within(
      canvas.getByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(unscheduled.getAllByRole("article")[0]).toHaveAccessibleName(
      "Zurich Zoo"
    );
    await expect(
      unscheduled.getAllByRole("article")[0]
    ).toHaveAccessibleDescription(/Must see/);

    const ownerDocument = canvasElement.ownerDocument;
    let visibility: DocumentVisibilityState = "hidden";
    Object.defineProperty(ownerDocument, "visibilityState", {
      configurable: true,
      get: () => visibility
    });
    try {
      fireEvent(ownerDocument, new Event("visibilitychange"));
      visibility = "visible";
      fireEvent(ownerDocument, new Event("visibilitychange"));
      await canvas.findByText(stale);
      await expect(canvas.getByText("Refresh needed")).toBeVisible();
      const details = await openCheckDetails(canvasElement, user);
      await expect(
        details.getByRole("button", { name: "Check itinerary" })
      ).toHaveAccessibleDescription(
        "Refresh the itinerary before checking it."
      );
      await closeCheckDetails(canvasElement, user, details);
    } finally {
      Reflect.deleteProperty(ownerDocument, "visibilityState");
    }
    await expect(canvas.getByRole("heading", { name: day })).toBeVisible();
    await expect(unscheduled.getAllByRole("article")[0]).toHaveAccessibleName(
      "Zurich Zoo"
    );

    await user.click(canvas.getByRole("button", { name: "Refresh itinerary" }));
    await canvas.findByRole("button", { name: /^Days? .+ of 16$/ });
    const header = within(
      canvas.getByRole("region", { name: "Trip overview" })
    );
    await expect(header.getByText("16 days")).toBeInTheDocument();
    await expect(canvas.queryByText(stale)).not.toBeInTheDocument();
    const [first, second] = unscheduled.getAllByRole("article");
    await expect(first).toHaveAccessibleName("Arcade");
    await expect(first).toHaveAccessibleDescription(/Must see/);
    await expect(second).toHaveAccessibleName("Zurich Zoo");
    await expect(second).toHaveAccessibleDescription(/If passing by/);

    await user.click(canvas.getByRole("button", { name: "Plan" }));
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await canvas.findByRole("button", { name: /^Days? .+ of 17$/ });
    await expect(header.getByText("17 days")).toBeInTheDocument();
  }
};

export const RefreshKeepsAnUnfinishedClockUntilItIsCancelled: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "390px" }}>
        <Story />
      </div>
    )
  ],
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      server.get(itineraryUrl, () =>
        savedTimeline("2099-06-10T09:00+02:00", "2099-06-10T09:30+02:00")
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const museum = await canvas.findByRole("listitem", { name: "Museum" });
    const start = within(museum).getByRole("textbox", {
      name: "Start clock for Museum"
    });
    await user.clear(start);
    await user.type(start, "09:2");

    const unsavedUnload = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(unsavedUnload);
    await expect(unsavedUnload.defaultPrevented).toBe(true);

    server.get(itineraryUrl, () =>
      savedTimeline("2099-06-10T10:00+02:00", "2099-06-10T10:45+02:00")
    );
    const refresh = canvas.getByRole("button", { name: "Refresh itinerary" });
    await user.click(refresh);
    await expect(
      await canvas.findByText(/Newer itinerary data is available/)
    ).toBeVisible();
    await expect(start).toHaveValue("09:2");
    await expect(start).toHaveFocus();
    await expect(
      within(museum).getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("09:30");

    await user.click(canvas.getByRole("button", { name: "Next day" }));
    await expect(
      canvas.queryByRole("listitem", { name: "Museum" })
    ).not.toBeInTheDocument();
    const pagedAway = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(pagedAway);
    await expect(pagedAway.defaultPrevented).toBe(true);
    await user.click(canvas.getByRole("button", { name: "Previous day" }));
    const restored = await canvas.findByRole("textbox", {
      name: "Start clock for Museum"
    });
    await expect(restored).toHaveValue("09:00");
    await user.click(restored);
    await expect(restored).toHaveValue("09:2");

    await user.keyboard("{Escape}");
    await user.click(refresh);
    await waitFor(() => expect(restored).toHaveValue("10:00"));
    await expect(
      canvas.queryByText(/Newer itinerary data is available/)
    ).not.toBeInTheDocument();
  }
};

export const DownloadWaitsForPlanningChanges: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      timingPuts.mockClear();
      server.get(itineraryUrl, () =>
        savedTimeline("2099-06-10T09:00+02:00", "2099-06-10T09:30+02:00")
      );
      const responses = [
        new MirageResponse(
          400,
          { "Content-Type": "application/json" },
          { errorMessage: "That start clock is unavailable." }
        ),
        new MirageResponse(503)
      ];
      server.put(
        `${entryUrl}/start`,
        () => {
          timingPuts();
          return responses.shift() ?? new MirageResponse(500);
        },
        { timing: 500 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const start = await canvas.findByRole("textbox", {
      name: "Start clock for Museum"
    });
    const download = canvas.getByRole("button", { name: "Download itinerary" });

    await user.clear(start);
    await user.type(start, "09:2");
    await expect(download).toHaveAttribute("aria-disabled", "true");
    await expect(download).toHaveAccessibleDescription(
      /Finish or cancel unfinished edits/
    );
    await user.click(download);
    await expect(start).toHaveFocus();
    await expect(timingPuts).not.toHaveBeenCalled();

    await user.type(start, "5{Enter}");
    await expect(download).toHaveAttribute("aria-disabled", "true");
    await expect(download).toHaveAccessibleDescription(
      /Wait for the planning save/
    );
    await canvas.findByText("That start clock is unavailable.");
    await expect(download).toHaveAttribute("aria-disabled", "true");
    await expect(download).toHaveAccessibleDescription(
      /Resolve or discard the rejected change/
    );

    await user.click(start);
    await user.clear(start);
    await user.type(start, "09:20{Enter}");
    await canvas.findByRole("button", { name: "Inspect saved itinerary" });
    await expect(download).toHaveAttribute("aria-disabled", "true");
    await expect(download).toHaveAccessibleDescription(
      /Inspect the saved itinerary to resolve the unconfirmed save/
    );
  }
};

export const DownloadsOnlyTheRefreshedItinerary: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: nightMuseumTrip,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture<ItineraryEntry>(
        firstSaturday,
        extendedMuseumTripEnd
      );
      saved.timeZone = "Europe/Rome";
      saved.days[0].entries.push(
        hoursVisit(
          42,
          "Night Museum",
          `${firstSaturday}T00:45`,
          `${firstSaturday}T01:15`,
          nightMuseumWorkingHours
        )
      );
      saved.checkState = "NOT_YET_CHECKED";
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await canvas.findByRole("listitem", { name: "Night Museum" });
    const header = within(
      canvas.getByRole("region", { name: "Trip overview" })
    );
    const download = header.getByRole("button", { name: "Download itinerary" });
    const days = within(
      header.getByRole("navigation", { name: "Itinerary day navigation" })
    );
    await expect(
      days.queryByRole("button", { name: "Download itinerary" })
    ).not.toBeInTheDocument();

    const filenames = fn();
    const click = spyOn(
      HTMLAnchorElement.prototype,
      "click"
    ).mockImplementation(function (this: HTMLAnchorElement) {
      filenames(this.download);
    });
    const urls = spyOn(URL, "createObjectURL");
    const fetches = spyOn(window, "fetch");
    try {
      server.get(itineraryUrl, () => new MirageResponse(503), { timing: 0 });
      await user.click(download);
      await canvas.findByText(/The itinerary couldn't be refreshed/);
      await expect(filenames).not.toHaveBeenCalled();
      await expect(
        overlay(canvasElement).queryByText("Download requested")
      ).not.toBeInTheDocument();

      const refreshed = itineraryFixture<ItineraryEntry>(
        firstSaturday,
        extendedMuseumTripEnd
      );
      refreshed.timeZone = "Europe/Rome";
      const day = refreshed.days.find(({ date }) => date === secondSaturday)!;
      const entry = hoursVisit(
        42,
        "Night Museum",
        `${secondSaturday}T00:45`,
        `${secondSaturday}T01:15`,
        nightMuseumWorkingHours
      );
      entry.warnings = ["PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE"];
      day.entries.push(entry);
      refreshed.checkState = "CHANGED_SINCE_LAST_CHECK";
      refreshed.changeNotices = [
        { subject: entry.name, date: day.date, reasons: ["START_CHANGED"] }
      ];
      server.get(itineraryUrl, () => refreshed, { timing: 0 });
      await user.click(download);
      const requested =
        await overlay(canvasElement).findByText("Download requested");
      await waitFor(() => expect(requested).toBeVisible());
      await expect(filenames.mock.calls).toEqual([
        [expect.stringMatching(/^Italy \d{4}-\d\d-\d\d \d{4}\.docx$/)]
      ]);
      const [file] = urls.mock.calls
        .map(([value]) => value)
        .filter((value) => value instanceof Blob);
      const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const xml = strFromU8(files["word/document.xml"]);
      await expect(xml).toContain(">Night Museum<");
      await expect(xml).toContain(">Radno vreme: zatvoreno<");
      await expect(xml).not.toContain("poslednji ulazak sub");
      await expect(
        await findCheckSign(canvasElement, "Changed since last check")
      ).toBeVisible();
      const read = expect.objectContaining({
        url: expect.stringMatching(
          /^http:\/\/localhost:8080\/trips\/1\/itinerary(?:\?.*)?$/
        ),
        method: "GET"
      });
      await expect(fetches.mock.calls).toEqual([[read], [read]]);
    } finally {
      fetches.mockRestore();
      urls.mockRestore();
      click.mockRestore();
    }
  }
};

export const RefreshKeepsAnOpenBoardNoteAndTabReturnUpdatesTheIdleBoard: Story =
  {
    parameters: {
      savedAttractions: [{ ...SAVED_ATTRACTIONS[0], note: "Original note" }]
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const user = setupUser();
      await user.click(await canvas.findByTitle("Edit note"));
      const note = canvas.getByRole("textbox");
      await user.clear(note);
      await user.type(note, "My unfinished note");

      const newerBoard = [
        {
          ...SAVED_ATTRACTIONS[0],
          note: "New saved note",
          permanentlyClosedAt: "2026-11-20T10:00:00"
        }
      ];
      server.get("http://localhost:8080/trips/1/attractions", () => newerBoard);
      await user.click(
        canvas.getByRole("button", { name: "Refresh trip board" })
      );
      await expect(
        await canvas.findByText(/Newer board data is available/)
      ).toBeVisible();
      await expect(note).toHaveValue("My unfinished note");
      await expect(note).toHaveFocus();

      await user.click(canvas.getByRole("button", { name: "Cancel" }));
      await expect(canvas.getByText("Original note")).toBeVisible();
      const ownerDocument = canvasElement.ownerDocument;
      Object.defineProperty(ownerDocument, "visibilityState", {
        configurable: true,
        value: "visible"
      });
      try {
        fireEvent(ownerDocument, new Event("visibilitychange"));
        await expect(await canvas.findByText("New saved note")).toBeVisible();
        await expect(
          canvas.getByText(/Permanently closed since/)
        ).toBeVisible();
      } finally {
        Reflect.deleteProperty(ownerDocument, "visibilityState");
      }
      await expect(
        canvas.queryByText(/Newer board data is available/)
      ).not.toBeInTheDocument();
    }
  };

export const ADelayedBoardRefreshCannotUndoAConfirmedEdit: Story = {
  parameters: {
    savedAttractions: [{ ...SAVED_ATTRACTIONS[0], note: "Earlier note" }]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const editNote = await canvas.findByTitle("Edit note");
    let saved = [{ ...SAVED_ATTRACTIONS[0], note: "Earlier note" }];
    server.get("http://localhost:8080/trips/1/attractions", () => saved, {
      timing: 1400
    });
    server.put(
      "http://localhost:8080/trips/1/attractions/0/note",
      (_schema, request) => {
        const body: { note: string } = JSON.parse(request.requestBody);
        saved = [{ ...SAVED_ATTRACTIONS[0], note: body.note }];
        return new MirageResponse(204);
      },
      { timing: 0 }
    );

    const refresh = canvas.getByRole("button", { name: "Refresh trip board" });
    await user.click(refresh);
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    await user.click(editNote);
    const note = canvas.getByRole("textbox");
    await user.clear(note);
    await user.type(note, "Confirmed newer note");
    await user.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByText("Confirmed newer note")).toBeVisible();
    await expect(refresh).toHaveAttribute("aria-busy", "true");

    await waitFor(() => expect(refresh).toHaveAttribute("aria-busy", "false"), {
      timeout: 3000
    });
    await expect(canvas.getByText("Confirmed newer note")).toBeVisible();
    await expect(canvas.queryByText("Earlier note")).not.toBeInTheDocument();
  }
};

export const InspectsAnUnconfirmedBoardEditBeforeLeavingTheStep: Story = {
  parameters: {
    configureTripServer: (server: Server) => {
      let saved = SAVED_ATTRACTIONS;
      boardNotes.mockClear();
      server.get("http://localhost:8080/trips/1/attractions", () => saved);
      server.put(
        "http://localhost:8080/trips/1/attractions/0/note",
        (_schema, request) => {
          const body: { note: string } = JSON.parse(request.requestBody);
          boardNotes(body);
          saved = [{ ...SAVED_ATTRACTIONS[0], note: body.note }];
          return new MirageResponse(
            503,
            {},
            {
              errorMessage: "The save couldn't be confirmed."
            }
          );
        },
        { timing: 800 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "+ Add note" }));
    await user.type(canvas.getByRole("textbox"), "Arrive before lunch");
    await user.click(canvas.getByRole("button", { name: "Save" }));
    await canvas.findByText("Saving");

    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    const departure = await overlay(canvasElement).findByRole("dialog", {
      name: "Leave the current planning change?"
    });
    await waitFor(() =>
      expect(
        within(departure).getByText(/may have reached the trip/)
      ).toBeVisible()
    );
    await expect(
      within(departure).queryByRole("button", { name: "Leave without saving" })
    ).not.toBeInTheDocument();
    await user.click(within(departure).getByRole("button", { name: "Stay" }));
    await waitForModalToClose(canvasElement, departure);
    const feedback = within(
      canvas.getByRole("status", {
        name: "Marked change for Casino of Monte-Carlo"
      })
    );
    await feedback.findByText("The save couldn't be confirmed.");
    await expect(
      canvas.getByRole("button", { name: "Remove star" })
    ).toBeDisabled();
    await expect(
      canvas.queryByText("Arrive before lunch")
    ).not.toBeInTheDocument();
    const unconfirmedUnload = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(unconfirmedUnload);
    await expect(unconfirmedUnload.defaultPrevented).toBe(true);
    await user.click(
      feedback.getByRole("button", { name: "Reload saved planning" })
    );
    await expect(await canvas.findByText("Arrive before lunch")).toBeVisible();
    await expect(await feedback.findByText("Saved")).toBeVisible();
    await expect(boardNotes).toHaveBeenCalledTimes(1);
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await canvas.findByRole("region", { name: "Itinerary days" });
  }
};

export const ReloadingSavedPlanningAlsoRefreshesUnscheduledAttractions: Story =
  {
    parameters: {
      configureTripServer: (server: Server) => {
        const casino = {
          attractionId: 0,
          name: "Casino of Monte-Carlo",
          place: "Monaco",
          attractionGroup: "PRIMARY",
          mustVisit: false,
          category: "POINT_OF_INTEREST_AND_LANDMARK",
          infoFrom: "Lonely Planet"
        } as const;
        const saved = itineraryFixture("2099-06-10", "2099-06-24", [
          { ...casino, mustVisit: true }
        ]);
        saved.lastCheckedAt = "2026-11-20T10:00:00Z";
        saved.checkState = "CHANGED_SINCE_LAST_CHECK";
        const responses = [
          itineraryFixture("2099-06-10", "2099-06-24", [casino]),
          new MirageResponse(503),
          saved
        ];
        server.get(
          "http://localhost:8080/trips/1/itinerary",
          () => responses.shift() ?? saved,
          { timing: 0 }
        );
        let mustVisit = false;
        server.get("http://localhost:8080/trips/1/attractions", () => [
          { ...SAVED_ATTRACTIONS[0], mustVisit }
        ]);
        server.put(
          "http://localhost:8080/trips/1/attractions/0/must-visit",
          () => {
            mustVisit = true;
            return new MirageResponse(
              503,
              {},
              { errorMessage: "Save unconfirmed." }
            );
          }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const user = setupUser();
      await findCheckSign(canvasElement, "Not yet checked");
      await user.click(await canvas.findByRole("button", { name: "Add star" }));
      await canvas.findByText("Save unconfirmed.");

      await user.click(
        canvas.getByRole("button", { name: "Reload saved planning" })
      );
      await canvas.findByText(/Saved planning couldn't be loaded/);
      await expect(
        canvas.getByRole("button", { name: "Add star" })
      ).toBeDisabled();

      await user.click(
        canvas.getByRole("button", { name: "Reload saved planning" })
      );
      await canvas.findByRole("button", { name: "Remove star" });
      await expect(
        await findCheckSign(canvasElement, "Changed since last check")
      ).toBeVisible();
      await user.click(canvas.getByRole("button", { name: "Itinerary" }));
      const card = await canvas.findByRole("article", {
        name: "Casino of Monte-Carlo"
      });
      await expect(card).toHaveAccessibleDescription(/Must see/);
      await expect(
        canvas.queryByRole("button", { name: "Reload saved planning" })
      ).not.toBeInTheDocument();
    }
  };

export const ArchivedTripRemainsReviewable: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    trip: {
      tripId: 1,
      tripName: "Italy",
      fromDate: "2099-06-10",
      toDate: "2099-06-24",
      archived: true
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const review = await canvas.findByRole("button", { name: "Review" });

    await expect(review).toHaveAttribute("aria-current", "step");
    await user.click(canvas.getByRole("button", { name: "Plan" }));
    await expect(review).toBeEnabled();
    await expect(review).toHaveAccessibleDescription(
      "Rate visited attractions"
    );
    await user.click(review);
    await expect(review).toHaveAttribute("aria-current", "step");
    await expect(
      canvas.getByRole("radio", { name: "Excellent" })
    ).not.toBeChecked();
  }
};

export const SaveToTripButtonIsAbsentInEditMode: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole(
      "button",
      { name: "Remove Casino of Monte-Carlo from trip" },
      { timeout: 5000 }
    );

    await expect(canvas.getByRole("button", { name: /Edit/ })).toHaveAttribute(
      "aria-current",
      "step"
    );
    await expect(
      canvas.queryByRole("button", { name: /Save to trip/ })
    ).not.toBeInTheDocument();
  }
};

const savedCasinoEntry = {
  entryId: 21,
  attractionId: 0,
  name: "Casino of Monte-Carlo",
  category: "POINT_OF_INTEREST_AND_LANDMARK",
  infoFrom: "Lonely Planet",
  attractionGroup: "PRIMARY",
  mustVisit: true,
  fixedStart: true,
  warnings: [],
  timing: {
    start: "2099-06-11T09:00+02:00",
    end: "2099-06-11T09:45+02:00",
    zone: "Europe/Monaco"
  }
} satisfies GetItineraryResponse["days"][number]["entries"][number];

export const RevealsTheBoardCardAndReturnsToItsCurrentItineraryEntry: Story = {
  parameters: {
    savedAttractions: [
      { ...SAVED_ATTRACTIONS[0], mustVisit: false, note: "Original note" },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 5,
        attractionName: "Garden",
        mustVisit: false
      }
    ],
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      const casinoEntry = {
        ...savedCasinoEntry,
        mustVisit: false,
        tripNote: "Original note"
      };
      saved.days[1].entries.push(casinoEntry);
      server.get(itineraryUrl, () => saved, { timing: 150 });
      server.get("http://localhost:8080/attractions/0", () => ({
        ...museumCatalogue,
        attractionId: 0,
        attractionName: savedCasinoEntry.name
      }));
      server.put(
        "http://localhost:8080/trips/1/attractions/0/note",
        (_schema, request) => {
          const body: UpdateTripAttractionNoteRequest = JSON.parse(
            request.requestBody
          );
          casinoEntry.tripNote = body.note ?? "";
          return new MirageResponse(204);
        }
      );
      server.delete("http://localhost:8080/trips/1/attractions/0", () => {
        saved.days[1].entries = [];
        return new MirageResponse(204);
      });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialogs = overlay(canvasElement);
    const user = setupUser();
    const name = savedCasinoEntry.name;
    await user.click(
      await canvas.findByRole("button", { name: "Filters on demand" })
    );
    await user.selectOptions(
      canvas.getByRole("combobox", { name: "Star status" }),
      "true"
    );
    await expect(canvas.queryByRole("link", { name })).not.toBeInTheDocument();
    await user.click(canvas.getByRole("button", { name: "Collapse Monaco" }));
    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await user.click(await canvas.findByRole("button", { name: "Next day" }));

    await user.click(await canvas.findByText("Original note"));
    await expect(dialogs.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(canvas.getByRole("button", { name }));
    const facts = within(await dialogs.findByRole("dialog", { name }));
    await user.click(
      facts.getByRole("button", { name: "Edit trip data on board" })
    );
    const cardLink = await canvas.findByRole("link", { name });
    const boardCard = cardLink.closest("li")!;
    await waitFor(() => expect(boardCard).toHaveFocus());
    await expect(
      canvas.getByRole("combobox", { name: "Star status" })
    ).toHaveValue("true");
    await expect(
      canvas.queryByRole("link", { name: "Garden" })
    ).not.toBeInTheDocument();

    const card = within(boardCard);
    await user.click(card.getByTitle("Edit note"));
    const note = card.getByRole("textbox", { name: "Trip note" });
    await user.clear(note);
    await user.type(note, "Ask for the exit map");
    await user.click(card.getByRole("button", { name: "Save" }));
    await user.click(
      canvas.getByRole("button", { name: "Return to itinerary" })
    );
    const entry = await canvas.findByRole("button", { name });
    await waitFor(() => expect(entry).toHaveFocus());
    await expect(
      canvas.getByRole("note", { name: "Trip note" })
    ).toHaveTextContent("Ask for the exit map");
    await expect(
      canvas.getByRole("textbox", { name: `Start clock for ${name}` })
    ).toHaveValue("09:00");

    await user.click(entry);
    const updated = within(await dialogs.findByRole("dialog", { name }));
    const trip = within(updated.getByRole("region", { name: "Trip data" }));
    await waitFor(() =>
      expect(trip.getByText("Ask for the exit map")).toBeVisible()
    );
    await user.click(
      updated.getByRole("button", { name: "Edit trip data on board" })
    );
    await user.click(
      await canvas.findByRole("button", { name: `Remove ${name} from trip` })
    );
    const removal = within(await dialogs.findByRole("alertdialog"));
    await waitFor(() =>
      expect(removal.getByText(/Day 2.*09:00.*09:45/)).toBeVisible()
    );
    await user.click(removal.getByRole("button", { name: "Delete" }));
    await user.click(
      await canvas.findByRole("button", { name: "Return to itinerary" })
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: /Jun 11, 2099/ })
      ).toHaveFocus()
    );
    await expect(
      canvas.queryByRole("button", { name })
    ).not.toBeInTheDocument();
  }
};

export const RemovingAScheduledAttractionRequiresItsDayPreview: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      saved.days[1].entries.push(savedCasinoEntry);
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const removals = fn();
    server.delete(
      "http://localhost:8080/trips/1/attractions/0",
      (_schema, request) => {
        removals(JSON.parse(request.requestBody || "null"));
        return new MirageResponse(204);
      },
      { timing: 0 }
    );

    const remove = await canvas.findByRole("button", {
      name: "Remove Casino of Monte-Carlo from trip"
    });
    await user.click(remove);
    const dialog = within(
      await overlay(canvasElement).findByRole("alertdialog")
    );
    await waitFor(() =>
      expect(dialog.getByText(/Day 2.*09:00.*09:45/)).toBeVisible()
    );
    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    await expect(remove).toBeVisible();
    await expect(removals).not.toHaveBeenCalled();

    await user.click(remove);
    const reopened = within(
      await overlay(canvasElement).findByRole("alertdialog")
    );
    await waitFor(() =>
      expect(reopened.getByText(/Day 2.*09:00.*09:45/)).toBeVisible()
    );
    await user.click(reopened.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(remove).not.toBeInTheDocument());
    await expect(removals).toHaveBeenCalledTimes(1);
    await expect(removals).toHaveBeenCalledWith({ entryId: 21 });
  }
};

export const ExcludingAScheduledAttractionRequiresReviewingTheChangedPreview: Story =
  {
    parameters: { savedAttractions: SAVED_ATTRACTIONS },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const user = setupUser();
      const parent = overlay(canvasElement);
      const exclusion = fn();
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      saved.days[1].entries = [savedCasinoEntry];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      const moveUrl = "http://localhost:8080/trips/1/board/attractions/0";
      server.put(
        moveUrl,
        (_schema, request) => {
          exclusion(JSON.parse(request.requestBody));
          saved.days[1].entries = [];
          saved.days[2].entries = [
            {
              ...savedCasinoEntry,
              entryId: 22,
              timing: {
                ...savedCasinoEntry.timing,
                start: "2099-06-12T09:00+02:00",
                end: "2099-06-12T09:45+02:00"
              }
            }
          ];
          return new MirageResponse(
            409,
            {},
            {
              errorCode: "RESOURCE_HAS_DEPENDENCIES",
              errorMessage: "The itinerary consequences changed."
            }
          );
        },
        { timing: 0 }
      );

      await canvas.findByRole("link", { name: "Casino of Monte-Carlo" });
      const source = columnFor(canvasElement, "Top Attractions");
      const excluded = columnFor(canvasElement, "Excluded Attractions");
      const card = (
        await within(source).findByRole("link", {
          name: "Casino of Monte-Carlo"
        })
      ).closest("li.attraction") as HTMLElement;
      const drag = new DataTransfer();
      fireEvent.dragStart(card, { dataTransfer: drag });
      await new Promise((resolve) => setTimeout(resolve, 0));
      fireEvent.drop(excluded, { dataTransfer: drag });
      const dialog = within(await parent.findByRole("alertdialog"));
      await dialog.findByText(/Day 2.*09:00.*09:45/);
      await expect(exclusion).not.toHaveBeenCalled();
      await user.click(
        dialog.getByRole("button", { name: "Move to Excluded" })
      );

      await user.click(
        await canvas.findByRole("button", {
          name: "Review itinerary consequences"
        })
      );
      const renewed = within(await parent.findByRole("alertdialog"));
      await renewed.findByText(/Day 3.*09:00.*09:45/);
      await expect(exclusion).toHaveBeenCalledTimes(1);
      await expect(exclusion).toHaveBeenCalledWith({
        targetGroup: "EXCLUDED",
        previousAttractionId: null,
        nextAttractionId: null,
        itineraryRemoval: { entryId: 21 }
      });
      server.put(
        moveUrl,
        (_schema, request) => {
          exclusion(JSON.parse(request.requestBody));
          saved.days[2].entries = [];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
      await user.click(
        renewed.getByRole("button", { name: "Move to Excluded" })
      );

      await within(excluded).findByRole("link", {
        name: "Casino of Monte-Carlo"
      });
      await expect(exclusion).toHaveBeenNthCalledWith(2, {
        targetGroup: "EXCLUDED",
        previousAttractionId: null,
        nextAttractionId: null,
        itineraryRemoval: { entryId: 22 }
      });
    }
  };

const casinoAndGardenBoard = [
  ...SAVED_ATTRACTIONS,
  { ...SAVED_ATTRACTIONS[0], attractionId: 5, attractionName: "Garden" }
];

export const RemoveAllKeepsTheScheduledAttractionInTheCity: Story = {
  parameters: {
    savedAttractions: casinoAndGardenBoard,
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      saved.days[1].entries.push(savedCasinoEntry);
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const removals = fn();
    server.delete(
      "http://localhost:8080/trips/1/attractions/:attractionId",
      (_schema, request) => {
        removals(request.params.attractionId, request.requestBody);
        return new MirageResponse(204);
      },
      { timing: 0 }
    );

    await user.click(
      await canvas.findByRole("button", {
        name: "Remove all attractions from Monaco"
      })
    );
    const alert = await overlay(canvasElement).findByRole("alertdialog");
    const dialog = within(alert);
    await waitFor(() =>
      expect(
        dialog.getByText(/Remove all unscheduled attractions from Monaco/)
      ).toBeVisible()
    );
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitForModalToClose(canvasElement, alert);

    await waitFor(() =>
      expect(
        canvas.queryByRole("link", { name: "Garden" })
      ).not.toBeInTheDocument()
    );
    await expect(
      canvas.getByRole("link", { name: "Casino of Monte-Carlo" })
    ).toBeVisible();
    await expect(removals).toHaveBeenCalledTimes(1);
    await expect(removals.mock.calls[0][0]).toBe("5");
    await expect(removals.mock.calls[0][1] || "").toBe("");
  }
};

const planGardenName =
  "Garden of the Royal Botanical Collection and Natural History Museum";
const excludedCinema = "Cinecitta Studios";
const niceStops = Array.from({ length: 10 }, (_, index) => ({
  ...SAVED_ATTRACTIONS[0],
  attractionId: 20 + index,
  attractionName: `Nice stop ${index + 1}`,
  cityName: "Nice",
  attractionCategory: "HISTORIC_SITE"
}));

export const PlanLinksToSavedEntriesAndKeepsTheBoardFilters: Story = {
  parameters: {
    trip: { ...ITINERARY_TRIP, hasItineraryEntries: true },
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        workingHours: dailyMuseumHours,
        visitDuration: { minMinutes: 45, maxMinutes: 45 },
        note: "Arrive before the crowds."
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 5,
        attractionName: planGardenName,
        permanentlyClosedAt: "2025-06-18T10:00:00"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 6,
        attractionName: "Unscheduled Museum",
        mustVisit: false
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 7,
        attractionName: excludedCinema,
        cityName: "Nice",
        attractionGroup: "EXCLUDED"
      },
      ...niceStops
    ],
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture("2025-06-10", "2025-06-24");
      saved.timeZone = "Europe/Rome";
      saved.unscheduledAttractions.push({
        attractionId: 6,
        name: "Unscheduled Museum",
        place: "Monaco",
        infoFrom: "Lonely Planet",
        attractionGroup: "PRIMARY",
        mustVisit: false,
        category: "ART_MUSEUM"
      });
      saved.days[0].entries.push({
        entryId: 21,
        attractionId: 0,
        name: "Casino of Monte-Carlo",
        category: "POINT_OF_INTEREST_AND_LANDMARK",
        infoFrom: "Lonely Planet",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        fixedStart: false,
        warnings: [],
        timing: {
          start: "2025-06-10T09:00+02:00",
          end: "2025-06-10T09:45+02:00",
          zone: "Europe/Rome"
        }
      });
      saved.days[10].entries.push({
        entryId: 42,
        attractionId: 5,
        name: planGardenName,
        category: "PARK",
        infoFrom: "Lonely Planet",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        fixedStart: false,
        warnings: [],
        timing: {
          start: "2025-06-20T09:00+02:00",
          end: "2025-06-20T09:45+02:00",
          zone: "Europe/Rome"
        }
      });
      niceStops.forEach(({ attractionId, attractionName }, index) => {
        const { date, entries } = saved.days[index];
        entries.push({
          entryId: 100 + index,
          attractionId,
          name: attractionName,
          category: "HISTORIC_SITE",
          infoFrom: "Lonely Planet",
          attractionGroup: "PRIMARY",
          mustVisit: true,
          fixedStart: false,
          warnings: [],
          timing: {
            start: `${date}T12:00+02:00`,
            end: `${date}T12:30+02:00`,
            zone: "Europe/Rome"
          }
        });
      });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        "http://localhost:8080/trips/1/attractions/visit-history",
        () => [
          {
            attractionId: 5,
            visits: [
              {
                tripId: 2,
                tripName: "Spring visit to Monaco",
                tripToDate: "2024-06-10",
                rating: "EXCELLENT",
                wouldVisitAgain: true
              }
            ]
          }
        ],
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const scheduledStatus = /^In itinerary \u00b7 Day /;
    await canvas.findByRole("link", { name: planGardenName });
    await findCheckSign(canvasElement, "Not yet checked");
    await expect(
      canvas.getByRole("button", { name: "Review" })
    ).toHaveAttribute("aria-current", "step");
    await expect(
      canvas.queryByRole("link", { name: scheduledStatus })
    ).not.toBeInTheDocument();

    await user.click(canvas.getByRole("button", { name: "Prepare" }));
    await expect(
      canvas.queryByRole("link", { name: scheduledStatus })
    ).not.toBeInTheDocument();

    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await expect(
      canvas.queryByRole("link", { name: scheduledStatus })
    ).not.toBeInTheDocument();
    const plan = canvas.getByRole("button", { name: "Plan" });
    await user.click(plan);

    const casino = canvas.getByRole("link", { name: "Casino of Monte-Carlo" });
    const casinoDay = await within(casino.closest("li")!).findByRole("link", {
      name: "In itinerary \u00b7 Day 1"
    });
    await expect(casinoDay).toHaveTextContent(/^Day 1$/);
    const garden = canvas.getByRole("link", { name: planGardenName });
    const status = within(garden.closest("li")!).getByRole("link", {
      name: "In itinerary \u00b7 Day 11"
    });
    const museum = canvas.getByRole("link", { name: "Unscheduled Museum" });
    const itineraryCounts = (): HTMLElement =>
      within(
        canvas.getByRole("button", { name: "Filters on demand" }).parentElement!
      ).getByRole("status");
    const expectedCounts = /^12 in itinerary \u00b7 1 not in itinerary$/;
    await expect(itineraryCounts()).toBeVisible();
    await expect(itineraryCounts()).toHaveTextContent(expectedCounts);
    await expect(museum).toHaveAccessibleDescription("Not in itinerary");
    await expect(
      canvas.getByRole("link", { name: excludedCinema })
    ).not.toHaveAccessibleDescription("Not in itinerary");
    await expect(
      within(museum.closest("li")!).queryByRole("link", {
        name: scheduledStatus
      })
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByText("Still to schedule")
    ).not.toBeInTheDocument();

    await user.click(canvas.getByRole("button", { name: "Filters on demand" }));
    await user.selectOptions(
      canvas.getByRole("combobox", { name: "Star status" }),
      "true"
    );
    status.focus();
    await expect(status).toHaveAccessibleDescription("Fri 20 Jun \u00b7 09:00");
    await user.keyboard("{Enter}");
    await expect(
      await canvas.findByRole("heading", { name: "Friday, Jun 20, 2025" })
    ).toBeVisible();
    const entry = canvas.getByRole("listitem", { name: planGardenName });
    await waitFor(() => expect(entry).toHaveFocus());

    await user.click(plan);
    await expect(
      canvas.getByRole("combobox", { name: "Star status" })
    ).toHaveValue("true");
    await expect(
      canvas.queryByRole("link", { name: "Unscheduled Museum" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "In itinerary \u00b7 Day 11" })
    ).toBeVisible();
    await expect(itineraryCounts()).toHaveTextContent(expectedCounts);
  }
};

export const PlanScheduledCardsLayout: Story = {
  parameters: PlanLinksToSavedEntriesAndKeepsTheBoardFilters.parameters
};

const planStatusTrip = {
  ...ITINERARY_TRIP,
  fromDate: "2099-06-10",
  toDate: "2099-06-11"
};

const planStatusUnscheduled: GetItineraryResponse["unscheduledAttractions"] = [
  {
    attractionId: 42,
    name: "Market steps",
    place: "Florence",
    attractionGroup: "SECONDARY",
    mustVisit: false,
    category: "HISTORIC_SITE",
    infoFrom: "Lonely Planet",
    visitDuration: { minMinutes: 45, maxMinutes: 45 }
  }
];

export const FoodAndDrinkAtVenues: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = compositionTimeline();
      const [first, second] = saved.days[0].entries;
      const venues: AttractionEntry[] = [
        { ...first, name: "Bar Roma", category: "BEVERAGE_SPOT" },
        { ...second, name: "Luna Cafe", category: "EATERY" }
      ];
      saved.days[0].entries = venues;
      const dish: UnscheduledAttraction = {
        attractionId: 7,
        name: "Ravioli",
        category: "FOOD",
        infoFrom: "City guide",
        attractionGroup: "PRIMARY",
        mustVisit: false,
        place: "Rome"
      };
      saved.unscheduledAttractions = [
        dish,
        { ...dish, attractionId: 9, name: "Limoncello", category: "DRINK" }
      ];
      for (const {
        attractionId,
        name,
        category
      } of saved.unscheduledAttractions) {
        server.get(
          `http://localhost:8080/attractions/${attractionId}`,
          () => ({
            ...museumCatalogue,
            attractionId,
            attractionName: name,
            attractionCategory: category
          }),
          { timing: 0 }
        );
      }
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${entryUrl}/grouped-attractions`,
        (_schema, request) => {
          const join: JoinItineraryAttractionRequest = JSON.parse(
            request.requestBody
          );
          const venue = venues.find(
            ({ entryId }) => entryId === Number(request.params.entryId)
          )!;
          const member = saved.unscheduledAttractions.find(
            ({ attractionId }) => attractionId === join.attractionId
          )!;
          venue.groupedAttractions = [
            ...(venue.groupedAttractions ?? []),
            { ...member, contributionMinutes: 0, warnings: [] }
          ];
          saved.unscheduledAttractions = saved.unscheduledAttractions.filter(
            ({ attractionId }) => attractionId !== join.attractionId
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  }
};

export const AddsADishToLunchWithoutSchedulingAnotherStop: Story = {
  parameters: {
    trip: planStatusTrip,
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 7,
        attractionName: "Ravioli",
        attractionCategory: "FOOD"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 8,
        attractionName: "Cafe Roma",
        attractionCategory: "EATERY"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 9,
        attractionName: "Limoncello",
        attractionCategory: "DRINK"
      },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 10,
        attractionName: "Bar Roma",
        attractionCategory: "BEVERAGE_SPOT"
      }
    ],
    configureTripServer: (server: Server) => {
      const dish = {
        attractionId: 7,
        name: "Ravioli",
        category: "FOOD",
        infoFrom: "Lonely Planet",
        attractionGroup: "PRIMARY",
        mustVisit: true,
        place: "Rome"
      } as const;
      const restaurant = {
        ...dish,
        attractionId: 8,
        name: "Cafe Roma",
        category: "EATERY"
      } as const;
      const drink = {
        ...dish,
        attractionId: 9,
        name: "Limoncello",
        category: "DRINK"
      } as const;
      const saved = itineraryFixture<ItineraryEntry>(
        planStatusTrip.fromDate,
        planStatusTrip.toDate,
        [dish, restaurant, drink]
      );
      const lunch: TypedItineraryEntryResponse = {
        entryId: 55,
        kind: "MEAL",
        name: "Lunch at Marco's",
        fixedStart: false,
        warnings: [],
        timing: {
          start: "2099-06-10T12:00+02:00",
          end: "2099-06-10T13:00+02:00",
          zone: "Europe/Rome"
        }
      };
      saved.days[0].entries = [lunch];
      saved.timeZone = "Europe/Rome";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${itineraryUrl}/entries/55/grouped-attractions`,
        (_schema, request) => {
          const body = JSON.parse(request.requestBody);
          compositionWrites(body);
          const member = saved.unscheduledAttractions.find(
            ({ attractionId }) => attractionId === body.attractionId
          )!;
          lunch.groupedAttractions = [
            ...(lunch.groupedAttractions ?? []),
            { ...member, contributionMinutes: 0, warnings: [] }
          ];
          saved.unscheduledAttractions = saved.unscheduledAttractions.filter(
            ({ attractionId }) => attractionId !== body.attractionId
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const meal = within(
      await canvas.findByRole("listitem", { name: "Lunch at Marco's" })
    );
    await user.click(
      meal.getByRole("button", {
        name: "Add food or drink to Lunch at Marco's"
      })
    );
    const candidates = within(
      meal.getByRole("list", { name: "Candidates for Lunch at Marco's" })
    );
    await expect(
      candidates.queryByRole("button", { name: "Add Cafe Roma" })
    ).not.toBeInTheDocument();
    await user.click(candidates.getByRole("button", { name: "Add Ravioli" }));
    const members = within(
      await meal.findByRole("list", {
        name: "Grouped attractions on Lunch at Marco's"
      })
    );
    await expect(
      members.getByRole("button", { name: "Ravioli" })
    ).toBeVisible();
    await expect(
      members.queryByText(/min|brief stop/i)
    ).not.toBeInTheDocument();
    await expect(
      meal.getByRole("textbox", { name: "End clock for Lunch at Marco's" })
    ).toHaveValue("13:00");
    await expect(compositionWrites).toHaveBeenLastCalledWith({
      attractionId: 7
    });
    dropItineraryItem(
      canvas.getByRole("article", { name: "Limoncello" }),
      meal.getByRole("button", { name: "Lunch at Marco's" })
    );
    await expect(
      await members.findByRole("button", { name: "Limoncello" })
    ).toBeVisible();
    await user.click(
      meal.getByRole("button", { name: "Actions for Lunch at Marco's" })
    );
    const body = overlay(canvasElement);
    await user.click(
      await body.findByRole("menuitem", { name: "Remove from itinerary" })
    );
    const removal = await body.findByRole("dialog", {
      name: "Remove Lunch at Marco's?"
    });
    await waitFor(() =>
      expect(
        within(removal).getByText(/The meal and its note will be removed\./)
      ).toBeVisible()
    );
    await user.click(within(removal).getByRole("button", { name: "Cancel" }));
    await waitForModalToClose(canvasElement, removal);
    await expect(
      meal.getByRole("textbox", { name: "End clock for Lunch at Marco's" })
    ).toHaveValue("13:00");
    await user.click(canvas.getByRole("button", { name: "Plan" }));
    const dish = within(
      canvas.getByRole("link", { name: "Ravioli" }).closest("li")!
    );
    const dishDay = await dish.findByRole("link", {
      name: "In itinerary \u00b7 Day 1"
    });
    await user.hover(dishDay);
    await expect(
      await overlay(canvasElement).findByRole("tooltip")
    ).toHaveTextContent(/10 Jun.*12:00.*With Lunch at Marco's/);
    await expect(canvas.getByText("2 in itinerary")).toBeVisible();
    await user.click(dishDay);
    const focusedMeal = await canvas.findByRole("listitem", {
      name: "Lunch at Marco's"
    });
    await waitFor(() => expect(focusedMeal).toHaveFocus());
    await user.click(canvas.getByRole("button", { name: "Edit" }));
    for (const name of ["Ravioli", "Limoncello"]) {
      const card = within(canvas.getByRole("link", { name }).closest("li")!);
      await expect(
        card.queryByTitle("Add working hours")
      ).not.toBeInTheDocument();
      await expect(
        card.queryByTitle("Add visit duration")
      ).not.toBeInTheDocument();
    }
    for (const name of ["Cafe Roma", "Bar Roma"]) {
      const card = within(canvas.getByRole("link", { name }).closest("li")!);
      await expect(card.getByTitle("Add working hours")).toBeVisible();
      await expect(card.getByRole("button", { name: "+ visit" })).toBeVisible();
    }
  }
};

export const GroupsAStandaloneAttractionAndLinksItFromPlan: Story = {
  parameters: {
    trip: planStatusTrip,
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 42,
        attractionName: "Spanish Steps",
        attractionCategory: "HISTORIC_SITE"
      }
    ],
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const host = {
        entryId: 51,
        attractionId: 41,
        name: "Piazza Navona",
        cityId: 12,
        attractionGroup: "PRIMARY",
        category: "HISTORIC_SITE",
        infoFrom: "Lonely Planet",
        mustVisit: true,
        fixedStart: true,
        warnings: [],
        timing: {
          start: "2099-06-10T09:00+02:00",
          end: "2099-06-10T09:45+02:00",
          zone: "Europe/Rome"
        }
      } as const;
      const transfer = {
        fromEntryId: 52,
        toEntryId: 53,
        steps: [{ mode: "WALKING", minutes: 15 }]
      } satisfies ItineraryTransferDto;
      const member = {
        attractionId: 42,
        name: "Spanish Steps",
        attractionGroup: "PRIMARY",
        category: "HISTORIC_SITE",
        infoFrom: "Lonely Planet",
        mustVisit: true,
        tripNote: "Use the steps by the fountain.",
        visitDuration: { minMinutes: 5, maxMinutes: 15 }
      } as const;
      const candidates = [
        {
          ...member,
          attractionId: 43,
          name: "Roman Forum",
          place: "Italy"
        },
        {
          ...member,
          attractionId: 44,
          name: "Pasquino",
          mainAttractionId: host.attractionId,
          place: "Rome",
          visitDuration: { minMinutes: 0, maxMinutes: 5 }
        }
      ];
      const saved = itineraryFixture(
        planStatusTrip.fromDate,
        planStatusTrip.toDate,
        candidates
      );
      saved.timeZone = "Europe/Rome";
      saved.days[0].entries = [{ ...host, warnings: [] }];
      const stepTiming = {
        start: "2099-06-11T13:00+02:00",
        end: "2099-06-11T13:05+02:00",
        zone: "Europe/Rome"
      };
      const lookout = {
        ...host,
        cityId: 32,
        entryId: 53,
        attractionId: 45,
        name: "Lookout",
        warnings: [],
        timing: {
          ...stepTiming,
          start: "2099-06-11T13:30+02:00",
          end: "2099-06-11T14:00+02:00"
        }
      };
      saved.days[1].entries = [
        {
          ...member,
          entryId: 52,
          cityId: host.cityId,
          fixedStart: true,
          warnings: [],
          timing: stepTiming,
          outgoingTransfer: transfer
        },
        lookout
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.get("http://localhost:8080/attractions/42", () => ({
        ...museumCatalogue,
        attractionId: 42,
        attractionName: "Spanish Steps",
        permanentlyClosedAt: undefined
      }));
      server.post(
        `${entryUrl}/grouped-attractions`,
        (_schema, request) => {
          compositionWrites(JSON.parse(request.requestBody));
          const groupedHost = {
            ...host,
            warnings: [],
            timing: { ...host.timing, end: "2099-06-10T09:50+02:00" },
            groupedAttractions: [
              {
                ...member,
                contributionMinutes: 5,
                warnings: []
              }
            ]
          };
          saved.days[0].entries = [groupedHost];
          saved.days[1].entries = [lookout];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "On the entry for Piazza Navona"
      })
    );
    const candidates = within(
      canvas.getByRole("list", { name: "Candidates for Piazza Navona" })
    );
    await expect(
      candidates
        .getAllByRole("button")
        .slice(0, 3)
        .map((button) => button.getAttribute("aria-label"))
    ).toEqual(["Add Pasquino", "Move Spanish Steps", "Add Roman Forum"]);
    await expect(candidates.getByText("Adds 5 min")).toBeVisible();
    await expect(
      candidates.getByRole("button", { name: "Add Pasquino" })
    ).toHaveAccessibleDescription("Adds 5 min");
    const search = canvas.getByRole("searchbox", {
      name: "Search attractions to group with Piazza Navona"
    });
    await user.type(search, "Spanish");
    await expect(
      candidates.queryByRole("button", { name: "Add Pasquino" })
    ).not.toBeInTheDocument();
    await expect(candidates.getByText(/Day 2.*13:00/)).toBeVisible();

    await user.click(
      candidates.getByRole("button", { name: "Move Spanish Steps" })
    );
    const confirmation = await overlay(canvasElement).findByRole("dialog");
    const dialog = within(confirmation);
    await waitFor(() =>
      expect(dialog.getByText(/separate start and lock/)).toBeVisible()
    );
    await expect(dialog.getByText("Spanish Steps to Lookout")).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitForModalToClose(canvasElement, confirmation);
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.click(
      candidates.getByRole("button", { name: "Move Spanish Steps" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", {
        name: "Move into group"
      })
    );

    const group = within(
      await canvas.findByRole("list", {
        name: "Grouped attractions on Piazza Navona"
      })
    );
    await expect(group.getByText(/Historic site.*5 min/)).toBeVisible();
    await expect(compositionWrites).toHaveBeenCalledWith({
      attractionId: 42,
      sourceEntryId: 52,
      transfersToRemoveWithSourceEntry: [
        {
          fromEntryId: 52,
          toEntryId: 53,
          steps: [{ mode: "WALKING", minutes: 15 }]
        }
      ]
    });
    await user.click(group.getByRole("button", { name: "Spanish Steps" }));
    const factsDialog = await overlay(canvasElement).findByRole("dialog", {
      name: "Spanish Steps"
    });
    const facts = within(factsDialog);
    await waitFor(() =>
      expect(facts.getByText("Use the steps by the fountain.")).toBeVisible()
    );
    await user.click(facts.getByRole("button", { name: "Close" }));
    await waitForModalToClose(canvasElement, factsDialog);

    await user.click(canvas.getByRole("button", { name: "Plan" }));
    const status = await canvas.findByRole("link", {
      name: "In itinerary \u00b7 Day 1"
    });
    await user.click(status);
    const host = await canvas.findByRole("listitem", { name: "Piazza Navona" });
    await waitFor(() => expect(host).toHaveFocus());
  }
};

function groupedCompositionTimeline(): ItineraryFixture {
  const saved = compositionTimeline();
  const [host] = saved.days[0].entries;
  const [cafe] = saved.unscheduledAttractions;
  host.timing.end = "2099-06-10T09:45+02:00";
  host.groupedAttractions = [
    {
      ...cafe,
      contributionMinutes: 5,
      warnings: [],
      tripNote: "Use the side door."
    },
    {
      attractionId: 7,
      name: "Courtyard",
      attractionGroup: "PRIMARY",
      category: "HISTORIC_SITE",
      infoFrom: "Lonely Planet",
      mustVisit: false,
      contributionMinutes: 10,
      warnings: []
    }
  ];
  saved.unscheduledAttractions = [];
  return saved;
}

function groupedContributionTimeline(): ItineraryFixture {
  const saved = itineraryFixture("2099-06-10", "2099-06-24");
  saved.timeZone = "Europe/Rome";
  saved.checkState = "MANUALLY_CHECKED";
  saved.lastCheckedAt = "2099-06-09T12:00:00Z";
  saved.days[0].entries = [
    {
      entryId: 42,
      attractionId: 5,
      name: "Museum",
      attractionGroup: "PRIMARY",
      category: "HISTORIC_SITE",
      infoFrom: "Lonely Planet",
      mustVisit: false,
      fixedStart: true,
      visitDuration: { minMinutes: 45, maxMinutes: 45 },
      warnings: [],
      timing: {
        start: "2099-06-10T09:00+02:00",
        end: "2099-06-10T10:05+02:00",
        zone: "Europe/Rome"
      },
      groupedAttractions: [
        {
          attractionId: 8,
          name: "Luna Cafe",
          attractionGroup: "SECONDARY",
          category: "EATERY",
          infoFrom: "Lonely Planet",
          mustVisit: false,
          contributionMinutes: 5,
          visitDuration: { minMinutes: 2, maxMinutes: 5 },
          tripNote: "Use the side door.",
          warnings: []
        },
        {
          attractionId: 7,
          name: "Courtyard",
          attractionGroup: "PRIMARY",
          category: "HISTORIC_SITE",
          infoFrom: "Lonely Planet",
          mustVisit: false,
          contributionMinutes: 15,
          visitDuration: { minMinutes: 15, maxMinutes: 15 },
          warnings: []
        }
      ]
    },
    {
      entryId: 43,
      attractionId: 6,
      name: "Garden",
      attractionGroup: "SECONDARY",
      category: "PARK",
      infoFrom: "Lonely Planet",
      mustVisit: false,
      fixedStart: true,
      visitDuration: { minMinutes: 30, maxMinutes: 30 },
      warnings: [],
      timing: {
        start: "2099-06-10T11:00+02:00",
        end: "2099-06-10T11:30+02:00",
        zone: "Europe/Rome"
      }
    }
  ];
  return saved;
}

export const EditsAndCancelsTheSavedContributionFromTheMembersRow: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = groupedContributionTimeline();
      const [host] = saved.days[0].entries;
      const [member] = host.groupedAttractions ?? [];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/grouped-attractions/:attractionId/duration-contribution`,
        (_schema, request) => {
          const edit: UpdateGroupedAttractionContributionRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(
            request.params.entryId,
            request.params.attractionId,
            edit
          );
          member.contributionMinutes = edit.contributionMinutes;
          host.timing.end = "2099-06-10T10:02+02:00";
          saved.checkState = "CHANGED_SINCE_LAST_CHECK";
          saved.changeNotices = [
            {
              entryId: 42,
              subject: "Museum",
              date: "2099-06-10",
              reasons: ["PLANNED_LENGTH_CHANGED", "GROUP_CHANGED"]
            }
          ];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const actions = await canvas.findByRole("button", {
      name: "Actions for Luna Cafe"
    });
    actions.focus();
    await user.keyboard("{Enter}");
    const editAction = await body.findByRole("menuitem", {
      name: "Edit contribution..."
    });
    await waitFor(() => expect(editAction).toHaveFocus());
    await user.keyboard("{Enter}");
    const cancelled = within(
      await body.findByRole("dialog", {
        name: "Edit contribution for Luna Cafe"
      })
    );
    const input = cancelled.getByRole("textbox", {
      name: /^Contribution \(minutes\)/
    });
    await expect(input).toHaveValue("5");
    await waitFor(() =>
      expect(cancelled.getByText("Current visit duration: 2m-5m")).toBeVisible()
    );
    await user.clear(input);
    await user.type(input, "1.5");
    await expect(
      cancelled.getByRole("button", { name: "Save contribution" })
    ).toBeDisabled();
    await expect(
      cancelled.getByText("Enter a non-negative whole contribution in minutes.")
    ).toBeVisible();
    await user.clear(input);
    await user.type(input, "2");
    await user.click(cancelled.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(actions).toHaveFocus());
    await expect(compositionWrites).not.toHaveBeenCalled();

    const open = async (): Promise<ReturnType<typeof within>> => {
      await user.click(
        await canvas.findByRole("button", { name: "Actions for Luna Cafe" })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Edit contribution..." })
      );
      return within(
        await body.findByRole("dialog", {
          name: "Edit contribution for Luna Cafe"
        })
      );
    };
    const confirmed = await open();
    const minutes = confirmed.getByRole("textbox", {
      name: /^Contribution \(minutes\)/
    });
    await expect(minutes).toHaveValue("5");
    await user.clear(minutes);
    await user.type(minutes, "2");
    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(
        body.queryByRole("dialog", { name: "Edit contribution for Luna Cafe" })
      ).not.toBeInTheDocument()
    );
    await expect(
      canvas.getByRole("textbox", { name: "Start clock for Museum" })
    ).toHaveValue("09:00");
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("10:02");
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveAccessibleDescription(/Planned length: 62 min\./);
    const members = within(
      canvas.getByRole("list", { name: "Grouped attractions on Museum" })
    );
    await expect(members.getAllByRole("listitem")[0]).toHaveTextContent(
      "Luna Cafe"
    );
    await expect(members.getAllByRole("listitem")[1]).toHaveTextContent(
      "Courtyard"
    );
    await expect(members.getByText(/Eatery.*2 min/)).toBeVisible();
    await expect(members.getByText("Use the side door.")).toBeVisible();
    await expect(
      canvas.getByRole("button", {
        name: "Fixed start for Museum",
        pressed: true
      })
    ).toBeVisible();
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(compositionWrites).toHaveBeenCalledWith("42", "8", {
      contributionMinutes: 2
    });
    await expect(
      canvas.getByText("Luna Cafe's duration contribution updated.")
    ).toBeVisible();

    const reopened = await open();
    await expect(
      reopened.getByRole("textbox", { name: /^Contribution \(minutes\)/ })
    ).toHaveValue("2");
    await waitFor(() =>
      expect(reopened.getByText("Current visit duration: 2m-5m")).toBeVisible()
    );
    await user.click(reopened.getByRole("button", { name: "Cancel" }));
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
  }
};

export const KeepsARejectedContributionEditAvailableOnTheMembersRow: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = groupedContributionTimeline();
      const [host, next] = saved.days[0].entries;
      const [member] = host.groupedAttractions ?? [];
      member.contributionMinutes = 2;
      host.timing.end = "2099-06-10T10:02+02:00";
      next.timing.start = "2099-06-10T10:04+02:00";
      next.timing.end = "2099-06-10T10:34+02:00";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/grouped-attractions/:attractionId/duration-contribution`,
        (_schema, request) => {
          const edit: UpdateGroupedAttractionContributionRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(
            request.params.entryId,
            request.params.attractionId,
            edit
          );
          return new MirageResponse(
            400,
            {},
            {
              errorCode: "BAD_REQUEST",
              errorMessage:
                "That timing conflicts with the fixed start of Garden. Choose another clock or length."
            }
          );
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Actions for Luna Cafe" })
    );
    await user.click(
      await body.findByRole("menuitem", { name: "Edit contribution..." })
    );
    const dialog = within(
      await body.findByRole("dialog", {
        name: "Edit contribution for Luna Cafe"
      })
    );
    const input = dialog.getByRole("textbox", {
      name: /^Contribution \(minutes\)/
    });
    await expect(input).toHaveValue("2");
    await user.clear(input);
    await user.type(input, "5");
    await user.click(dialog.getByRole("button", { name: "Save contribution" }));

    await waitFor(() =>
      expect(
        dialog.getByText(
          "That timing conflicts with the fixed start of Garden. Choose another clock or length."
        )
      ).toBeVisible()
    );
    await expect(input).toHaveValue("5");
    await expect(
      dialog.getByRole("button", { name: "Save contribution" })
    ).toBeEnabled();
    await expect(canvas.getByLabelText("End clock for Museum")).toHaveValue(
      "10:02"
    );
    await expect(canvas.getByLabelText("Start clock for Garden")).toHaveValue(
      "10:04"
    );
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(compositionWrites).toHaveBeenCalledWith("42", "8", {
      contributionMinutes: 5
    });

    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        body.queryByRole("dialog", { name: "Edit contribution for Luna Cafe" })
      ).not.toBeInTheDocument()
    );
    const members = within(
      canvas.getByRole("list", { name: "Grouped attractions on Museum" })
    );
    await expect(members.getByText(/Eatery.*2 min/)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /^Changed since last check/ })
    ).not.toBeInTheDocument();
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
  }
};

export const InspectsAnUnconfirmedZeroContributionBeforeADeliberateRetry: Story =
  {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      configureTripServer: (server: Server) => {
        compositionWrites.mockClear();
        const saved = groupedContributionTimeline();
        const [host] = saved.days[0].entries;
        const [member] = host.groupedAttractions ?? [];
        member.visitDuration = { minMinutes: 0, maxMinutes: 5 };
        server.get(itineraryUrl, () => saved, { timing: 0 });
        server.put(
          `${entryUrl}/grouped-attractions/:attractionId/duration-contribution`,
          (_schema, request) => {
            const edit: UpdateGroupedAttractionContributionRequest = JSON.parse(
              request.requestBody
            );
            compositionWrites(
              request.params.entryId,
              request.params.attractionId,
              edit
            );
            return new MirageResponse(
              500,
              {},
              {
                errorCode: "INTERNAL_SERVER_ERROR",
                errorMessage: "The reply could not be confirmed."
              }
            );
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const body = overlay(canvasElement);
      const user = setupUser();
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      await user.click(
        await canvas.findByRole("button", { name: "Actions for Luna Cafe" })
      );
      await user.click(
        await body.findByRole("menuitem", { name: "Edit contribution..." })
      );
      const contributionDialog = await body.findByRole("dialog", {
        name: "Edit contribution for Luna Cafe"
      });
      const dialog = within(contributionDialog);
      const minutes = dialog.getByRole("textbox", {
        name: /^Contribution \(minutes\)/
      });
      await expect(minutes).toHaveValue("5");
      await user.clear(minutes);
      await user.type(minutes, "0");
      await user.click(
        dialog.getByRole("button", { name: "Save contribution" })
      );
      await user.click(
        await dialog.findByRole("button", { name: "Inspect saved itinerary" })
      );
      await waitFor(() =>
        expect(
          dialog.getByText(
            "Compare this entry change with the saved itinerary before trying again."
          )
        ).toBeVisible()
      );
      await expect(minutes).toHaveValue("0");
      await expect(canvas.getByLabelText("End clock for Museum")).toHaveValue(
        "10:05"
      );
      await expect(compositionWrites).toHaveBeenCalledTimes(1);

      const applied = groupedContributionTimeline();
      const [host] = applied.days[0].entries;
      const [member] = host.groupedAttractions ?? [];
      member.contributionMinutes = 0;
      member.visitDuration = { minMinutes: 0, maxMinutes: 5 };
      host.timing.end = "2099-06-10T10:00+02:00";
      applied.checkState = "CHANGED_SINCE_LAST_CHECK";
      applied.changeNotices = [
        {
          entryId: 42,
          subject: "Museum",
          date: "2099-06-10",
          reasons: ["PLANNED_LENGTH_CHANGED", "GROUP_CHANGED"]
        }
      ];
      server.put(
        `${entryUrl}/grouped-attractions/:attractionId/duration-contribution`,
        (_schema, request) => {
          const edit: UpdateGroupedAttractionContributionRequest = JSON.parse(
            request.requestBody
          );
          compositionWrites(
            request.params.entryId,
            request.params.attractionId,
            edit
          );
          server.get(itineraryUrl, () => applied, { timing: 0 });
          return new MirageResponse(
            500,
            {},
            {
              errorCode: "INTERNAL_SERVER_ERROR",
              errorMessage: "The reply could not be confirmed."
            }
          );
        },
        { timing: 0 }
      );
      await user.click(
        dialog.getByRole("button", { name: "Save contribution" })
      );
      await user.click(
        await dialog.findByRole("button", { name: "Inspect saved itinerary" })
      );
      await waitForModalToClose(canvasElement, contributionDialog);
      await expect(
        canvas.getByRole("textbox", { name: "End clock for Museum" })
      ).toHaveValue("10:00");
      const members = within(
        canvas.getByRole("list", { name: "Grouped attractions on Museum" })
      );
      await expect(members.getByText(/Eatery.*0 min/)).toBeVisible();
      await expect(compositionWrites).toHaveBeenCalledTimes(2);
      await expect(compositionWrites).toHaveBeenNthCalledWith(1, "42", "8", {
        contributionMinutes: 0
      });
      await expect(compositionWrites).toHaveBeenNthCalledWith(2, "42", "8", {
        contributionMinutes: 0
      });
    }
  };

export const ReordersGroupedAttractionsWithoutChangingTheHostClock: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = groupedCompositionTimeline();
      const [host] = saved.days[0].entries;
      const [cafe, courtyard] = host.groupedAttractions ?? [];
      cafe.workingHours = dailyWorkingHours({
        opens: "11:00",
        closes: "11:30"
      });
      courtyard.workingHours = dailyWorkingHours({ span: "00-24" });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.put(
        `${entryUrl}/grouped-attractions/order`,
        (_schema, request) => {
          compositionWrites(JSON.parse(request.requestBody));
          host.groupedAttractions = host.groupedAttractions?.toReversed();
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const members = within(
      await canvas.findByRole("list", {
        name: "Grouped attractions on Museum"
      })
    );
    await expect(members.getByText("Use the side door.")).toBeVisible();
    await expect(
      within(members.getAllByRole("listitem")[0]).getByText(
        "Definite conflict:"
      )
    ).toBeVisible();
    await user.click(
      members.getByRole("button", { name: "Actions for Courtyard" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", { name: "Move up" })
    );

    await waitFor(() =>
      expect(members.getAllByRole("listitem")[0]).toHaveTextContent("Courtyard")
    );
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(compositionWrites).toHaveBeenCalledWith({
      attractionIds: [7, 8]
    });
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Museum" })
    ).toHaveValue("09:45");
    await expect(members.getByText("Use the side door.")).toBeVisible();
    await expect(members.getAllByText("Definite conflict:")).toHaveLength(1);
    await expect(
      within(members.getAllByRole("listitem")[1]).getByText(
        "Definite conflict:"
      )
    ).toBeVisible();
  }
};

export const RemovingAGroupMemberRevealsItsCollapsedCity: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      const saved = groupedCompositionTimeline();
      const [host] = saved.days[0].entries;
      const [cafe, courtyard] = host.groupedAttractions ?? [];
      cafe.workingHours = dailyWorkingHours({
        opens: "11:00",
        closes: "11:30"
      });
      courtyard.workingHours = dailyWorkingHours({ span: "00-24" });
      const returned = { ...cafe, place: "Rome" };
      saved.unscheduledAttractions = [
        { ...returned, attractionId: 9, name: "Market" },
        { ...returned, attractionId: 10, place: "Florence", name: "Bakery" },
        // The returned card must be beyond the rendered rows when Rome reopens.
        ...Array.from({ length: 105 }, (_, index) => ({
          ...returned,
          attractionId: 100 + index,
          name: `Rome cafe ${index + 1}`
        }))
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.delete(
        `${itineraryUrl}/entries/42/grouped-attractions/8`,
        () => {
          host.groupedAttractions = [courtyard];
          host.timing.end = "2099-06-10T09:40+02:00";
          saved.unscheduledAttractions.push(returned);
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialogs = overlay(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const pool = within(
      await canvas.findByRole("region", { name: "Unscheduled attractions" })
    );
    await expect(canvas.getByText("Definite conflict:")).toBeVisible();
    await user.click(pool.getByRole("button", { name: "Rome 106" }));
    await user.click(pool.getByRole("button", { name: "Florence 1" }));
    await user.click(
      canvas.getByRole("button", { name: "Actions for Luna Cafe" })
    );
    await user.click(
      await dialogs.findByRole("menuitem", { name: "Remove from group" })
    );
    const confirm = within(
      await dialogs.findByRole("dialog", { name: "Remove Luna Cafe?" })
    );
    await user.click(
      confirm.getByRole("button", { name: "Remove attraction" })
    );

    await waitFor(() =>
      expect(
        pool.getByRole("button", { name: "Details for Luna Cafe" })
      ).toHaveFocus()
    );
    await expect(
      pool.getByRole("button", { name: "Florence 1" })
    ).toHaveAttribute("aria-expanded", "false");
    await expect(
      canvas.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
  }
};

export const ExtractsAGroupedAttractionToAnEmptyDayOnlyAfterConfirmation: Story =
  {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      configureTripServer: (server: Server) => {
        compositionWrites.mockClear();
        const saved = groupedCompositionTimeline();
        const [host] = saved.days[0].entries;
        const [member, courtyard] = host.groupedAttractions ?? [];
        server.get(itineraryUrl, () => saved, { timing: 0 });
        server.post(
          `${entryUrl}/grouped-attractions/:attractionId/extract`,
          (_schema, request) => {
            compositionWrites(
              request.params.attractionId,
              JSON.parse(request.requestBody)
            );
            host.groupedAttractions = [courtyard];
            host.timing.end = "2099-06-10T09:40+02:00";
            saved.days[1].entries = [
              {
                ...member,
                entryId: 44,
                fixedStart: false,
                timing: {
                  start: "2099-06-11T13:15+02:00",
                  end: "2099-06-11T13:20+02:00",
                  zone: "Europe/Rome"
                }
              }
            ];
            return new MirageResponse(204);
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const dialogs = overlay(canvasElement);
      const user = setupUser();
      await user.click(
        await canvas.findByRole("button", { name: "Itinerary" })
      );
      const open = async (): Promise<ReturnType<typeof within>> => {
        await user.click(
          await canvas.findByRole("button", { name: "Actions for Luna Cafe" })
        );
        await user.click(
          await dialogs.findByRole("menuitem", { name: "Extract to day..." })
        );
        return within(
          await dialogs.findByRole("dialog", { name: "Extract Luna Cafe" })
        );
      };
      const cancelled = await open();
      await expect(
        cancelled.queryByRole("textbox", { name: "Start clock" })
      ).not.toBeInTheDocument();
      await user.selectOptions(
        cancelled.getByRole("combobox", { name: "Day" }),
        "2099-06-11"
      );
      await user.type(
        cancelled.getByRole("textbox", { name: "Start clock" }),
        "13:15"
      );
      await user.click(cancelled.getByRole("button", { name: "Cancel" }));
      await expect(compositionWrites).not.toHaveBeenCalled();

      const confirmed = await open();
      await user.selectOptions(
        confirmed.getByRole("combobox", { name: "Day" }),
        "2099-06-11"
      );
      await user.type(
        confirmed.getByRole("textbox", { name: "Start clock" }),
        "13:15"
      );
      await user.click(
        confirmed.getByRole("button", { name: "Extract attraction" })
      );

      const extracted = within(
        await canvas.findByRole("listitem", { name: "Luna Cafe" })
      );
      await expect(
        extracted.getByRole("textbox", { name: "Start clock for Luna Cafe" })
      ).toHaveValue("13:15");
      const timing = await openEntryTiming(canvasElement, user, "Luna Cafe");
      await expect(
        timing.getByRole("textbox", { name: "Planned length for Luna Cafe" })
      ).toHaveValue("5");
      await expect(
        extracted.getByRole("button", { name: "Lock start for Luna Cafe" })
      ).toHaveAttribute("aria-pressed", "false");
      await expect(extracted.getByText("Use the side door.")).toBeVisible();
      await expect(compositionWrites).toHaveBeenCalledTimes(1);
      await expect(compositionWrites).toHaveBeenCalledWith("8", {
        date: "2099-06-11",
        startTime: "13:15"
      });
    }
  };

export const DragsAGroupedAttractionOntoAnotherEntry: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = groupedCompositionTimeline();
      const [host, destination] = saved.days[0].entries;
      const [cafe, courtyard] = host.groupedAttractions ?? [];
      host.workingHours = dailyWorkingHours({
        opens: "09:00",
        closes: "09:40"
      });
      destination.workingHours = dailyWorkingHours({
        opens: "11:00",
        closes: "11:30"
      });
      cafe.workingHours = dailyWorkingHours({
        opens: "09:35",
        closes: "09:45"
      });
      courtyard.workingHours = dailyWorkingHours({ span: "00-24" });
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${entryUrl}/grouped-attractions/:attractionId/move-to-entry/:destinationEntryId`,
        (_schema, request) => {
          compositionWrites(
            request.params.entryId,
            request.params.attractionId,
            request.params.destinationEntryId,
            request.requestBody ?? ""
          );
          host.groupedAttractions = [courtyard];
          host.timing.end = "2099-06-10T09:40+02:00";
          destination.groupedAttractions = [cafe];
          destination.timing.end = "2099-06-10T11:35+02:00";
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(await canvas.findByRole("button", { name: "Itinerary" }));
    const group = await canvas.findByRole("list", {
      name: "Grouped attractions on Museum"
    });
    const museum = within(canvas.getByRole("listitem", { name: "Museum" }));
    const garden = within(canvas.getByRole("listitem", { name: "Garden" }));
    const cafe = within(group).getAllByRole("listitem")[0];
    await expect(
      museum.getByText("Closes at 09:40. Planned end 09:45.")
    ).toBeVisible();
    await expect(
      within(cafe).queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      garden.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    dropItineraryItem(cafe, canvas.getByRole("button", { name: "Garden" }));

    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Move Luna Cafe?"
      })
    );
    await expect(
      dialog.getByRole("combobox", { name: "Destination entry" })
    ).toHaveValue("43");
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Move attraction" }));

    const destination = within(
      await canvas.findByRole("list", { name: "Grouped attractions on Garden" })
    );
    await expect(destination.getByText("Use the side door.")).toBeVisible();
    await expect(
      within(group).queryByRole("button", { name: "Luna Cafe" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("textbox", { name: "End clock for Garden" })
    ).toHaveValue("11:35");
    await expect(
      museum.queryByText("Definite conflict:")
    ).not.toBeInTheDocument();
    await expect(
      garden.getByText("Closes at 11:30. Planned end 11:35.")
    ).toBeVisible();
    await expect(
      destination.getByText(/Closed throughout the host interval/)
    ).toBeVisible();
    await expect(compositionWrites).toHaveBeenCalledTimes(1);
    await expect(compositionWrites).toHaveBeenCalledWith("42", "8", "43", "");
  }
};

export const BoardDeletionPreviewsGroupDissolutionBeforeRemovingTheHost: Story =
  {
    parameters: {
      savedAttractions: SAVED_ATTRACTIONS,
      configureTripServer: (server: Server) => {
        compositionWrites.mockClear();
        const saved = itineraryFixture("2099-06-10", "2099-06-24");
        const [cafe, courtyard] =
          groupedCompositionTimeline().days[0].entries[0].groupedAttractions ??
          [];
        saved.days[1].entries = [
          {
            ...savedCasinoEntry,
            groupedAttractions: [
              cafe,
              { ...courtyard, warnings: ["PERMANENTLY_CLOSED"] }
            ]
          }
        ];
        server.get(itineraryUrl, () => saved, { timing: 0 });
        server.delete(
          "http://localhost:8080/trips/1/attractions/0",
          (_schema, request) => {
            compositionWrites(JSON.parse(request.requestBody));
            saved.days[1].entries = [];
            return new MirageResponse(204);
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const user = setupUser();
      const dialogs = overlay(canvasElement);
      const remove = await canvas.findByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      });
      const open = async (): Promise<ReturnType<typeof within>> => {
        await user.click(remove);
        const dialog = within(await dialogs.findByRole("alertdialog"));
        await waitFor(() =>
          expect(
            dialog.getByText("Luna Cafe: returns to Unscheduled attractions")
          ).toBeVisible()
        );
        await expect(
          dialog.getByText(
            "Courtyard: does not return to Unscheduled attractions"
          )
        ).toBeVisible();
        await expect(dialog.getByText(/Day 2/)).toBeVisible();
        return dialog;
      };
      const cancelled = await open();
      await user.click(cancelled.getByRole("button", { name: "Cancel" }));
      await expect(compositionWrites).not.toHaveBeenCalled();

      const confirmed = await open();
      await user.click(confirmed.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(remove).not.toBeInTheDocument());
      await expect(compositionWrites).toHaveBeenCalledTimes(1);
      await expect(compositionWrites).toHaveBeenCalledWith({
        entryId: 21,
        groupedAttractionIdsToRemove: [8, 7]
      });
    }
  };

export const CorrectsMissingDurationOnlyWhenAddingAGroupedAttraction: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: (server: Server) => {
      compositionWrites.mockClear();
      const saved = compositionTimeline();
      const member = {
        ...saved.unscheduledAttractions[0],
        visitDuration: undefined
      };
      saved.unscheduledAttractions = [member];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        `${entryUrl}/grouped-attractions`,
        (_schema, request) => {
          compositionWrites(JSON.parse(request.requestBody));
          saved.days[0].entries[0].groupedAttractions = [
            {
              ...member,
              contributionMinutes: 0,
              visitDuration: { minMinutes: 0, maxMinutes: 0 },
              warnings: []
            }
          ];
          saved.unscheduledAttractions = [];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialogs = overlay(canvasElement);
    const user = setupUser();
    const itinerary = await canvas.findByRole("button", { name: "Itinerary" });
    await waitFor(() => expect(itinerary).toBeEnabled());
    await user.click(itinerary);
    await user.click(
      await canvas.findByRole("button", { name: "On the entry for Museum" })
    );
    const candidates = within(
      canvas.getByRole("list", { name: "Candidates for Museum" })
    );
    const add = candidates.getByRole("button", { name: "Add Luna Cafe" });
    await user.click(add);
    const dialog = within(
      await dialogs.findByRole("dialog", { name: "Add Luna Cafe to Museum" })
    );
    await user.type(
      dialog.getByRole("textbox", { name: "Visit duration" }),
      "5m"
    );
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect(compositionWrites).not.toHaveBeenCalled();

    await user.click(add);
    const corrected = within(
      await dialogs.findByRole("dialog", { name: "Add Luna Cafe to Museum" })
    );
    const duration = corrected.getByRole("textbox", { name: "Visit duration" });
    await expect(duration).toHaveValue("");
    await user.type(duration, "0.01h{Enter}");
    await expect(duration).toHaveValue("0.01h");
    await expect(compositionWrites).not.toHaveBeenCalled();
    await user.clear(duration);
    await user.type(duration, "0");
    await expect(corrected.getByText("Adds 0 min")).toBeVisible();
    await expect(duration).toHaveAccessibleDescription("Adds 0 min");
    await user.click(corrected.getByRole("button", { name: "Add to group" }));
    await expect(compositionWrites).toHaveBeenCalledWith({
      attractionId: 8,
      visitDuration: { minMinutes: 0, maxMinutes: 0 }
    });
    const group = within(
      await canvas.findByRole("list", { name: "Grouped attractions on Museum" })
    );
    await expect(
      group.getByRole("button", { name: "Luna Cafe" })
    ).toBeVisible();
    await expect(group.getByText(/Eatery.*0 min/)).toBeVisible();
  }
};

const savedMarketSteps: AttractionEntry = {
  entryId: 51,
  attractionId: 42,
  name: "Market steps",
  category: "HISTORIC_SITE",
  infoFrom: "Lonely Planet",
  attractionGroup: "SECONDARY",
  mustVisit: false,
  fixedStart: false,
  warnings: [],
  timing: {
    start: "2099-06-10T09:00+02:00",
    end: "2099-06-10T09:45+02:00",
    zone: "Europe/Rome"
  }
};

export const PlanUpdatesStatusAfterSchedulingAndRefresh: Story = {
  parameters: {
    trip: planStatusTrip,
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 42,
        attractionName: "Market steps",
        attractionCategory: "HISTORIC_SITE",
        attractionGroup: "SECONDARY",
        mustVisit: false
      }
    ],
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture(
        planStatusTrip.fromDate,
        planStatusTrip.toDate,
        planStatusUnscheduled
      );
      saved.timeZone = "Europe/Rome";
      server.get(itineraryUrl, () => saved, { timing: 0 });
      server.post(
        schedulingUrl,
        () => {
          saved.days[0].entries.push(savedMarketSteps);
          saved.unscheduledAttractions = [];
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const plan = await canvas.findByRole("button", { name: "Plan" });
    await user.click(plan);
    const market = canvas.getByRole("link", { name: "Market steps" });
    await waitFor(() =>
      expect(market).toHaveAccessibleDescription("Not in itinerary")
    );

    await user.click(canvas.getByRole("button", { name: "Itinerary" }));
    await user.click(
      await canvas.findByRole("button", { name: "Add Market steps" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("menuitem", {
        name: /Jun 10, 2099/
      })
    );
    const draft = within(
      await canvas.findByRole("form", { name: "Add Market steps" })
    );
    await user.type(draft.getByLabelText("Start clock"), "09:00");
    await user.tab();
    await canvas.findByRole("listitem", { name: "Market steps" });
    await user.click(plan);
    const status = "In itinerary \u00b7 Day 1";
    await expect(
      await canvas.findByRole("link", { name: status })
    ).toBeVisible();

    server.get(itineraryUrl, () => new MirageResponse(503), { timing: 0 });
    const refresh = canvas.getByRole("button", { name: "Refresh trip board" });
    await user.click(refresh);
    await expect(
      await canvas.findByText(/Scheduled status may be out of date/)
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: status })).toBeVisible();
    await expect(canvas.getByText("1 in itinerary")).toBeVisible();

    const moved = itineraryFixture(
      planStatusTrip.fromDate,
      planStatusTrip.toDate
    );
    moved.timeZone = "Europe/Rome";
    moved.days[1].entries.push({
      ...savedMarketSteps,
      timing: {
        start: "2099-06-11T09:00+02:00",
        end: "2099-06-11T09:45+02:00",
        zone: "Europe/Rome"
      }
    });
    server.get(itineraryUrl, () => moved, { timing: 0 });
    await user.click(refresh);
    const movedStatus = "In itinerary \u00b7 Day 2";
    await expect(
      await canvas.findByRole("link", { name: movedStatus })
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: status })
    ).not.toBeInTheDocument();

    const updated = itineraryFixture(
      planStatusTrip.fromDate,
      planStatusTrip.toDate,
      planStatusUnscheduled
    );
    updated.timeZone = "Europe/Rome";
    server.get(itineraryUrl, () => updated, { timing: 0 });
    canvasElement.ownerDocument.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() =>
      expect(
        canvas.queryByRole("link", { name: movedStatus })
      ).not.toBeInTheDocument()
    );
    await expect(
      canvas.getByRole("link", { name: "Market steps" })
    ).toHaveAccessibleDescription("Not in itinerary");
    await expect(canvas.getByText("0 in itinerary")).toBeVisible();
  }
};

export const PlanModePersistsMovesBetweenColumns: Story = {
  parameters: {
    savedAttractions: [
      ...SAVED_ATTRACTIONS,
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 1,
        attractionName: "Oceanographic Museum",
        attractionGroup: "SECONDARY"
      }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await canvas.findByLabelText(
      /Visited in "Riviera 2025"/,
      {},
      { timeout: 5000 }
    );
    await user.click(canvas.getByRole("button", { name: /Plan/ }));

    const sourceColumn = columnFor(canvasElement, "Top Attractions");
    const targetColumn = columnFor(canvasElement, "Secondary Spots");
    const sourceCard = within(sourceColumn)
      .getByRole("link", { name: "Casino of Monte-Carlo" })
      .closest("li.attraction") as HTMLElement;
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(sourceCard, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(targetColumn, { dataTransfer });

    await within(targetColumn).findByRole("link", {
      name: "Casino of Monte-Carlo"
    });
    await expect(
      within(sourceColumn).queryByRole("link", {
        name: "Casino of Monte-Carlo"
      })
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(boardMoves).toHaveBeenCalledTimes(1);
      expect(boardMoves).toHaveBeenCalledWith("1", "0", {
        targetGroup: "SECONDARY",
        previousAttractionId: 1,
        nextAttractionId: null
      });
    });
  }
};

export const PlanModePersistsOrderWithinColumn: Story = {
  parameters: {
    savedAttractions: [
      ...SAVED_ATTRACTIONS,
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 1,
        attractionName: "Oceanographic Museum"
      }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await canvas.findByLabelText(
      /Visited in "Riviera 2025"/,
      {},
      { timeout: 5000 }
    );
    await user.click(canvas.getByRole("button", { name: /Plan/ }));

    const topColumn = columnFor(canvasElement, "Top Attractions");
    await expect(
      Array.from(topColumn.querySelectorAll("li.attraction")).map((card) =>
        card.getAttribute("data-id")
      )
    ).toEqual(["0", "1"]);

    const sourceCard = within(topColumn)
      .getByRole("link", { name: "Oceanographic Museum" })
      .closest("li.attraction") as HTMLElement;
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(sourceCard, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.dragOver(topColumn, { clientY: -1, dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(topColumn, { dataTransfer });

    await waitFor(() => {
      expect(
        Array.from(topColumn.querySelectorAll("li.attraction")).map((card) =>
          card.getAttribute("data-id")
        )
      ).toEqual(["1", "0"]);
      expect(boardMoves).toHaveBeenCalledTimes(1);
      expect(boardMoves).toHaveBeenCalledWith("1", "1", {
        targetGroup: "PRIMARY",
        previousAttractionId: null,
        nextAttractionId: 0
      });
    });
  }
};

export const BackButtonReturnsToTripsList: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);

    await user.click(await canvas.findByRole("button", { name: "My Trips" }));

    await expect(await canvas.findByText("My Trips list page")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "My Trips" })
    ).not.toBeInTheDocument();
  }
};

export const TripTroveButtonReturnsHome: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);

    await user.click(await canvas.findByRole("button", { name: "Trip Trove" }));

    await expect(await canvas.findByText("Home page")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Trip Trove" })
    ).not.toBeInTheDocument();
  }
};

export const SearchModalShowsAllSearchOptionsWithConfirmDisabled: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const modalElement = await openSearchForAttraction(canvasElement, user);
    const modal = within(modalElement);

    await expect(
      modal.getByRole("button", { name: "Country" })
    ).toBeInTheDocument();
    await expect(
      modal.getByRole("button", { name: "Region" })
    ).toBeInTheDocument();
    await expect(
      modal.getByRole("button", { name: "City" })
    ).toBeInTheDocument();
    await expect(
      modal.getByRole("button", { name: "Main attraction" })
    ).toBeInTheDocument();
    await expect(
      modal.getByRole("button", { name: "Attraction" })
    ).toBeInTheDocument();
    await expect(modal.getByRole("button", { name: "Update" })).toBeDisabled();
  }
};

export const SearchSuggestionsOverlayDialogContent: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const modalElement = await openSearchForAttraction(canvasElement, user);
    const modal = within(modalElement);
    const input = modal.getByRole("textbox");

    await user.type(input, "Mon");
    const suggestion = await modal.findByRole(
      "menuitem",
      { name: "Monaco" },
      { timeout: 5000 }
    );
    const dialogContent = input.closest(".fui-DialogContent") as HTMLElement;

    expect(dialogContent).not.toBeNull();
    expect(
      dialogContent.ownerDocument.defaultView?.getComputedStyle(dialogContent)
        .overflowY
    ).toBe("visible");
    expect(suggestion.getBoundingClientRect().bottom).toBeGreaterThan(
      dialogContent.getBoundingClientRect().bottom
    );
  }
};

export const ShowsLoadFailureWhenTripNotFound: Story = {
  parameters: { initialTripId: "999" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "The trip couldn't be loaded.",
        {},
        { timeout: 3000 }
      )
    ).toBeVisible();
    await expect(
      canvas.queryByRole("navigation", { name: "Trip steps" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: /Prepare/ })
    ).not.toBeInTheDocument();
  }
};

export const SwitchingSearchOptionMovesSelectedHighlight: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const modalElement = await openSearchForAttraction(canvasElement, user);
    const modal = within(modalElement);

    // Country is selected by default.
    await expect(
      modal.getByRole("button", { name: "Country" })
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(modal.getByRole("button", { name: "Region" }));
    await waitFor(() =>
      expect(modal.getByRole("button", { name: "Region" })).toHaveAttribute(
        "aria-pressed",
        "true"
      )
    );
    await expect(
      modal.getByRole("button", { name: "Country" })
    ).toHaveAttribute("aria-pressed", "false");
  }
};

export const CancelDismissesSearchModal: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const modalElement = await openSearchForAttraction(canvasElement, user);
    await user.click(
      within(modalElement).getByRole("button", { name: "Cancel" })
    );
    await waitFor(
      () => {
        expect(
          overlay(canvasElement).queryByRole("heading", {
            name: "Modifying Trip Planner"
          })
        ).not.toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  }
};

const searchAndAddCountry = async (
  canvasElement: HTMLElement,
  user: User,
  query: string,
  suggestion: string
): Promise<void> => {
  const modalElement = await openSearchForAttraction(canvasElement, user);
  const modal = within(modalElement);
  // Country is the default search option.
  await user.type(modal.getByRole("textbox"), query);
  await user.click(
    await modal.findByRole("menuitem", { name: suggestion }, { timeout: 5000 })
  );
  const update = modal.getByRole("button", { name: "Update" });
  await waitFor(() => expect(update).toBeEnabled());
  await user.click(update);
  await waitFor(
    () =>
      expect(
        overlay(canvasElement).queryByRole("heading", {
          name: "Modifying Trip Planner"
        })
      ).not.toBeInTheDocument(),
    { timeout: 8000 }
  );
  await within(canvasElement).findByRole("button", { name: "Add attractions" });
};

export const AddsAttractionsWhenSearchSubmitted: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");

    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(
        overlay(canvasElement).queryByRole("heading", {
          name: "Modifying Trip Planner"
        })
      ).not.toBeInTheDocument()
    );
    await expect(
      await canvas.findAllByRole(
        "heading",
        { name: "Monaco" },
        { timeout: 8000 }
      )
    ).toHaveLength(2);
    await expect(
      canvas.getByRole("button", { name: "Remove Casino Square from trip" })
    ).toBeInTheDocument();
    await user.click(
      canvas.getByRole("button", { name: "Collapse Monaco (City)" })
    );
    await expect(
      canvas.queryByRole("link", { name: "Casino of Monte-Carlo" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Casino Square" })
    ).toBeVisible();
    await user.click(
      canvas.getByRole("button", {
        name: "Remove all attractions from Monaco (Region)"
      })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    await user.click(
      await canvas.findByRole("button", { name: "Expand Monaco" })
    );
    await expect(
      canvas.getByRole("link", { name: "Casino of Monte-Carlo" })
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: "Casino Square" })
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText("City")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Region")).not.toBeInTheDocument();
  }
};

export const StagesCompletePrepareDraft: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    const otherWrites = fn();
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      },
      { timing: 0 }
    );
    server.delete(
      "http://localhost:8080/trips/1/attractions/:attractionId",
      otherWrites
    );
    server.put("http://localhost:8080/trips/1/board", otherWrites);

    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    await user.click(
      await canvas.findByRole("button", {
        name: "Remove Casino Square from trip"
      })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    const header = within(
      canvas.getByRole("region", { name: "Trip overview" })
    );
    await expect(saves).not.toHaveBeenCalled();
    await expect(otherWrites).not.toHaveBeenCalled();
    await expect(boardMoves).not.toHaveBeenCalled();
    await user.click(
      await header.findByRole("button", { name: "Save to trip (2)" })
    );

    await header.findByText("2 changes saved");
    await expect(saves).toHaveBeenCalledTimes(2);
    await expect(saves).toHaveBeenNthCalledWith(1, {
      attractionId: 0,
      attractionGroup: "SECONDARY"
    });
    await expect(saves).toHaveBeenNthCalledWith(2, {
      attractionId: 2,
      attractionGroup: "EXCLUDED"
    });
    await expect(otherWrites).not.toHaveBeenCalled();
    await expect(
      header.queryByRole("button", { name: /Save to trip/ })
    ).not.toBeInTheDocument();
    await expect(
      header.getByRole("button", { name: "Prepare" })
    ).toHaveAttribute("aria-current", "step");
  }
};

export const GuardsLeavingTheWholePrepareDraft: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");
    await user.click(
      await canvas.findByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    await user.click(canvas.getByRole("button", { name: "My Trips" }));

    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Save your Prepare changes?"
      })
    );
    await user.click(dialog.getByRole("button", { name: "Stay" }));
    await expect(
      await canvas.findByRole("button", { name: "Save to trip (2)" })
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Vilnius Old Town" })
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: "Casino of Monte-Carlo" })
    ).not.toBeInTheDocument();

    await user.click(canvas.getByRole("button", { name: "My Trips" }));
    await user.click(
      await overlay(canvasElement).findByRole("button", {
        name: "Leave without saving"
      })
    );
    await expect(await canvas.findByText("My Trips list page")).toBeVisible();
  }
};

export const KeepsRejectedPrepareDraftForCorrection: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    const responses = [
      new MirageResponse(400, {}, { errorMessage: "Review this selection." }),
      new MirageResponse(204),
      new MirageResponse(204)
    ];
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return responses.shift() ?? new MirageResponse(500);
      },
      { timing: 200 }
    );
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    const edit = await canvas.findByRole("button", { name: "Edit" });
    await user.click(edit);
    await canvas.findAllByText("Review this selection.");
    await expect(
      canvas.getByRole("button", { name: "Prepare" })
    ).toHaveAttribute("aria-current", "step");
    await expect(
      await canvas.findByRole("button", { name: "Save to trip (3)" })
    ).toBeEnabled();

    await user.click(
      canvas.getByRole("button", { name: "Remove Casino Square from trip" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    await user.click(edit);
    await waitFor(() => expect(edit).toHaveAttribute("aria-current", "step"));
    await expect(saves).toHaveBeenCalledTimes(3);
    await expect(saves).toHaveBeenNthCalledWith(2, {
      attractionId: 0,
      attractionGroup: "SECONDARY"
    });
    await expect(saves).toHaveBeenNthCalledWith(3, {
      attractionId: 2,
      attractionGroup: "EXCLUDED"
    });
    await expect(
      canvas.queryByRole("button", { name: "Add attractions" })
    ).not.toBeInTheDocument();
  }
};

const allMonacoAttractionsInCity = (server: Server): void => {
  server.db.attractions.update(
    { regionName: "Monaco" },
    { cityName: "Monaco" }
  );
};

export const RetriesPlacementWithoutAddingTheAttractionAgain: Story = {
  parameters: {
    savedAttractions: SAVED_ATTRACTIONS,
    configureTripServer: allMonacoAttractionsInCity
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const additions = fn();
    const moves = fn();
    const responses = [
      new MirageResponse(400, {}, { errorMessage: "Review this placement." }),
      new MirageResponse(204)
    ];
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        additions(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      },
      { timing: 0 }
    );
    server.put(
      "http://localhost:8080/trips/1/board/attractions/1",
      (_schema, request) => {
        moves(JSON.parse(request.requestBody));
        return responses.shift() ?? new MirageResponse(500);
      },
      { timing: 0 }
    );

    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    await user.click(
      canvas.getByRole("button", { name: "Remove Larvotto Beach from trip" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    const top = columnFor(canvasElement, "Top Attractions");
    const square = within(top)
      .getByRole("link", { name: "Casino Square" })
      .closest("li.attraction") as HTMLElement;
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(square, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.dragOver(top, { clientY: -1, dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(top, { dataTransfer });
    await expect(additions).not.toHaveBeenCalled();
    await expect(moves).not.toHaveBeenCalled();

    await user.click(
      await canvas.findByRole("button", { name: "Save to trip (1)" })
    );
    await canvas.findAllByText(
      /1 of 2 changes saved\. Review this placement\./
    );
    await expect(additions).toHaveBeenCalledTimes(1);
    await expect(additions).toHaveBeenCalledWith({
      attractionId: 1,
      attractionGroup: "PRIMARY"
    });
    await expect(moves).toHaveBeenCalledTimes(1);
    await expect(moves).toHaveBeenCalledWith({
      targetGroup: "PRIMARY",
      previousAttractionId: null,
      nextAttractionId: 0
    });
    const retry = await canvas.findByRole("button", {
      name: "Save to trip (1)"
    });
    await expect(retry).toBeEnabled();
    await expect(
      Array.from(top.querySelectorAll("li.attraction")).map((card) =>
        card.getAttribute("data-id")
      )
    ).toEqual(["1", "0"]);

    await user.click(retry);
    await waitFor(() => expect(moves).toHaveBeenCalledTimes(2));
    await expect(moves.mock.calls[1]).toEqual(moves.mock.calls[0]);
    await expect(additions).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        canvas.queryByRole("button", { name: /Save to trip/ })
      ).not.toBeInTheDocument()
    );
  }
};

export const InspectsSavedTripBeforeResubmittingUnconfirmedPrepare: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    const responses = [
      new MirageResponse(500, {}, { errorMessage: "Save not confirmed." }),
      new MirageResponse(204)
    ];
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return responses.shift() ?? new MirageResponse(500);
      },
      { timing: 0 }
    );
    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");
    await user.click(canvas.getByRole("button", { name: "Save to trip (1)" }));
    await canvas.findAllByText("Save not confirmed.");
    const save = await canvas.findByRole("button", {
      name: "Save to trip (1)"
    });
    await expect(save).toBeDisabled();
    await expect(
      canvas.getByRole("link", { name: "Vilnius Old Town" })
    ).toBeVisible();
    await user.click(
      canvas.getAllByRole("button", { name: "Reload saved planning" })[0]
    );
    const inspection = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Inspect saved trip"
      })
    );
    await waitFor(() =>
      expect(inspection.getByText("Casino of Monte-Carlo")).toBeVisible()
    );
    await expect(
      inspection.queryByText("Vilnius Old Town")
    ).not.toBeInTheDocument();
    await expect(saves).toHaveBeenCalledTimes(1);
    await user.click(
      await inspection.findByRole("button", { name: "Keep draft" })
    );
    await expect(
      await canvas.findByRole("link", { name: "Vilnius Old Town" })
    ).toBeVisible();
    await expect(save).toBeEnabled();
    await expect(saves).toHaveBeenCalledTimes(1);

    await user.click(save);
    await waitFor(() => expect(saves).toHaveBeenCalledTimes(2));
    await canvas.findByText("1 change saved");
  }
};

export const ReaddingAStagedRemovalRestoresTripData: Story = {
  parameters: {
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        mustVisit: false,
        note: "Keep my trip note."
      }
    ],
    configureTripServer: (server: Server) => {
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      saved.days[1].entries.push({ ...savedCasinoEntry, mustVisit: false });
      server.get(itineraryUrl, () => saved, { timing: 0 });
    }
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await user.click(
      canvas.getByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      })
    );
    const removal = within(
      await overlay(canvasElement).findByRole("alertdialog")
    );
    await removal.findByText(/Day 2.*09:00.*09:45/);
    await user.click(removal.getByRole("button", { name: "Delete" }));
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");

    const city = canvas.getByRole("group", { name: "Monaco (City)" });
    const region = canvas.getByRole("group", { name: "Monaco (Region)" });
    await expect(
      within(columnFor(city, "Top Attractions")).getByRole("link", {
        name: "Casino of Monte-Carlo"
      })
    ).toBeVisible();
    await expect(canvas.getByText("Keep my trip note.")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Save to trip (2)" })
    ).toBeVisible();

    const square = canvas
      .getByRole("link", { name: "Casino Square" })
      .closest("li.attraction") as HTMLElement;
    const dataTransfer = new DataTransfer();
    fireEvent.dragStart(square, { dataTransfer });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.drop(columnFor(region, "Secondary Spots"), {
      dataTransfer
    });
    await user.click(
      canvas.getByRole("button", { name: "Remove Casino Square from trip" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    await expect(
      await canvas.findByRole("button", { name: "Save to trip (1)" })
    ).toBeVisible();

    await user.click(
      canvas.getByRole("button", { name: "Remove Larvotto Beach from trip" })
    );
    const beachRemoval = await overlay(canvasElement).findByRole("alertdialog");
    await user.click(
      await within(beachRemoval).findByRole("button", { name: "Delete" })
    );
    await waitForModalToClose(canvasElement, beachRemoval);
    await expect(await canvas.findByText("All changes saved")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /Save to trip/ })
    ).not.toBeInTheDocument();
    await expect(canvas.getByText("Keep my trip note.")).toBeVisible();
    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await user.click(canvas.getByRole("button", { name: "Plan" }));
    const casino = canvas.getByRole("link", { name: "Casino of Monte-Carlo" });
    await expect(
      await within(casino.closest("li")!).findByRole("link", {
        name: "In itinerary \u00b7 Day 2"
      })
    ).toBeVisible();
  }
};

export const LeavesOnlyTheUnsavedPrepareRemovalBehind: Story = {
  parameters: { savedAttractions: casinoAndGardenBoard },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    const parent = overlay(canvasElement);
    const saved = itineraryFixture("2099-06-10", "2099-06-24");
    saved.days[1].entries = [savedCasinoEntry];
    saved.days[2].entries = [
      {
        ...savedCasinoEntry,
        entryId: 22,
        attractionId: 5,
        name: "Garden",
        timing: {
          ...savedCasinoEntry.timing,
          start: "2099-06-12T11:00+02:00",
          end: "2099-06-12T11:45+02:00"
        }
      }
    ];
    server.get(itineraryUrl, () => saved, { timing: 0 });
    const removals = fn();
    server.delete(
      "http://localhost:8080/trips/1/attractions/0",
      (_schema, request) => {
        removals("0", JSON.parse(request.requestBody || "null"));
        saved.days[1].entries = [];
        return new MirageResponse(204);
      },
      { timing: 0 }
    );
    server.delete(
      "http://localhost:8080/trips/1/attractions/5",
      (_schema, request) => {
        removals("5", JSON.parse(request.requestBody || "null"));
        return new MirageResponse(
          400,
          {},
          { errorMessage: "Garden could not be removed." }
        );
      },
      { timing: 0 }
    );

    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      })
    );
    const casino = within(await parent.findByRole("alertdialog"));
    await casino.findByText(/Day 2.*09:00.*09:45/);
    await user.click(casino.getByRole("button", { name: "Delete" }));
    await user.click(
      canvas.getByRole("button", { name: "Remove Garden from trip" })
    );
    const garden = within(await parent.findByRole("alertdialog"));
    await garden.findByText(/Day 3.*11:00.*11:45/);
    await user.click(garden.getByRole("button", { name: "Delete" }));
    await expect(
      await canvas.findByRole("button", { name: "Save to trip (2)" })
    ).toBeVisible();
    await expect(removals).not.toHaveBeenCalled();

    await user.click(canvas.getByRole("button", { name: "Edit" }));
    await canvas.findByRole("button", { name: "Save to trip (1)" });
    await expect(removals).toHaveBeenNthCalledWith(1, "0", { entryId: 21 });
    await expect(removals).toHaveBeenNthCalledWith(2, "5", { entryId: 22 });

    await user.click(canvas.getByRole("button", { name: "My Trips" }));
    const leave = within(
      await parent.findByRole("dialog", { name: "Save your Prepare changes?" })
    );
    await user.click(
      leave.getByRole("button", { name: "Leave without saving" })
    );
    await expect(await canvas.findByText("My Trips list page")).toBeVisible();
    await expect(removals).toHaveBeenCalledTimes(2);
  }
};

export const PrepareDisclosesAndRemovesASharedTransferOnlyOnce: Story = {
  parameters: { savedAttractions: casinoAndGardenBoard },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const parent = overlay(canvasElement);
    const user = setupUser();
    const saved = itineraryFixture("2099-06-10", "2099-06-24");
    const transfer: ItineraryTransferDto = {
      fromEntryId: 21,
      toEntryId: 22,
      steps: [{ mode: "BUS", minutes: 25 }]
    };
    saved.days[1].entries = [
      { ...savedCasinoEntry, outgoingTransfer: transfer },
      {
        ...savedCasinoEntry,
        entryId: 22,
        attractionId: 5,
        name: "Garden",
        timing: {
          ...savedCasinoEntry.timing,
          start: "2099-06-11T11:00+02:00",
          end: "2099-06-11T11:45+02:00"
        }
      }
    ];
    server.get(itineraryUrl, () => saved, { timing: 0 });
    const removals = fn();
    server.delete(
      "http://localhost:8080/trips/1/attractions/:attractionId",
      (_schema, request) => {
        removals(request.params.attractionId, JSON.parse(request.requestBody));
        saved.days[1].entries.shift();
        return new MirageResponse(204);
      },
      { timing: 0 }
    );

    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await user.click(
      await canvas.findByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      })
    );
    const casino = within(await parent.findByRole("alertdialog"));
    await waitFor(() =>
      expect(casino.getByText("Casino of Monte-Carlo to Garden")).toBeVisible()
    );
    await expect(casino.getByText("Bus · 25m")).toBeVisible();
    await user.click(casino.getByRole("button", { name: "Delete" }));

    await user.click(
      await canvas.findByRole("button", { name: "Remove Garden from trip" })
    );
    const garden = within(await parent.findByRole("alertdialog"));
    await waitFor(() =>
      expect(garden.getByText("Casino of Monte-Carlo to Garden")).toBeVisible()
    );
    await user.click(garden.getByRole("button", { name: "Delete" }));
    await expect(removals).not.toHaveBeenCalled();

    await user.click(
      await canvas.findByRole("button", { name: "Save to trip (2)" })
    );
    await waitFor(() => expect(removals).toHaveBeenCalledTimes(2));
    await expect(removals).toHaveBeenNthCalledWith(1, "0", {
      entryId: 21,
      transfersToRemove: [transfer]
    });
    await expect(removals).toHaveBeenNthCalledWith(2, "5", {
      entryId: 22,
      transfersToRemove: []
    });
  }
};

const preparedGroupBoard = [
  { ...SAVED_ATTRACTIONS[0], attractionId: 2 },
  { ...SAVED_ATTRACTIONS[0], attractionId: 5, attractionName: "Garden" }
];

function prepareRemovesHostAndMember(
  host: TripAttractionFromServer,
  member: TripAttractionFromServer,
  firstRemoval: ItineraryRemovalRequest,
  secondRemoval: ItineraryRemovalRequest | null
): Story {
  return {
    parameters: { savedAttractions: preparedGroupBoard },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const parent = overlay(canvasElement);
      const user = setupUser();
      const saved = itineraryFixture("2099-06-10", "2099-06-24");
      saved.days[1].entries = [
        {
          ...savedCasinoEntry,
          attractionId: host.attractionId,
          name: host.attractionName,
          groupedAttractions: [
            {
              attractionId: member.attractionId,
              name: member.attractionName,
              category: "PARK",
              infoFrom: "Lonely Planet",
              attractionGroup: "PRIMARY",
              mustVisit: false,
              contributionMinutes: 5,
              warnings: []
            }
          ]
        }
      ];
      server.get(itineraryUrl, () => saved, { timing: 0 });
      const removals = fn();
      server.delete(
        "http://localhost:8080/trips/1/attractions/:attractionId",
        (_schema, request) => {
          removals(
            request.params.attractionId,
            JSON.parse(request.requestBody || "null")
          );
          return new MirageResponse(204);
        },
        { timing: 0 }
      );

      await user.click(await canvas.findByRole("button", { name: "Prepare" }));
      await user.click(
        await canvas.findByRole("button", {
          name: `Remove ${host.attractionName} from trip`
        })
      );
      const hostPreview = within(await parent.findByRole("alertdialog"));
      await waitFor(() =>
        expect(
          hostPreview.getByText(
            `${member.attractionName}: returns to Unscheduled attractions`
          )
        ).toBeVisible()
      );
      await user.click(hostPreview.getByRole("button", { name: "Delete" }));

      await user.click(
        await canvas.findByRole("button", {
          name: `Remove ${member.attractionName} from trip`
        })
      );
      const memberPreview = within(await parent.findByRole("alertdialog"));
      await waitFor(() =>
        expect(
          memberPreview.getByText(/subtract its saved 5 min/)
        ).toBeVisible()
      );
      await user.click(memberPreview.getByRole("button", { name: "Delete" }));
      await expect(removals).not.toHaveBeenCalled();

      await user.click(
        await canvas.findByRole("button", { name: "Save to trip (2)" })
      );
      await waitFor(() => expect(removals).toHaveBeenCalledTimes(2));
      await expect(removals).toHaveBeenNthCalledWith(1, "2", firstRemoval);
      await expect(removals).toHaveBeenNthCalledWith(2, "5", secondRemoval);
    }
  };
}

export const PrepareRemovesTheHostBeforeItsStagedMember =
  prepareRemovesHostAndMember(
    preparedGroupBoard[0],
    preparedGroupBoard[1],
    { entryId: 21, groupedAttractionIdsToRemove: [5] },
    null
  );

export const PrepareRemovesTheMemberBeforeItsStagedHost =
  prepareRemovesHostAndMember(
    preparedGroupBoard[1],
    preparedGroupBoard[0],
    { entryId: 21 },
    { entryId: 21, groupedAttractionIdsToRemove: [] }
  );

export const NewTripNotesDoNotCopyCatalogueTips: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");
    const edit = canvas.getByRole("button", { name: "Edit" });
    await user.click(edit);
    await waitFor(() => expect(edit).toHaveAttribute("aria-current", "step"));
    const card = within(
      canvas
        .getByRole("link", { name: "Vilnius Old Town" })
        .closest("li.attraction") as HTMLElement
    );
    await expect(
      await card.findByRole("button", { name: "+ Add note" })
    ).toBeVisible();
    await expect(
      card.getByRole("note", { name: "Catalogue tip" })
    ).toHaveTextContent("There are no hard rules for tipping");
  }
};

export const EmptySavedTripNotesDoNotFallBackToCatalogueTips: Story = {
  parameters: {
    savedAttractions: [
      { ...SAVED_ATTRACTIONS[0], note: null, tip: "Catalogue advice" }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(
      (
        await canvas.findByRole("link", { name: "Casino of Monte-Carlo" })
      ).closest("li.attraction") as HTMLElement
    );
    await expect(
      await card.findByRole("button", { name: "+ Add note" })
    ).toBeVisible();
    await expect(
      card.getByRole("note", { name: "Catalogue tip" })
    ).toHaveTextContent("Catalogue advice");
  }
};

export const IdenticalCatalogueTipsAndTripNotesRemainSeparate: Story = {
  parameters: {
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        note: "Catalogue advice",
        tip: "Catalogue advice"
      }
    ]
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("note", { name: "Catalogue tip" })
    ).toHaveTextContent("Catalogue advice");
    await expect(
      canvas.getByRole("note", { name: "Trip note" })
    ).toHaveTextContent("Catalogue advice");
    await expect(canvas.getAllByText("Catalogue advice")).toHaveLength(2);
  }
};

export const FormSaveShortcutAndPendingEditUseOnePrepareSave: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      },
      { timing: 200 }
    );
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    const modal = within(await openSearchForAttraction(canvasElement, user));
    await user.type(modal.getByRole("textbox"), "Lith");
    await user.click(await modal.findByRole("menuitem", { name: "Lithuania" }));
    const update = modal.getByRole("button", { name: "Update" });
    await waitFor(() => expect(update).toBeEnabled());
    update.focus();
    await user.keyboard("{Control>}s{/Control}");
    await canvas.findByRole("button", { name: "Save to trip (4)" });
    await expect(saves).not.toHaveBeenCalled();

    const unsavedUnload = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(unsavedUnload);
    await expect(unsavedUnload.defaultPrevented).toBe(true);

    await user.keyboard("{Control>}s{/Control}");
    await canvas.findByRole("button", { name: "Saving..." });
    const edit = canvas.getByRole("button", { name: "Edit" });
    await user.click(edit);
    await expect(
      canvas.getByRole("button", { name: "Prepare" })
    ).toHaveAttribute("aria-current", "step");
    await waitFor(() => expect(edit).toHaveAttribute("aria-current", "step"), {
      timeout: 3000
    });
    await expect(saves).toHaveBeenCalledTimes(4);
    await expect(
      new Set(saves.mock.calls.map(([body]) => body.attractionId)).size
    ).toBe(4);
    const savedUnload = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(savedUnload);
    await expect(savedUnload.defaultPrevented).toBe(false);
  }
};

export const SavesPrepareBeforeUsingAppNavigation: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return new MirageResponse(204);
      },
      { timing: 500 }
    );
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");
    await user.click(canvas.getByRole("button", { name: "Trip Trove" }));
    const dialog = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Save your Prepare changes?"
      })
    );
    await user.click(dialog.getByRole("button", { name: "Save to trip" }));
    await expect(
      await dialog.findByRole("button", { name: "Saving..." })
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "Leave without saving" })
    ).toBeDisabled();
    await expect(canvas.queryByText("Home page")).not.toBeInTheDocument();
    await expect(await canvas.findByText("Home page")).toBeVisible();
    await expect(saves).toHaveBeenCalledTimes(1);
  }
};

export const InspectionRecognisesAnAlreadyCommittedPrepare: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves = fn();
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves(JSON.parse(request.requestBody));
        return new MirageResponse(500, {}, { errorMessage: "Reply lost." });
      },
      { timing: 0 }
    );
    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");
    server.get(
      "http://localhost:8080/trips/1/attractions",
      () => [
        ...SAVED_ATTRACTIONS,
        {
          ...SAVED_ATTRACTIONS[0],
          attractionId: 3,
          attractionName: "Vilnius Old Town",
          cityName: "Vilnius",
          countryName: "Lithuania",
          regionName: "Vilnius",
          note: null
        }
      ],
      { timing: 0 }
    );
    await user.click(canvas.getByRole("button", { name: "Save to trip (1)" }));
    await canvas.findAllByText("Reply lost.");
    await user.click(
      canvas.getAllByRole("button", { name: "Reload saved planning" })[0]
    );
    const inspection = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Inspect saved trip"
      })
    );
    await waitFor(() =>
      expect(inspection.getByText("Vilnius Old Town")).toBeVisible()
    );
    await user.click(
      await inspection.findByRole("button", { name: "Keep draft" })
    );
    await canvas.findByText("All changes saved");
    await user.keyboard("{Control>}s{/Control}");
    await expect(saves).toHaveBeenCalledTimes(1);
    await expect(
      canvas.queryByRole("button", { name: /Save to trip/ })
    ).not.toBeInTheDocument();
  }
};

export const ReaddingACollectionRestoresSavedPlaceAndCardOrder: Story = {
  parameters: {
    configureTripServer: allMonacoAttractionsInCity,
    savedAttractions: [
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 2,
        attractionName: "Larvotto Beach"
      },
      { ...SAVED_ATTRACTIONS[0], note: "Keep my trip note." },
      {
        ...SAVED_ATTRACTIONS[0],
        attractionId: 3,
        attractionName: "Vilnius Old Town",
        cityName: "Vilnius",
        regionName: "Vilnius",
        countryName: "Lithuania"
      }
    ]
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await user.click(
      canvas.getByRole("button", { name: "Remove all attractions from Monaco" })
    );
    await user.click(
      await overlay(canvasElement).findByRole("button", { name: "Delete" })
    );
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    await expect(
      canvas
        .getAllByRole("heading", { name: /^(Monaco|Vilnius)$/ })
        .map((heading) => heading.textContent)
    ).toEqual(["Monaco", "Vilnius"]);
    const monaco = within(
      canvas
        .getByRole("heading", { name: /^Monaco$/ })
        .closest(".city-group") as HTMLElement
    );
    const top = within(
      monaco
        .getByRole("heading", { name: "Top Attractions" })
        .closest(".attraction-board-column") as HTMLElement
    );
    await expect(
      top.getAllByRole("link").map((link) => link.textContent)
    ).toEqual(["Larvotto Beach", "Casino of Monte-Carlo", "Casino Square"]);
    await expect(monaco.getByText("Keep my trip note.")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Save to trip (1)" })
    ).toBeVisible();
  }
};

export const ChangingStepsWaitsForAnExistingPlanningChange: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await findCheckSign(canvasElement, "Not yet checked");
    server.put(
      "http://localhost:8080/trips/1/attractions/0/note",
      () => new MirageResponse(204),
      { timing: 800 }
    );
    const card = within(
      (
        await canvas.findByRole("link", { name: "Casino of Monte-Carlo" })
      ).closest("li.attraction") as HTMLElement
    );
    await user.click(card.getByRole("button", { name: "+ Add note" }));
    await user.type(card.getByRole("textbox"), "Save before switching steps");
    await user.click(card.getByRole("button", { name: "Save" }));
    await card.findByText("Saving");
    await expect(
      canvas.queryByText("Showing previous itinerary.")
    ).not.toBeInTheDocument();
    const pendingUnload = new Event("beforeunload", { cancelable: true });
    canvasElement.ownerDocument.defaultView?.dispatchEvent(pendingUnload);
    await expect(pendingUnload.defaultPrevented).toBe(true);

    const edit = canvas.getByRole("button", { name: "Edit" });
    const plan = canvas.getByRole("button", { name: "Plan" });
    await user.click(plan);
    await expect(edit).toHaveAttribute("aria-current", "step");
    await waitFor(() => expect(plan).toHaveAttribute("aria-current", "step"));
    await expect(card.getByText("Save before switching steps")).toBeVisible();

    await user.click(edit);
    await user.click(card.getByTitle("Edit note"));
    await user.clear(card.getByRole("textbox"));
    await user.type(card.getByRole("textbox"), "Save before preparing");
    await user.click(card.getByRole("button", { name: "Save" }));
    await card.findByText("Saving");
    const prepare = canvas.getByRole("button", { name: "Prepare" });
    await user.click(prepare);
    await expect(edit).toHaveAttribute("aria-current", "step");
    await waitFor(() =>
      expect(prepare).toHaveAttribute("aria-current", "step")
    );
    await expect(card.getByText("Save before preparing")).toBeVisible();
  }
};

export const LeavingWaitsForRejectionAndKeepsTheBoardProposal: Story = {
  parameters: {
    savedAttractions: [{ ...SAVED_ATTRACTIONS[0], note: "Saved trip note" }],
    configureTripServer: (server: Server) => {
      server.put(
        "http://localhost:8080/trips/1/attractions/0/note",
        () => new MirageResponse(400, {}, { errorMessage: "Revise the note." }),
        { timing: 500 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    await user.click(await canvas.findByTitle("Edit note"));
    await user.clear(canvas.getByRole("textbox"));
    await user.type(canvas.getByRole("textbox"), "Keep this proposal");
    await user.click(canvas.getByRole("button", { name: "Save" }));
    await canvas.findByText("Saving");
    await user.click(canvas.getByRole("button", { name: "My Trips" }));
    await expect(canvas.getByText("Saved trip note")).toBeVisible();
    await expect(
      canvas.queryByText("My Trips list page")
    ).not.toBeInTheDocument();

    const dialog = await overlay(canvasElement).findByRole("dialog", {
      name: "Leave the current planning change?"
    });
    await user.click(within(dialog).getByRole("button", { name: "Stay" }));
    await expect(await canvas.findByText("Revise the note.")).toBeVisible();
    await expect(canvas.getByText("Saved trip note")).toBeVisible();
    await user.click(canvas.getByTitle("Edit note"));
    await expect(canvas.getByRole("textbox")).toHaveValue("Keep this proposal");

    await user.click(canvas.getByRole("button", { name: "My Trips" }));
    await user.click(
      await overlay(canvasElement).findByRole("button", {
        name: "Leave without saving"
      })
    );
    await expect(await canvas.findByText("My Trips list page")).toBeVisible();
  }
};

const LOCATION_ATTRACTION = {
  countryName: "Monaco",
  regionName: "Monaco",
  isCountrywide: false,
  attractionCategory: "HISTORIC_SITE",
  attractionType: "STABLE",
  mustVisit: true,
  isTraditional: false,
  infoFrom: "Guide",
  infoRecorded: "2026-09-01",
  changedOn: "2026-09-28T12:00:00.123456",
  visitStatus: "NOT_VISITED"
} satisfies GetSearchAttractionResponse;

const LOCATION_SEARCH_RESULTS: GetSearchAttractionResponse[] = [
  {
    ...LOCATION_ATTRACTION,
    attractionId: 101,
    attractionName: "Regional landmark"
  },
  {
    ...LOCATION_ATTRACTION,
    attractionId: 102,
    attractionName: "Alpha landmark",
    cityName: "Alpha"
  },
  {
    ...LOCATION_ATTRACTION,
    attractionId: 103,
    attractionName: "Beta landmark",
    cityName: "Beta"
  }
];

const PREPARE_ATTRACTIONS = Array.from({ length: 450 }, (_, index) => ({
  ...LOCATION_ATTRACTION,
  attractionId: index + 1001,
  attractionName: `Prepared landmark ${index + 1}`,
  cityName: "Monaco"
}));

const servePrepareAttractions = (
  attractions: GetSearchAttractionResponse[]
): void => {
  server.get(
    "http://localhost:8080/search/country/:id/attractions",
    (_schema, request) => {
      const anchor = attractions.findIndex(
        (attraction) =>
          String(attraction.attractionId) === request.queryParams.attractionId
      );
      return attractions.slice(anchor + 1, anchor + 201);
    },
    { timing: 0 }
  );
};

export const ResumesOnlyTheRemainingPrepareChanges: Story = {
  parameters: {
    savedAttractions: PREPARE_ATTRACTIONS.slice(0, 447).map((attraction) => ({
      ...attraction,
      attractionGroup: "PRIMARY",
      status: "PLANNED"
    }))
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves: AddAttractionUnderTripRequest[] = [];
    const responses = [
      new MirageResponse(204),
      new MirageResponse(204),
      new MirageResponse(400, {}, { errorMessage: "Review this attraction." }),
      new MirageResponse(204)
    ];
    servePrepareAttractions(PREPARE_ATTRACTIONS);
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves.push(JSON.parse(request.requestBody));
        return responses.shift() ?? new MirageResponse(500);
      },
      { timing: 0 }
    );

    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    await user.click(
      await canvas.findByRole("button", { name: "Save to trip (3)" })
    );
    await waitFor(() => expect(saves).toHaveLength(3), {
      timeout: 15000
    });
    await canvas.findAllByText(
      /2 of 3 changes saved\. Review this attraction\./,
      {},
      { timeout: 8000 }
    );
    const retry = await canvas.findByRole("button", {
      name: "Save to trip (1)"
    });
    await expect(retry).toBeEnabled();
    await expect(saves).toHaveLength(3);
    await expect(saves.slice(0, 2).map((body) => body.attractionId)).toEqual(
      PREPARE_ATTRACTIONS.slice(447, 449).map((item) => item.attractionId)
    );

    await user.click(retry);
    await canvas.findByText("1 change saved", {}, { timeout: 8000 });
    await expect(saves).toHaveLength(4);
    await expect(saves[3]).toEqual(saves[2]);
    await expect(saves.slice(3).map((body) => body.attractionId)).toEqual(
      PREPARE_ATTRACTIONS.slice(449).map((item) => item.attractionId)
    );
    await expect(
      canvas.queryByRole("button", { name: /Save to trip/ })
    ).not.toBeInTheDocument();
  }
};

export const InspectsAnUnconfirmedAdditionBeforeSavingTheRemaining50: Story = {
  parameters: {
    savedAttractions: PREPARE_ATTRACTIONS.slice(0, 398).map((attraction) => ({
      ...attraction,
      attractionGroup: "PRIMARY",
      status: "PLANNED"
    }))
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const saves: AddAttractionUnderTripRequest[] = [];
    const responses = [
      new MirageResponse(204),
      new MirageResponse(500, {}, { errorMessage: "Reply lost." }),
      ...Array.from({ length: 50 }, () => new MirageResponse(204))
    ];
    servePrepareAttractions(PREPARE_ATTRACTIONS);
    server.post(
      "http://localhost:8080/trips/1/attractions",
      (_schema, request) => {
        saves.push(JSON.parse(request.requestBody));
        return responses.shift() ?? new MirageResponse(500);
      },
      { timing: 0 }
    );

    await user.click(await canvas.findByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");
    server.get(
      "http://localhost:8080/trips/1/attractions",
      () =>
        PREPARE_ATTRACTIONS.slice(0, 400).map((attraction) => ({
          ...attraction,
          attractionGroup: "PRIMARY",
          status: "PLANNED"
        })),
      { timing: 0 }
    );
    await user.click(
      await canvas.findByRole("button", { name: "Save to trip (52)" })
    );
    await waitFor(() => expect(saves).toHaveLength(2), {
      timeout: 15000
    });
    await canvas.findAllByText(/Reply lost\./, {}, { timeout: 8000 });
    await expect(
      await canvas.findByRole(
        "button",
        { name: "Save to trip (51)" },
        { timeout: 8000 }
      )
    ).toBeDisabled();
    await expect(saves).toHaveLength(2);

    await user.click(
      canvas.getAllByRole("button", { name: "Reload saved planning" })[0]
    );
    const inspection = within(
      await overlay(canvasElement).findByRole("dialog", {
        name: "Inspect saved trip"
      })
    );
    await inspection.findByText("Prepared landmark 400", {}, { timeout: 8000 });
    await user.click(
      await inspection.findByRole("button", { name: "Keep draft" })
    );
    await waitFor(() =>
      expect(
        overlay(canvasElement).queryByRole("dialog", {
          name: "Inspect saved trip"
        })
      ).not.toBeInTheDocument()
    );
    await expect(saves).toHaveLength(2);
    const save = await canvas.findByRole(
      "button",
      { name: "Save to trip (50)" },
      { timeout: 8000 }
    );
    await expect(save).toBeEnabled();

    await user.click(save);
    await waitFor(() => expect(saves).toHaveLength(52), { timeout: 8000 });
    await canvas.findByText("50 changes saved", {}, { timeout: 8000 });
    await expect(saves.slice(2).map((body) => body.attractionId)).toEqual(
      PREPARE_ATTRACTIONS.slice(400).map((item) => item.attractionId)
    );
  }
};

const expectAllLocationPagesAdded = async (
  canvasElement: HTMLElement,
  scope: "Country" | "Region",
  regionCursor: Readonly<{ regionName?: string }>
): Promise<void> => {
  const pageRequests = fn();
  server.get(
    `http://localhost:8080/search/${scope.toLowerCase()}/:id/attractions`,
    (_schema, request) => {
      pageRequests(request.queryParams);
      const anchorIndex = LOCATION_SEARCH_RESULTS.findIndex(
        (attraction) =>
          String(attraction.attractionId) === request.queryParams.attractionId
      );
      return LOCATION_SEARCH_RESULTS.slice(anchorIndex + 1, anchorIndex + 2);
    },
    { timing: 0 }
  );
  const user = setupUser();
  const modal = within(await openSearchForAttraction(canvasElement, user));
  await user.click(modal.getByRole("button", { name: scope }));
  await user.type(modal.getByRole("textbox"), "Mon");
  await user.click(
    await modal.findByRole("menuitem", { name: "Monaco" }, { timeout: 5000 })
  );
  await user.click(modal.getByRole("button", { name: "Update" }));

  const canvas = within(canvasElement);
  await canvas.findByRole(
    "button",
    { name: "Remove Beta landmark from trip" },
    { timeout: 8000 }
  );
  expect(
    canvas.getByRole("button", { name: "Remove Regional landmark from trip" })
  ).toBeInTheDocument();
  expect(
    canvas.getByRole("button", { name: "Remove Alpha landmark from trip" })
  ).toBeInTheDocument();
  expect(pageRequests).toHaveBeenCalledTimes(4);
  expect(pageRequests).toHaveBeenNthCalledWith(1, {});
  expect(pageRequests).toHaveBeenNthCalledWith(2, {
    attractionId: "101",
    updatedOn: LOCATION_ATTRACTION.changedOn,
    ...regionCursor
  });
  expect(pageRequests).toHaveBeenNthCalledWith(3, {
    attractionId: "102",
    updatedOn: LOCATION_ATTRACTION.changedOn,
    ...regionCursor,
    cityName: "Alpha"
  });
  expect(pageRequests).toHaveBeenNthCalledWith(4, {
    attractionId: "103",
    updatedOn: LOCATION_ATTRACTION.changedOn,
    ...regionCursor,
    cityName: "Beta"
  });
};

export const AddsAllCountryPagesWithLocationCursors: Story = {
  tags: ["location-grouping"],
  play: async ({ canvasElement }) => {
    await expectAllLocationPagesAdded(canvasElement, "Country", {
      regionName: "Monaco"
    });
  }
};

export const AddsAllRegionPagesWithLocationCursors: Story = {
  tags: ["location-grouping"],
  play: async ({ canvasElement }) => {
    await expectAllLocationPagesAdded(canvasElement, "Region", {});
  }
};

export const AddsOnlySelectedAttractionWhenAttractionSearchSubmitted: Story = {
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const modalElement = await openSearchForAttraction(canvasElement, user);
    const modal = within(modalElement);

    await user.click(modal.getByRole("button", { name: "Attraction" }));
    await user.type(modal.getByRole("textbox"), "Casino of Monte");
    await user.click(
      await modal.findByRole(
        "menuitem",
        { name: "Casino of Monte-Carlo" },
        { timeout: 5000 }
      )
    );
    await user.click(modal.getByRole("button", { name: "Update" }));

    const canvas = within(canvasElement);
    await canvas.findByRole(
      "link",
      { name: "Casino of Monte-Carlo" },
      { timeout: 8000 }
    );
    await expect(
      canvas.queryByRole("link", { name: "Casino Square" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("link", { name: "Larvotto Beach" })
    ).not.toBeInTheDocument();
  }
};

export const MarkedWouldVisitAgainAttractionsAreSuggestedInSecondaryColumn: Story =
  {
    play: async ({ canvasElement }) => {
      const user = setupUser();
      await searchAndAddCountry(canvasElement, user, "Mon", "Monaco");

      const canvas = within(canvasElement);
      await canvas.findByRole(
        "link",
        { name: "Casino of Monte-Carlo" },
        { timeout: 8000 }
      );

      const city = canvas.getByRole("group", { name: "Monaco (City)" });
      const region = canvas.getByRole("group", { name: "Monaco (Region)" });
      await expect(
        within(columnFor(city, "Secondary Spots")).getByRole("link", {
          name: "Casino of Monte-Carlo"
        })
      ).toBeInTheDocument();
      await expect(
        within(columnFor(city, "Excluded Attractions")).queryByRole("link", {
          name: "Casino of Monte-Carlo"
        })
      ).not.toBeInTheDocument();
      // A visited attraction that was NOT flagged still lands in Excluded, proving
      // the wouldVisitAgain flag is what decides the column.
      await expect(
        within(columnFor(region, "Excluded Attractions")).getByRole("link", {
          name: "Larvotto Beach"
        })
      ).toBeInTheDocument();
    }
  };

export const KeepsExistingAttractionsWhenAddingMore: Story = {
  parameters: { savedAttractions: SAVED_ATTRACTIONS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole(
      "button",
      { name: "Remove Casino of Monte-Carlo from trip" },
      { timeout: 5000 }
    );

    const user = setupUser();
    await user.click(canvas.getByRole("button", { name: "Prepare" }));
    await searchAndAddCountry(canvasElement, user, "Lith", "Lithuania");

    await canvas.findByRole(
      "button",
      { name: "Remove Vilnius Old Town from trip" },
      { timeout: 8000 }
    );
    await expect(
      canvas.getByRole("button", {
        name: "Remove Casino of Monte-Carlo from trip"
      })
    ).toBeInTheDocument();
  }
};

// The header handles shortcuts on window, so no element needs focus first.
const switchModeWithShortcut = async (
  canvasElement: HTMLElement,
  user: User,
  digit: string,
  activeButton: RegExp
): Promise<void> => {
  await user.keyboard(`{Alt>}${digit}{/Alt}`);
  await waitFor(() =>
    expect(
      within(canvasElement).getByRole("button", { name: activeButton })
    ).toHaveAttribute("aria-current", "step")
  );
};

export const SwitchesBoardModesWithAltNumberShortcuts: Story = {
  parameters: {
    trip: {
      tripId: 1,
      tripName: "Italy",
      fromDate: "2025-06-10",
      toDate: "2025-06-24",
      archived: false
    }
  },
  play: async ({ canvasElement }) => {
    const user = setupUser();
    await within(canvasElement).findByRole("region", {
      name: "Trip overview"
    });

    await user.click(
      within(canvasElement).getByRole("button", { name: "Prepare" })
    );
    await waitForPrepareMode(canvasElement);
    await switchModeWithShortcut(canvasElement, user, "2", /Edit/);
    await switchModeWithShortcut(canvasElement, user, "3", /Itinerary/);
    await switchModeWithShortcut(canvasElement, user, "4", /Plan/);
    await switchModeWithShortcut(canvasElement, user, "5", /Review/);
    await switchModeWithShortcut(canvasElement, user, "1", /Prepare/);

    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: /Edit/ })
    ).not.toHaveAttribute("aria-current");
    await expect(
      canvas.getByRole("button", { name: /Plan/ })
    ).not.toHaveAttribute("aria-current");
    await expect(
      canvas.getByRole("button", { name: /Review/ })
    ).not.toHaveAttribute("aria-current");
  }
};
