import { Decorator, Meta, StoryObj } from "@storybook/react";
import {
  expect,
  screen,
  spyOn,
  userEvent,
  waitFor,
  within
} from "storybook/test";
import { MemoryRouter } from "react-router";
import makeServer from "../../../../ServerSetup";
import AddAttraction from "./AddAttraction";
import { useClasses } from "./AddAttraction.styles";

import { SOLID_STORY_BACKGROUND_STYLES as styleOverrides } from "../../../../shared/storybook/StoryStyles";

const meta: Meta<typeof AddAttraction> = {
  component: AddAttraction,
  decorators: [
    (Story) => (
      <>
        <MemoryRouter initialEntries={["/"]}>
          <Story />
        </MemoryRouter>
        <style>{styleOverrides}</style>
      </>
    )
  ]
};

export default meta;

type Story = StoryObj<typeof AddAttraction>;

type User = ReturnType<typeof userEvent.setup>;

let server: ReturnType<typeof makeServer> | undefined;

// Fluent callouts/options animate in and briefly set pointer-events: none, so
// disable user-event's interactability guard. Typing instantly (delay: null)
// avoids re-rendering (e.g. the date calendar) on every keystroke.
const setupUser = (): User =>
  userEvent.setup({ pointerEventsCheck: 0, delay: null });

// A fresh Mirage server per story, so the save-error variants can request a
// specific HTTP status without leaking into the others. react/display-name is
// disabled because this renders a Storybook decorator, not a UI component.
/* eslint-disable react/display-name */
const withServer =
  (options?: { saveAttractionStatus?: number }): Decorator =>
  (Story) => {
    server?.shutdown();
    server = makeServer(options);
    return <Story />;
  };
/* eslint-enable react/display-name */

const FixedWidthDecorator: Decorator = (Story) => {
  const classes = useClasses();
  return (
    <div className={classes.storyContainer}>
      <Story />
    </div>
  );
};

const getSaveButton = (): HTMLElement =>
  screen.getByRole("button", { name: "Save" });

const expectSaveDisabled = (): Promise<void> =>
  waitFor(() => expect(getSaveButton()).toBeDisabled());

const expectSaveEnabled = (): Promise<void> =>
  waitFor(() => expect(getSaveButton()).toBeEnabled());

const selectCountry = async (
  user: User,
  name = "Monaco",
  query = "Mon"
): Promise<void> => {
  await user.type(screen.getByLabelText(/^Select a country/), query);
  await user.click(
    await screen.findByRole("menuitem", { name }, { timeout: 5000 })
  );
};

const selectCity = async (
  user: User,
  name = "Monaco, Monaco, Monaco",
  query = "Mon"
): Promise<void> => {
  await user.type(screen.getByLabelText(/^Select a city/), query);
  await user.click(
    await screen.findByRole("menuitem", { name }, { timeout: 5000 })
  );
};

const enableRegionLevel = (user: User): Promise<void> =>
  user.click(screen.getByLabelText("Attraction is region level"));

const selectRegion = async (
  user: User,
  name = "Monaco",
  query = "Mon"
): Promise<void> => {
  await user.type(screen.getByLabelText(/^Select a region/), query);
  await user.click(
    await screen.findByRole("menuitem", { name }, { timeout: 5000 })
  );
};

const typeAttractionName = (
  user: User,
  value = "Casino Square"
): Promise<void> => user.type(screen.getByLabelText(/^Attraction name/), value);

const selectCategory = async (
  user: User,
  name = "ART_MUSEUM"
): Promise<void> => {
  await user.click(
    screen.getByRole("combobox", { name: "Attraction category" })
  );
  await user.click(await screen.findByRole("option", { name }));
};

const selectSource = async (
  user: User,
  name = "Lonely Planet",
  query = "Lonely"
): Promise<void> => {
  await user.type(
    screen.getByLabelText(/^Where information comes from/),
    query
  );
  await user.click(
    await screen.findByRole("menuitem", { name }, { timeout: 5000 })
  );
};

const pickRecordedDateToday = async (user: User): Promise<void> => {
  // Typing does not commit the Fluent date picker via user-event, so open the
  // calendar and click today's button (always enabled and within maxDate). The
  // day <button> carries the accessible name; its <td> intercepts pointer
  // events, which the pointerEventsCheck override lets us bypass.
  await user.click(
    screen.getByRole("combobox", { name: /Date of information recording/ })
  );
  const now = new Date();
  const today = `${now.getDate()}, ${now.toLocaleString("en-US", {
    month: "long"
  })}, ${now.getFullYear()}`;
  await user.click(await screen.findByRole("button", { name: today }));
};

