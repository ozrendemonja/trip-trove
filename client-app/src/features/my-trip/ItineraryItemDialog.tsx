import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Popover,
  PopoverSurface,
  Radio,
  RadioGroup,
  Select,
  Text,
  Textarea,
  makeStyles,
  tokens
} from "@fluentui/react-components";
import { Add16Regular } from "@fluentui/react-icons";
import {
  useId,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from "react";
import type {
  GetItineraryResponse,
  ItineraryItemFields,
  TransportItemFields,
  TypedItineraryEntryResponse
} from "../../clients/manager";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import type { EntryEditError } from "./infra/ItinerarySchedulingApi";
import { useClasses } from "./Itinerary.styles";
import { ItineraryTimeZoneInput } from "./ItineraryEntryDraft";
import {
  isTransportMode,
  permitsDestinationZone,
  TransfersToRemoveList,
  transportModes
} from "./ItineraryTransfer";
import {
  elapsedMinutes,
  isLocalClock,
  localClock,
  readPlannedMinutes,
  timelineClockLabels
} from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import { entriesOnPath } from "./itineraryEntries";
import {
  editKind,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Day = GetItineraryResponse["days"][number];
type Kind = Exclude<
  TypedItineraryEntryResponse["kind"],
  "CHECK_IN" | "CHECK_OUT"
>;
export type ItineraryItemMenuChoice = (
  kind: Kind | "STAY",
  trigger: HTMLButtonElement | null
) => void;

export type ItemChoice = { trigger: HTMLButtonElement | null } & (
  | {
      action: "add-item";
      kind: Kind;
      date: string;
      dayLabel: string;
      afterEntryId?: number;
      beforeEntryId?: number;
    }
  | { action: "edit-item"; item: TypedItineraryEntryResponse & { kind: Kind } }
);

const mealChoices = [
  { name: "Breakfast", minutes: "30" },
  { name: "Lunch", minutes: "60" },
  { name: "Dinner", minutes: "90" }
] as const;

const itemLabels = {
  MEAL: "meal",
  OTHER: "other item",
  TRANSPORT: "transport"
} satisfies Record<Kind, string>;

export const useItineraryDialogStyles = makeStyles({
  surface: {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    width: "min(360px, calc(100vw - 24px))",
    maxHeight: "calc(100dvh - 24px)",
    gap: tokens.spacingVerticalS
  },
  heading: { margin: 0 },
  form: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    overflowWrap: "anywhere",
    padding: tokens.spacingHorizontalXXS
  },
  pair: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(132px, 100%), 1fr))",
    alignItems: "start",
    gap: tokens.spacingHorizontalS,
    // Fluent inputs keep their native width unless allowed to shrink to the column.
    "& > *, & .fui-Input, & input": { minWidth: 0 }
  },
  timing: {
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums"
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS
  }
});

function SavedTiming({
  item
}: {
  item: TypedItineraryEntryResponse;
}): ReactElement {
  const classes = useItineraryDialogStyles();
  const { start, end } = timelineClockLabels(
    item.timing,
    item.transport?.destinationZone
  );
  return (
    <Caption1 className={classes.timing}>
      Saved:{" "}
      <time dateTime={item.timing.start} title={start.title}>
        {formatItineraryDate(start.date)} · {start.clock} {start.offset}
      </time>
      {" – "}
      <time dateTime={item.timing.end} title={end.title}>
        {start.date !== end.date && `${formatItineraryDate(end.date)} `}
        {end.clock} {end.offset}
      </time>
    </Caption1>
  );
}

function suggestedMeal(clock: string): (typeof mealChoices)[number] {
  const hourAndMinute = clock.slice(0, 5);
  return mealChoices[
    hourAndMinute < "12:30" ? 0 : hourAndMinute < "16:00" ? 1 : 2
  ];
}

