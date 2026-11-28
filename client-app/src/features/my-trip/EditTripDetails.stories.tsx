import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { Meta, StoryObj } from "@storybook/react";
import { Response as MirageResponse } from "miragejs";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within
} from "storybook/test";
import makeServer from "../../ServerSetup";
import EditTripDetails from "./EditTripDetails";
import { Trip } from "./domain/Trip.types";
import { ComponentProps, useState } from "react";
import type { TripRangeImpactResponse } from "../../clients/manager";

import { SOLID_STORY_BACKGROUND_STYLES as styleOverrides } from "../../shared/storybook/StoryStyles";

const sampleTrip: Trip = {
  id: 1,
  name: "Italy",
  startDate: "2026-06-10",
  endDate: "2026-06-24",
  status: "active"
};

let server: ReturnType<typeof makeServer>;
const dateRequests: unknown[] = [];
const nameRequests: unknown[] = [];

const meta: Meta<typeof EditTripDetails> = {
  component: EditTripDetails,
  decorators: [
    (Story, context) => {
      server?.shutdown();
      server = makeServer();
      dateRequests.length = 0;
      nameRequests.length = 0;
      const configure:
        ((server: ReturnType<typeof makeServer>) => void) | undefined =
        context.parameters.configurePlanningServer;
      configure?.(server);
      return (
        <>
          <FluentProvider theme={webLightTheme}>
            <Story />
          </FluentProvider>
          <style>{styleOverrides}</style>
        </>
      );
    }
  ]
};

export default meta;

type Story = StoryObj<typeof EditTripDetails>;

const findOpenDialog = async (
  body: ReturnType<typeof within>
): Promise<ReturnType<typeof within>> => {
  const dialog = await body.findByRole("dialog");
  // The dialog fades in from opacity 0; slow runners may not have painted its first frame yet.
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
};

const InteractiveEditTripDetails = (
  props: ComponentProps<typeof EditTripDetails>
) => {
  const [isOpen, setIsOpen] = useState(props.isOpen ?? true);
  return (
    <EditTripDetails
      {...props}
      isOpen={isOpen}
      onDismiss={() => {
        setIsOpen(false);
        props.onDismiss?.();
      }}
    />
  );
};

export const Default: Story = {
  render: (args) => <InteractiveEditTripDetails {...args} />,
  args: {
    trip: sampleTrip,
    isOpen: true,
    onDismiss: () => {},
    onUpdateClick: () => {}
  }
};

export const NoDates: Story = {
  args: {
    trip: { id: 5, name: "New Adventure", status: "active" },
    isOpen: true,
    onDismiss: () => {},
    onUpdateClick: () => {}
  }
};

export const LongName: Story = {
  args: {
    trip: {
      id: 4,
      name: "South East Asia — Thailand, Vietnam & Cambodia",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      status: "active"
    },
    isOpen: true,
    onDismiss: () => {},
    onUpdateClick: () => {}
  }
};