// Pastes a value (instead of typing) so multi-thousand-character inputs do not
// fire a state update per character, then blurs to trigger Fluent's
// validateOnFocusOut validation.
const enterAndBlur = async (
  user: User,
  field: HTMLElement,
  value: string
): Promise<void> => {
  await user.click(field);
  await user.paste(value);
  await user.tab();
};

// Fills every required field with a valid attraction, without submitting. Type
// defaults to STABLE, so it is left as-is.
const completeRequiredFields = async (user: User): Promise<void> => {
  await selectCountry(user);
  await selectCity(user);
  await typeAttractionName(user);
  await selectCategory(user);
  await selectSource(user);
  await pickRecordedDateToday(user);
};

export const Primary: Story = {
  decorators: [withServer()]
};

export const ShowsInlineNameConflictErrorWhenAttractionAlreadyExists: Story = {
  decorators: [withServer({ saveAttractionStatus: 409 })],
  play: async () => {
    const user = setupUser();
    await completeRequiredFields(user);
    await user.click(getSaveButton());

    await expect(
      await screen.findByText(/already exists/i, {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};

export const ShowsGenericErrorBarWhenSaveFailsOnServer: Story = {
  decorators: [withServer({ saveAttractionStatus: 500 })],
  play: async () => {
    const user = setupUser();
    await completeRequiredFields(user);
    await user.click(getSaveButton());

    await expect(
      await screen.findByText(/wasn't saved/i, {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};

export const SavesWithCtrlS: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();
    await user.click(screen.getByLabelText("add one attraction"));
    await completeRequiredFields(user);

    await expectSaveEnabled();

    await user.keyboard("{Control>}s{/Control}");

    await waitFor(() =>
      expect(screen.getByLabelText(/^Attraction name/)).toHaveValue("")
    );
  }
};

export const RejectsAFutureRecordingDateUntilCorrected: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();
    await completeRequiredFields(user);
    await expectSaveEnabled();

    const date = screen.getByRole("combobox", {
      name: /Date of information recording/
    });
    await user.clear(date);
    await user.paste("Dec 31 2099");
    expect(date).toHaveValue("Dec 31 2099");
    await user.tab();
    await screen.findByText("Date must be today or earlier");
    await expectSaveDisabled();

    await user.clear(date);
    await pickRecordedDateToday(user);
    await expectSaveEnabled();
    expect(
      screen.queryByText("Date must be today or earlier")
    ).not.toBeInTheDocument();
  }
};

export const SaveDisabledOnEmptyForm: Story = {
  decorators: [withServer()],
  play: async () => {
    await expectSaveDisabled();
  }
};

export const FocusesCategoryAfterGoogleMapsImport: Story = {
  decorators: [withServer()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const user = setupUser();
    await user.click(canvas.getByLabelText("Import from Google Maps"));
    await user.paste(
      "https://www.google.com/maps/place/Eiffel+Tower/@48.85837,2.29229,17z"
    );

    const response = new Response(
      JSON.stringify({ display_name: "Champ de Mars, Paris" }),
      { headers: { "Content-Type": "application/json" } }
    );
    const lookup = spyOn(globalThis, "fetch").mockResolvedValueOnce(response);
    try {
      await user.click(canvas.getByRole("button", { name: "Import" }));

      await waitFor(() =>
        expect(canvas.getByLabelText("Attraction address")).toHaveValue(
          "Champ de Mars, Paris"
        )
      );
      await expect(
        canvas.getByRole("combobox", { name: "Attraction category" })
      ).toHaveFocus();
    } finally {
      lookup.mockRestore();
    }
  }
};

export const ShowsAsterisksForAllRequiredFields: Story = {
  decorators: [withServer()],
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);

    await expect(canvas.getAllByText("*")).toHaveLength(7);
    await expect(canvas.getByLabelText(/^Select a city/)).toBeRequired();

    await user.click(canvas.getByLabelText("Attraction is region level"));

    await waitFor(() => expect(canvas.getAllByText("*")).toHaveLength(7));
    await expect(canvas.getByLabelText(/^Select a region/)).toBeRequired();
  }
};

export const SuggestionsMatchSearchWidth: Story = {
  decorators: [withServer()],
  play: async ({ canvasElement }) => {
    const user = setupUser();
    const canvas = within(canvasElement);
    const countryInput = canvas.getByLabelText(/^Select a country/);

    await user.type(countryInput, "Mon");
    const suggestion = await canvas.findByRole("menuitem", { name: "Monaco" });
    const searchControl = countryInput.parentElement;
    const suggestions = suggestion.parentElement;

    expect(searchControl).toBeInTheDocument();
    expect(suggestions).toBeInTheDocument();
    expect(suggestions!.getBoundingClientRect().width).toBeCloseTo(
      searchControl!.getBoundingClientRect().width,
      1
    );
    expect(suggestion.getBoundingClientRect().width).toBeCloseTo(
      searchControl!.getBoundingClientRect().width,
      1
    );
  }
};

export const KeepsDetailControlsInsideForm: Story = {
  decorators: [withServer(), FixedWidthDecorator],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const formRight = canvas
      .getByTestId("add-attraction-form")
      .getBoundingClientRect().right;
    const controls = [
      canvas.getByLabelText(/^Attraction name/),
      canvas.getByText("Part of attraction"),
      canvas.getByLabelText("Attraction address"),
      canvas.getByLabelText("Geo location")
    ];

    controls.forEach((control) => {
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(
        formRight
      );
    });
  }
};

export const SaveDisabledWithOnlyCountry: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);

    await expectSaveDisabled();
  }
};