export function ItineraryItemMenu({
  label,
  blocked,
  showText = false,
  triggerRef,
  onAddDayNote,
  onChoose
}: {
  label: string;
  blocked: boolean;
  showText?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  onAddDayNote?: () => void;
  onChoose: ItineraryItemMenuChoice;
}): ReactElement {
  const localTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? localTrigger;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button
          ref={trigger}
          appearance="subtle"
          size="small"
          icon={<Add16Regular />}
          aria-label={label}
          title={label}
          disabledFocusable={blocked}
        >
          {showText ? "Add item" : undefined}
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuItem
            disabled={blocked}
            onClick={() => onChoose("MEAL", trigger.current)}
          >
            Meal...
          </MenuItem>
          <MenuItem
            disabled={blocked}
            onClick={() => onChoose("TRANSPORT", trigger.current)}
          >
            Transport...
          </MenuItem>
          <MenuItem
            disabled={blocked}
            onClick={() => onChoose("STAY", trigger.current)}
          >
            Stay...
          </MenuItem>
          <MenuItem
            disabled={blocked}
            onClick={() => onChoose("OTHER", trigger.current)}
          >
            Other item...
          </MenuItem>
          {onAddDayNote && (
            <MenuItem disabled={blocked} onClick={onAddDayNote}>
              Day note...
            </MenuItem>
          )}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export function ItineraryItemDialog({
  choice,
  days,
  timeZone,
  editing,
  blocked,
  onClose,
  onSaved
}: {
  choice: ItemChoice;
  days: readonly Day[];
  timeZone?: string;
  editing: ItineraryTimingEditing;
  blocked: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const classes = useClasses();
  const editor = useItineraryDialogStyles();
  const headingId = useId();
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const addition = choice.action === "add-item" ? choice : undefined;
  const currentItem = choice.action === "edit-item" ? choice.item : undefined;
  const kind = choice.action === "add-item" ? choice.kind : choice.item.kind;
  const isTransport = kind === "TRANSPORT";
  const day = days.find(({ date }) => date === addition?.date);
  const afterAnchor = days
    .flatMap(({ entries }) => entries)
    .find(({ entryId }) => entryId === addition?.afterEntryId);
  const earlierAlternativeAnchor =
    afterAnchor?.alternativeId !== undefined &&
    day !== undefined &&
    days
      .filter(({ date }) => date < day.date)
      .flatMap(({ entries }) =>
        entriesOnPath(entries, afterAnchor.alternativeId)
      )
      .at(-1) === afterAnchor;
  const previous =
    afterAnchor &&
    (earlierAlternativeAnchor ||
      afterAnchor.timing.start.startsWith(`${day?.date}T`))
      ? afterAnchor
      : undefined;
  const prepending = addition?.beforeEntryId !== undefined;
  const next = day?.entries.find(
    ({ entryId }) => entryId === addition?.beforeEntryId
  );
  const positionClock = next
    ? localClock(next.timing.start)
    : previous?.timing.end.startsWith(`${day?.date}T`)
      ? localClock(previous.timing.end)
      : undefined;
  const initialMeal =
    addition && kind === "MEAL" && positionClock
      ? suggestedMeal(positionClock)
      : undefined;
  const [values, setValues] = useState({
    name: currentItem?.name ?? initialMeal?.name ?? "",
    minutes: currentItem
      ? String(elapsedMinutes(currentItem.timing.start, currentItem.timing.end))
      : (initialMeal?.minutes ?? ""),
    note: currentItem?.note ?? "",
    startTime: "",
    timeZone: "",
    mode: currentItem?.transport?.mode,
    origin: currentItem?.transport?.origin ?? "",
    destination: currentItem?.transport?.destination ?? "",
    destinationZone: currentItem?.transport?.destinationZone ?? "",
    deriveFromArrival: false,
    arrivalDate: currentItem?.timing.end.slice(0, 10) ?? addition?.date ?? "",
    arrivalTime:
      currentItem && !currentItem.timing.repeatedEnd
        ? localClock(currentItem.timing.end)
        : ""
  });
  const [mealChoice, setMealChoice] = useState("");
  const [failure, setFailure] = useState<EntryEditError>();
  const { pending } = editing;
  const rejection = editing.rejections.find(
    ({ entryId, edit }) =>
      entryId === currentItem?.entryId && editKind(edit) === choice.action
  );
  const needsClock =
    addition !== undefined &&
    !prepending &&
    (addition.afterEntryId === undefined ||
      (earlierAlternativeAnchor && !positionClock));
  const needsZone = addition !== undefined && !timeZone;
  const positionChanged =
    !day ||
    (prepending
      ? next?.alternativeId === undefined ||
        day.entries.find(
          ({ alternativeId }) => alternativeId === next.alternativeId
        ) !== next
      : addition?.afterEntryId === undefined
        ? day.entries.some((entry) => entry.alternativeId === undefined)
        : !previous);
  const positionError =
    addition &&
    (positionChanged
      ? "The insertion position changed. Close this form and choose it again."
      : previous && !positionClock && !needsClock
        ? "The previous entry ends on another date. Choose another position or day."
        : undefined);
  const shorter = failure?.maximumPlannedMinutes;
  const minutes = readPlannedMinutes(values.minutes, 1);
  const name = values.name.trim();
  const origin = values.origin.trim();
  const destination = values.destination.trim();
  const canChooseDestination =
    (currentItem?.alternativeId ??
      previous?.alternativeId ??
      next?.alternativeId) === undefined && permitsDestinationZone(values.mode);
  const route =
    values.mode &&
    origin &&
    destination &&
    origin.length <= 255 &&
    destination.length <= 255
      ? {
          mode: values.mode,
          origin,
          destination,
          destinationZone: canChooseDestination
            ? values.destinationZone.trim() || undefined
            : undefined
        }
      : undefined;
  const usingArrival = isTransport && !prepending && values.deriveFromArrival;
  const arrival =
    usingArrival && values.arrivalDate && isLocalClock(values.arrivalTime)
      ? { endDate: values.arrivalDate, endTime: values.arrivalTime }
      : undefined;
  const noteError =
    values.note.length > 512
      ? "An entry note may not be longer than 512 characters."
      : undefined;
  const valid =
    !blocked &&
    !pending &&
    !positionError &&
    shorter === undefined &&
    (isTransport ? route !== undefined : !!name && name.length <= 255) &&
    (usingArrival ? arrival !== undefined : minutes !== undefined) &&
    !noteError &&
    (!needsClock || isLocalClock(values.startTime)) &&
    (!needsZone || !!values.timeZone.trim()) &&
    (!(needsClock && kind === "MEAL") || !!mealChoice);
  const title = `${addition ? "Add" : "Edit"} ${itemLabels[kind]}`;

  const cancel = (): void => {
    if (pending) return;
    editing.discardRejection(currentItem?.entryId, choice.action);
    onClose();
  };
  usePlanningDraft(true, cancel);
  useSaveShortcut(() => formRef.current?.requestSubmit());

  const update = (replacement: Partial<typeof values>): void => {
    setValues((current) => ({ ...current, ...replacement }));
    setFailure(undefined);
    editing.discardRejection(currentItem?.entryId, choice.action);
  };
  const save = (): void => {
    if (!valid) return;
    const shared = {
      fixedStart:
        currentItem?.fixedStart ??
        (isTransport &&
          (values.mode === "TRAIN" ||
            values.mode === "FLIGHT" ||
            values.mode === "BOAT")),
      note: values.note || undefined
    };
    const fields: TransportItemFields | ItineraryItemFields | undefined =
      isTransport
        ? route && {
            ...shared,
            route,
            plannedMinutes: usingArrival ? undefined : minutes,
            arrival
          }
        : minutes === undefined
          ? undefined
          : { ...shared, name, plannedMinutes: minutes };
    if (!fields) return;
    const transportFields = "route" in fields;
    const subject = transportFields ? "Transport item" : name;
    const complete: Parameters<ItineraryTimingEditing["addItem"]>[1] = (
      _saved,
      _outcome,
      applied
    ) => {
      if (applied)
        onSaved(
          `${subject} ${addition ? "added to the itinerary" : "updated"}.`
        );
    };
    setFailure(undefined);
    const result = addition
      ? editing.addItem(
          {
            action: "add-item",
            previousEntryIds: new Set(
              days.flatMap(({ entries }) =>
                entries.map(({ entryId }) => entryId)
              )
            ),
            request: {
              date: addition.date,
              afterEntryId: addition.afterEntryId,
              beforeEntryId: addition.beforeEntryId,
              startTime: needsClock ? values.startTime : undefined,
              timeZone: needsZone ? values.timeZone.trim() : undefined,
              kind,
              ...(transportFields ? { transport: fields } : { item: fields }),
              transfersToRemoveAtInsertionPoint:
                failure?.transfersToRemove?.map(({ transfer }) => transfer)
            }
          },
          complete
        )
      : currentItem &&
        editing.save(
          currentItem.entryId,
          { action: "edit-item", request: fields },
          complete
        );
    void result?.then((error) => {
      if (error) setFailure(error);
    });
  };

  const transfers = failure?.transfersToRemove;
  const message =
    pending?.recovery === "unconfirmed"
      ? "The item save couldn't be confirmed. Inspect the saved itinerary before trying again."
      : pending?.recovery === "refresh"
        ? "The item was saved, but the itinerary couldn't be refreshed."
        : (positionError ?? failure?.message ?? rejection?.message);

  const anchor =
    currentItem && choice.trigger?.isConnected ? choice.trigger : undefined;
  const layout = anchor
    ? ({
        form: editor.form,
        fields: editor.pair,
        noteRows: 2,
        buttonSize: "small",
        cancelAppearance: "subtle"
      } as const)
    : ({
        form: classes.noteForm,
        fields: classes.noteForm,
        noteRows: 3,
        buttonSize: "medium",
        cancelAppearance: "secondary"
      } as const);
  const destinationZoneField = canChooseDestination && (
    <ItineraryTimeZoneInput
      label="Destination time zone"
      hint={
        currentItem
          ? `Defaults to ${currentItem.timing.zone}.`
          : "Optional. Leave empty to arrive in the departure zone."
      }
      value={values.destinationZone}
      disabled={!!pending}
      onChange={(destinationZone) =>
        update({
          destinationZone,
          ...(currentItem &&
          values.arrivalDate === currentItem.timing.end.slice(0, 10) &&
          values.arrivalTime === localClock(currentItem.timing.end)
            ? { deriveFromArrival: false }
            : {})
        })
      }
    />
  );
  const form = (
    <form
      ref={formRef}
      id={formId}
      className={layout.form}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {addition && (
        <Caption1>
          {addition.dayLabel}
          {positionClock &&
            ` · ${prepending ? "Ends" : isTransport ? "Departs" : "Starts"} at ${positionClock}`}
        </Caption1>
      )}
      {currentItem && <SavedTiming item={currentItem} />}
      {needsClock && kind === "MEAL" && (
        <Field label="Meal" required>
          <Select
            value={mealChoice}
            disabled={!!pending}
            onChange={(_event, { value }) => {
              setMealChoice(value);
              const meal = mealChoices.find(({ name }) => name === value);
              update({
                name: meal?.name ?? "",
                minutes: meal?.minutes ?? ""
              });
            }}
          >
            <option value="">Choose a meal</option>
            {mealChoices.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </Select>
        </Field>
      )}
      {needsClock && (
        <Field label={isTransport ? "Departure clock" : "Start clock"} required>
          <Input
            type="time"
            value={values.startTime}
            disabled={!!pending}
            onChange={(_event, { value }) => update({ startTime: value })}
          />
        </Field>
      )}
      {needsZone && (
        <ItineraryTimeZoneInput
          value={values.timeZone}
          disabled={!!pending}
          onChange={(timeZone) => update({ timeZone })}
        />
      )}
      {isTransport ? (
        <>
          <div className={layout.fields}>
            <Field label="Mode" required>
              <Select
                value={values.mode ?? ""}
                disabled={!!pending}
                onChange={(_event, { value }) =>
                  update({
                    mode: isTransportMode(value) ? value : undefined
                  })
                }
              >
                <option value="">Choose a mode</option>
                {Object.entries(transportModes).map(([mode, { label }]) => (
                  <option key={mode} value={mode}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            {anchor && destinationZoneField}
          </div>
          <div className={layout.fields}>
            <Field
              label="Origin"
              required
              validationMessage={
                origin.length > 255
                  ? "Enter at most 255 characters."
                  : undefined
              }
            >
              <Input
                value={values.origin}
                disabled={!!pending}
                onChange={(_event, { value }) => update({ origin: value })}
              />
            </Field>
            <Field
              label="Destination"
              required
              validationMessage={
                destination.length > 255
                  ? "Enter at most 255 characters."
                  : undefined
              }
            >
              <Input
                value={values.destination}
                disabled={!!pending}
                onChange={(_event, { value }) => update({ destination: value })}
              />
            </Field>
          </div>
          {!anchor && destinationZoneField}
          {!prepending && (
            <Field label={anchor ? undefined : "Set timing with"}>
              <RadioGroup
                aria-label={anchor ? "Set timing with" : undefined}
                layout="horizontal"
                value={usingArrival ? "arrival" : "length"}
                disabled={!!pending}
                onChange={(_event, { value }) =>
                  update({ deriveFromArrival: value === "arrival" })
                }
              >
                <Radio value="length" label="Planned length" />
                <Radio value="arrival" label="Arrival date and time" />
              </RadioGroup>
            </Field>
          )}
        </>
      ) : (
        <Field
          label="Name"
          required
          validationMessage={
            name.length > 255 ? "Enter at most 255 characters." : undefined
          }
        >
          <Input
            value={values.name}
            disabled={!!pending}
            onChange={(_event, { value }) => update({ name: value })}
          />
        </Field>
      )}
      {usingArrival ? (
        <div className={layout.fields}>
          <Field label="Arrival date" required>
            <Input
              type="date"
              value={values.arrivalDate}
              disabled={!!pending}
              onChange={(_event, { value }) => update({ arrivalDate: value })}
            />
          </Field>
          <Field label="Arrival clock" required>
            <Input
              type="time"
              value={values.arrivalTime}
              disabled={!!pending}
              onChange={(_event, { value }) => update({ arrivalTime: value })}
            />
          </Field>
        </div>
      ) : (
        <Field
          label="Planned length (minutes)"
          required
          validationMessage={
            values.minutes && minutes === undefined
              ? "Enter a positive whole number of minutes."
              : undefined
          }
        >
          <Input
            inputMode="numeric"
            value={values.minutes}
            disabled={!!pending}
            onChange={(_event, { value }) => update({ minutes: value })}
          />
        </Field>
      )}
      <Field label="Entry note" validationMessage={noteError}>
        <Textarea
          value={values.note}
          rows={layout.noteRows}
          placeholder={
            currentItem && isTransport
              ? "Service number, booking, or other details"
              : undefined
          }
          resize="vertical"
          disabled={!!pending}
          onChange={(_event, { value }) => update({ note: value })}
        />
      </Field>
      {message && (
        <MessageBar
          intent={pending?.recovery || transfers ? "warning" : "error"}
        >
          <MessageBarBody>
            {message}
            {shorter === 0 &&
              " No positive length fits. Choose another position or change the surrounding entries."}
          </MessageBarBody>
        </MessageBar>
      )}
      {shorter !== undefined && shorter > 0 && (
        <div>
          <Button
            size="small"
            onClick={() => update({ minutes: String(shorter) })}
          >
            Use {shorter} minutes
          </Button>
          <Caption1 block>
            Or choose another position or change the surrounding entries.
          </Caption1>
        </div>
      )}
      {transfers && <TransfersToRemoveList transfers={transfers} />}
    </form>
  );
  const cancelButton = (
    <Button
      onClick={cancel}
      disabled={!!pending}
      size={layout.buttonSize}
      appearance={layout.cancelAppearance}
    >
      Cancel
    </Button>
  );
  const submitButton = pending?.recovery ? (
    <Button
      appearance="primary"
      size={layout.buttonSize}
      disabled={!!pending.activity}
      onClick={() => void editing.inspect()}
    >
      Inspect saved itinerary
    </Button>
  ) : (
    <Button
      appearance="primary"
      size={layout.buttonSize}
      type="submit"
      form={formId}
      disabled={!valid}
    >
      {pending
        ? "Saving item..."
        : transfers
          ? "Remove transfers and add"
          : addition
            ? "Add item"
            : "Save"}
    </Button>
  );
  if (anchor) {
    return (
      <Popover
        open
        trapFocus
        withArrow
        positioning={{
          target: anchor,
          position: "below",
          align: "start",
          fallbackPositions: ["above-start", "after-top", "before-top"],
          overflowBoundaryPadding: 8,
          autoSize: "height"
        }}
        onOpenChange={(_event, { open }) => !open && cancel()}
      >
        <PopoverSurface aria-labelledby={headingId} className={editor.surface}>
          <Text
            id={headingId}
            as="h2"
            weight="semibold"
            className={editor.heading}
          >
            {title}
          </Text>
          {form}
          <div className={editor.actions}>
            {submitButton}
            {cancelButton}
          </div>
        </PopoverSurface>
      </Popover>
    );
  }
  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && cancel()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>{form}</DialogContent>
          <DialogActions>
            {cancelButton}
            {submitButton}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