export const ReviewsTripDatesBeforeSaving: Story = {
  render: (args) => <InteractiveEditTripDetails {...args} />,
  args: {
    trip: sampleTrip,
    isOpen: true,
    onDismiss: fn(),
    onUpdateClick: fn()
  },
  parameters: {
    configurePlanningServer: (server: ReturnType<typeof makeServer>) => {
      server.put(
        "http://localhost:8080/trips/1/range",
        (_schema, request) => {
          dateRequests.push(JSON.parse(request.requestBody));
          return new MirageResponse(204);
        },
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
    const modal = await findOpenDialog(body);
    const start = modal.getByLabelText("Start date");
    const end = modal.getByLabelText("End date");
    fireEvent.change(start, { target: { value: "" } });
    await expect(modal.getByRole("button", { name: "Update" })).toBeDisabled();
    fireEvent.change(start, {
      target: { value: "2026-06-08" }
    });
    fireEvent.change(end, { target: { value: "" } });
    await expect(modal.getByRole("button", { name: "Update" })).toBeDisabled();
    fireEvent.change(end, {
      target: { value: "2026-06-26" }
    });
    await user.click(modal.getByRole("button", { name: "Review dates" }));

    await expect(await modal.findByText("Map the days")).toBeVisible();
    await expect(modal.getByText(/Wednesday, Jun 10, 2026/)).toBeVisible();
    await expect(modal.getByText(/Wednesday, Jun 24, 2026/)).toBeVisible();
    await expect(
      modal.getByText(/Monday, Jun 8, 2026 to Tuesday, Jun 9, 2026/)
    ).toBeVisible();
    await expect(
      modal.getByText(/Thursday, Jun 25, 2026 to Friday, Jun 26, 2026/)
    ).toBeVisible();
    await expect(modal.getByText(/Bookings won't change/)).toBeVisible();
    await expect(modal.getByText(/Check the itinerary again/)).toBeVisible();
    await expect(dateRequests).toEqual([]);
    await expect(args.onUpdateClick).not.toHaveBeenCalled();

    await user.click(modal.getByRole("button", { name: "Confirm dates" }));

    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument()
    );
    await expect(args.onUpdateClick).toHaveBeenCalledTimes(1);
    await expect(dateRequests).toEqual([
      { fromDate: "2026-06-08", toDate: "2026-06-26" }
    ]);
  }
};

export const CancelsWithoutSavingThePreview: Story = {
  ...ReviewsTripDatesBeforeSaving,
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
    const modal = await findOpenDialog(body);
    fireEvent.change(modal.getByLabelText("End date"), {
      target: { value: "2026-06-25" }
    });
    await user.click(modal.getByRole("button", { name: "Review dates" }));
    await expect(await modal.findByText("Map the days")).toBeVisible();
    await user.click(modal.getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument()
    );
    await expect(args.onUpdateClick).not.toHaveBeenCalled();
    await expect(dateRequests).toEqual([]);
  }
};

export const NamesTheOvernightBlockerAndDoesNotOfferToSave: Story = {
  ...ReviewsTripDatesBeforeSaving,
  parameters: {
    configurePlanningServer: (server: ReturnType<typeof makeServer>) => {
      server.get(
        "http://localhost:8080/trips/1/range/impact",
        (): TripRangeImpactResponse => ({
          currentFromDate: "2026-06-10",
          currentToDate: "2026-06-24",
          shiftBlocked: false,
          blockers: [
            {
              date: "2026-06-24",
              kind: "OVERNIGHT_ENTRY",
              content: "Stargazing"
            }
          ]
        }),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
    const modal = await findOpenDialog(body);
    fireEvent.change(modal.getByLabelText("End date"), {
      target: { value: "2026-06-23" }
    });
    await user.click(modal.getByRole("button", { name: "Review dates" }));

    await expect(
      await modal.findByText(
        /Wednesday, Jun 24, 2026: Overnight entry: Stargazing/
      )
    ).toBeVisible();
    await expect(
      modal.getByRole("button", { name: "Confirm dates" })
    ).toBeDisabled();
    await expect(args.onUpdateClick).not.toHaveBeenCalled();
  }
};

export const ExplainsWhyAShiftWithRetainedContentCannotBeSaved: Story = {
  ...ReviewsTripDatesBeforeSaving,
  parameters: {
    configurePlanningServer: (server: ReturnType<typeof makeServer>) => {
      server.get(
        "http://localhost:8080/trips/1/range/impact",
        (): TripRangeImpactResponse => ({
          currentFromDate: "2026-06-10",
          currentToDate: "2026-06-24",
          shiftBlocked: true,
          blockers: [{ date: "2026-06-12", kind: "ENTRY", content: "Concert" }]
        }),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
    const modal = await findOpenDialog(body);
    fireEvent.change(modal.getByLabelText("Start date"), {
      target: { value: "2026-06-11" }
    });
    fireEvent.change(modal.getByLabelText("End date"), {
      target: { value: "2026-06-25" }
    });
    await user.click(modal.getByRole("button", { name: "Review dates" }));

    await expect(
      await modal.findByText(
        "Shifting dates is only available for an empty itinerary."
      )
    ).toBeVisible();
    await expect(
      modal.getByText(/Friday, Jun 12, 2026: Entry: Concert/)
    ).toBeVisible();
    await expect(
      modal.getByRole("button", { name: "Confirm dates" })
    ).toBeDisabled();
  }
};

export const InspectsSavedDatesAfterAnUnconfirmedSave: Story = {
  ...ReviewsTripDatesBeforeSaving,
  parameters: {
    configurePlanningServer: (server: ReturnType<typeof makeServer>) => {
      server.put(
        "http://localhost:8080/trips/1/range",
        (_schema, request) => {
          dateRequests.push(JSON.parse(request.requestBody));
          return new MirageResponse(504);
        },
        { timing: 0 }
      );
      server.get(
        "http://localhost:8080/trips/1",
        () => ({
          tripId: 1,
          tripName: "Italy",
          fromDate: "2026-06-10",
          toDate: "2026-06-25"
        }),
        { timing: 0 }
      );
    }
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
    const modal = await findOpenDialog(body);
    fireEvent.change(modal.getByLabelText("End date"), {
      target: { value: "2026-06-25" }
    });
    await user.click(modal.getByRole("button", { name: "Review dates" }));
    await user.click(
      await modal.findByRole("button", { name: "Confirm dates" })
    );

    await expect(
      await modal.findByText(/The date save couldn't be confirmed/)
    ).toBeVisible();
    await expect(modal.getByLabelText("End date")).toBeDisabled();
    await expect(
      modal.queryByRole("button", { name: "Confirm dates" })
    ).not.toBeInTheDocument();
    await user.click(modal.getByRole("button", { name: "Reload saved dates" }));

    await expect(
      await modal.findByText(/The proposed dates are saved/)
    ).toBeVisible();
    await expect(modal.getByText(/Thursday, Jun 25, 2026/)).toBeVisible();
    await expect(dateRequests).toEqual([
      { fromDate: "2026-06-10", toDate: "2026-06-25" }
    ]);
    await expect(args.onUpdateClick).not.toHaveBeenCalled();
    await user.click(modal.getByRole("button", { name: "Done" }));
    await expect(args.onUpdateClick).toHaveBeenCalledTimes(1);
    await expect(dateRequests).toHaveLength(1);
  }
};

export const KeepsDetailsAfterFailedDateSaveWithoutResendingTheSavedName: Story =
  {
    render: (args) => <InteractiveEditTripDetails {...args} />,
    args: {
      trip: sampleTrip,
      isOpen: true,
      onDismiss: fn(),
      onUpdateClick: fn()
    },
    parameters: {
      configurePlanningServer: (server: ReturnType<typeof makeServer>) => {
        server.put(
          "http://localhost:8080/trips/1/name",
          (_schema, request) => {
            nameRequests.push(JSON.parse(request.requestBody));
            return new MirageResponse(204);
          },
          { timing: 0 }
        );
        const outcomes = [
          new MirageResponse(400, {}, { errorCode: "BAD_REQUEST" }),
          new MirageResponse(204)
        ];
        server.put(
          "http://localhost:8080/trips/1/range",
          (_schema, request) => {
            dateRequests.push(JSON.parse(request.requestBody));
            return outcomes.shift() ?? new MirageResponse(500);
          },
          { timing: 0 }
        );
      }
    },
    play: async ({ canvasElement, args }) => {
      const body = within(canvasElement.ownerDocument.body);
      const user = userEvent.setup({ pointerEventsCheck: 0, delay: null });
      const modal = await findOpenDialog(body);
      await user.clear(modal.getByLabelText("Trip name"));
      await user.type(modal.getByLabelText("Trip name"), "Italy summer");
      fireEvent.change(modal.getByLabelText("Start date"), {
        target: { value: "2099-07-10" }
      });
      fireEvent.change(modal.getByLabelText("End date"), {
        target: { value: "2099-07-20" }
      });
      await user.click(modal.getByRole("button", { name: "Review dates" }));
      await user.click(
        await modal.findByRole("button", { name: "Confirm dates" })
      );

      await modal.findByText(
        "The save couldn't be completed. Your details are still here; review them and try again."
      );
      await expect(modal.getByLabelText("Trip name")).toHaveValue(
        "Italy summer"
      );
      await expect(modal.getByLabelText("Start date")).toHaveValue(
        "2099-07-10"
      );
      await expect(modal.getByLabelText("End date")).toHaveValue("2099-07-20");
      await expect(args.onUpdateClick).not.toHaveBeenCalled();

      fireEvent.change(modal.getByLabelText("End date"), {
        target: { value: "2099-07-21" }
      });
      await user.click(modal.getByRole("button", { name: "Review dates" }));
      await user.click(
        await modal.findByRole("button", { name: "Confirm dates" })
      );
      await waitFor(() =>
        expect(body.queryByRole("dialog")).not.toBeInTheDocument()
      );
      await expect(nameRequests).toEqual([{ tripName: "Italy summer" }]);
      await expect(dateRequests).toEqual([
        { fromDate: "2099-07-10", toDate: "2099-07-20" },
        { fromDate: "2099-07-10", toDate: "2099-07-21" }
      ]);
      await expect(args.onUpdateClick).toHaveBeenCalledTimes(1);
    }
  };