export const SaveDisabledWithCountryAndCity: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    await selectCity(user);

    await expectSaveDisabled();
  }
};

export const SaveDisabledWithCountryAndRegion: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    await enableRegionLevel(user);
    await selectRegion(user);

    await expectSaveDisabled();
  }
};

export const SaveDisabledUntilInformationRecordedIsSet: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    await selectCity(user);
    await typeAttractionName(user);
    await selectCategory(user);
    await selectSource(user);

    await expectSaveDisabled();
  }
};

export const SaveEnabledWithAllRequiredFields: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await completeRequiredFields(user);

    await expectSaveEnabled();
  }
};

export const ShowsErrorWhenCountryDeselected: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    // Typing over the chosen country clears the selection.
    await user.clear(screen.getByLabelText(/^Select a country/));
    await user.type(screen.getByLabelText(/^Select a country/), "Wrong");

    await expect(
      await screen.findByText("Country must be selected", {}, { timeout: 5000 })
    ).toBeInTheDocument();
    await expectSaveDisabled();
  }
};

export const ShowsErrorWhenCityDeselected: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    await selectCity(user);
    await user.clear(screen.getByLabelText(/^Select a city/));
    await user.type(screen.getByLabelText(/^Select a city/), "Wrong");

    await expect(
      await screen.findByText("City must be selected", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenRegionDeselected: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectCountry(user);
    await enableRegionLevel(user);
    await selectRegion(user);
    await user.clear(screen.getByLabelText(/^Select a region/));
    await user.type(screen.getByLabelText(/^Select a region/), "Wrong");

    await expect(
      await screen.findByText("Region must be selected", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenNameCleared: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await typeAttractionName(user);
    await user.clear(screen.getByLabelText(/^Attraction name/));
    await user.tab();

    await expect(
      await screen.findByText(
        "Attraction name may not be null or empty",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenNameTooLong: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(
      user,
      screen.getByLabelText(/^Attraction name/),
      "a".repeat(2049)
    );

    await expect(
      await screen.findByText(
        "Attraction name may not be longer then 2048 characters",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenAddressTooLong: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(
      user,
      screen.getByLabelText("Attraction address"),
      "a".repeat(513)
    );

    await expect(
      await screen.findByText(
        "Attraction address may not be longer then 512 characters",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenTipTooLong: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(user, screen.getByLabelText("Tip"), "a".repeat(2049));

    await expect(
      await screen.findByText(
        "Tip may not be longer then 2048 characters",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenSourceCleared: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await selectSource(user);
    await user.clear(screen.getByLabelText(/^Where information comes from/));
    await user.tab();

    await expect(
      await screen.findByText(
        "Info from may not be null or empty",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenSourceTooLong: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(
      user,
      screen.getByLabelText(/^Where information comes from/),
      "a".repeat(513)
    );

    await expect(
      await screen.findByText(
        "Info from may not be longer then 512 characters",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenGeoLocationLatitudeInvalid: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(
      user,
      screen.getByLabelText("Geo location"),
      "90.000001,-7.4247538"
    );

    await expect(
      await screen.findByText("Invalid latitude", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};

export const ShowsErrorWhenGeoLocationLongitudeInvalid: Story = {
  decorators: [withServer()],
  play: async () => {
    const user = setupUser();

    await enterAndBlur(
      user,
      screen.getByLabelText("Geo location"),
      "43.7397097,-180.00001"
    );

    await expect(
      await screen.findByText("Invalid longitude", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }
};
