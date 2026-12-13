import {
  Caption1,
  Caption2,
  Field,
  Input,
  Popover,
  PopoverSurface,
  ToggleButton,
  mergeClasses,
  type InputProps
} from "@fluentui/react-components";
import {
  Bed16Regular,
  CalendarLtr16Regular,
  Food16Regular,
  LockClosed12Regular,
  LockOpen12Regular,
  Luggage16Regular,
  Note16Regular,
  VehicleBus20Regular
} from "@fluentui/react-icons";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type ReactElement
} from "react";
import { readableFactValue } from "./AttractionFactsDialog";
import {
  useItineraryCard,
  type DraggedItineraryItem,
  type OpenAttractionFacts,
  type OpenTypedItem
} from "./ItineraryDrag";
import { useClasses } from "./Itinerary.styles";
import { transportModes } from "./ItineraryTransfer";
import { entryWarningLabels, ItineraryWarning } from "./ItineraryWarning";
import { attractionImportance } from "./UnscheduledAttractions";
import {
  clockEditInput,
  clockIncludesSeconds,
  elapsedMinutes,
  parseTimingEdit,
  startsWithClockDate,
  timelineClockLabels,
  type TimingField
} from "./itineraryClocks";
import {
  entryPositionLabel,
  isAttractionEntry,
  isGroupHost,
  isStayEndpoint,
  type ItineraryEntry
} from "./itineraryEntries";
import {
  editKind,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";

const endDateLabel = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  timeZone: "UTC"
});
const endHint = "For another date, enter YYYY-MM-DD HH:mm.";

const itemKinds = {
  TRANSPORT: { label: "Transport", Marker: VehicleBus20Regular },
  MEAL: { label: "Meal", Marker: Food16Regular },
  OTHER: { label: "Other", Marker: CalendarLtr16Regular },
  CHECK_IN: { label: "Check-in", Marker: Bed16Regular },
  CHECK_OUT: { label: "Check-out", Marker: Luggage16Regular }
};

const startLocks = {
  fixed: {
    Icon: LockClosed12Regular,
    text: "Fixed",
    title: "This start is locked. Click to unlock."
  },
  open: { Icon: LockOpen12Regular, text: "Lock", title: "Lock this start time" }
};

export const entryTargetId = (entryId: number): string =>
  `itinerary-entry-${entryId}`;

export function TimelineEntry({
  entry,
  index,
  order,
  editing,
  blocked,
  groupDropActive,
  renderActions,
  grouping,
  onGrab,
  onRelease,
  onOpenFacts,
  onOpenItem
}: {
  entry: ItineraryEntry;
  index: number;
  order: number;
  editing: ItineraryTimingEditing;
  blocked: boolean;
  groupDropActive: boolean;
  renderActions: (
    openTiming: (anchor: HTMLButtonElement) => void
  ) => ReactElement;
  grouping?: ReactElement;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
  onOpenFacts: OpenAttractionFacts;
  onOpenItem: OpenTypedItem;
}): ReactElement {
  const classes = useClasses();
  const errorId = useId();
  const lockErrorId = useId();
  type ClockInput = { field: TimingField; value: string };
  const [draft, setDraft] = useState<ClockInput & { changed: boolean }>();
  const [focusedClock, setFocusedClock] = useState<{
    field: "start" | "end";
    input: HTMLInputElement;
  }>();
  const [error, setError] = useState<{
    input: HTMLInputElement;
    field: TimingField;
    message: string;
  }>();
  const [lockError, setLockError] = useState<string>();
  const [timingAnchor, setTimingAnchor] = useState<HTMLButtonElement>();
  const attraction = isAttractionEntry(entry);
  const isTransport = !attraction && entry.kind === "TRANSPORT";
  const mode =
    isTransport && entry.transport
      ? transportModes[entry.transport.mode]
      : undefined;
  const { interaction, nameButton } = useItineraryCard({
    item: { kind: "entry", entry },
    displayName: mode && `${mode.label} ${entry.name}`,
    blocked,
    onGrab,
    onRelease,
    onOpenFacts,
    onOpenItem
  });
  const importance = attraction ? attractionImportance(entry) : undefined;
  const Star = importance?.Star;
  const kind = attraction ? undefined : itemKinds[entry.kind];
  const Marker = importance?.Marker ?? mode?.Icon ?? kind?.Marker;
  const startLock = entry.fixedStart ? startLocks.fixed : startLocks.open;
  const note = attraction ? entry.tripNote : entry.note;
  const stayEntry = isStayEndpoint(entry) ? entry : undefined;
  const stay = stayEntry?.stay;
  const checkIn = stayEntry?.kind === "CHECK_IN";
  const stayNote = checkIn ? stay?.note : undefined;
  const arrivalZone = isTransport
    ? entry.transport?.destinationZone
    : undefined;
  const endLabel = isTransport ? "Arrival" : "End";
  const { start, end } = timelineClockLabels(entry.timing, arrivalZone);
  const minutes = elapsedMinutes(entry.timing.start, entry.timing.end);
  const isBriefStop = minutes === 0;
  const endDate = end.date;
  const proposedClock = (field: TimingField): string | undefined => {
    const text = editing.getClockInput(entry.entryId, field);
    if (text !== undefined) return text;
    const rejected = editing.rejections.find(
      (item) => item.entryId === entry.entryId && editKind(item.edit) === field
    );
    const input =
      rejected && !("action" in rejected.edit)
        ? clockEditInput(rejected.edit)
        : undefined;
    if (input?.field === "length") return String(input.minutes);
    if (input?.field === "end" && input.date !== endDate)
      return `${input.date} ${input.clock}`;
    return input?.clock;
  };
  const status =
    editing.pending?.entryId === entry.entryId && editing.pending.activity
      ? editing.pending.activity === "saving"
        ? "Saving entry change..."
        : "Loading saved entry..."
      : editing.feedback?.entryId === entry.entryId
        ? editing.feedback.text
        : undefined;

  // Select the editable value, including after a saved clock reloads under focus.
  useLayoutEffect(() => {
    if (!blocked) focusedClock?.input.select();
  }, [focusedClock, blocked]);

  useEffect(() => {
    if (!error) return;
    const { input } = error;
    const field = input.parentElement ?? input;
    let startedOutside = false;
    const notePointerDown = (event: PointerEvent): void => {
      startedOutside = !event.composedPath().includes(field);
    };
    const dismiss = (event: MouseEvent): void => {
      if (
        (startedOutside || event.detail === 0) &&
        !event.composedPath().includes(field)
      ) {
        setError(undefined);
      }
      startedOutside = false;
    };
    // Wait for click: removing the message on pointerdown could move the clicked control.
    input.ownerDocument.addEventListener("pointerdown", notePointerDown, true);
    input.ownerDocument.addEventListener("click", dismiss, true);
    return () => {
      input.ownerDocument.removeEventListener(
        "pointerdown",
        notePointerDown,
        true
      );
      input.ownerDocument.removeEventListener("click", dismiss, true);
    };
  }, [error]);

  const inputProps = (
    field: TimingField,
    accepted: string,
    name: string
  ): InputProps => ({
    "aria-label": `${name} for ${entry.name}`,
    "aria-invalid": error?.field === field || undefined,
    "aria-describedby": error?.field === field ? errorId : undefined,
    size: "small",
    appearance: "underline",
    readOnly: blocked,
    value: draft?.field === field ? draft.value : accepted,
    onFocus: ({ currentTarget: input }) => {
      if (field !== "length") setFocusedClock({ field, input });
      if (blocked) return;
      const proposal = proposedClock(field);
      if (proposal !== undefined) {
        setDraft({ field, value: proposal, changed: false });
      }
    },
    onChange: (_event, { value }) => {
      setDraft({ field, value, changed: true });
      editing.setClockInput(entry.entryId, field, value);
    },
    onKeyDown: (event) => {
      if (event.key === "Escape" && draft?.field === field) {
        event.preventDefault();
        setDraft(undefined);
        editing.setClockInput(entry.entryId, field);
        editing.discardRejection(entry.entryId, field);
        setError(undefined);
      }
      if (event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.blur();
      }
    },
    onBlur: ({ currentTarget: input }) => {
      if (field !== "length") setFocusedClock(undefined);
      if (draft?.field !== field) return;
      setDraft(undefined);
      if (!draft.changed) return;
      const edit = blocked
        ? "Wait for the current planning change before saving this clock."
        : parseTimingEdit(
            field,
            draft.value,
            endDate,
            isAttractionEntry(entry) ? 0 : 1
          );
      if (typeof edit === "string") {
        setError({ input, field, message: edit });
        return;
      }
      setError(undefined);
      void editing.save(entry.entryId, edit).then((failure) => {
        if (failure) {
          setError({ input, field, message: failure.message });
        }
      });
    }
  });

  const inputAlert = error && (
    <Caption1
      id={errorId}
      role="alert"
      className={mergeClasses(classes.entryMessage, classes.entryError)}
    >
      {error.message}
    </Caption1>
  );
  const lockAlert = lockError && (
    <Caption1
      id={lockErrorId}
      role="alert"
      className={mergeClasses(classes.entryMessage, classes.entryError)}
    >
      {lockError}
    </Caption1>
  );
  return (
    <li
      className={classes.entry}
      aria-label={entryPositionLabel(entry)}
      data-itinerary-entry-index={index}
      style={{ order }}
      id={entryTargetId(entry.entryId)}
      tabIndex={-1}
    >
      <div
        role="group"
        className={mergeClasses(
          classes.entryCard,
          groupDropActive && classes.activeDropTarget
        )}
        data-itinerary-group-host={
          isGroupHost(entry) ? entry.entryId : undefined
        }
        {...interaction}
      >
        <div
          className={classes.clocks}
          data-clock-seconds={
            [start.clock, end.clock, draft?.value ?? ""].some(
              clockIncludesSeconds
            ) || undefined
          }
        >
          <Input
            {...inputProps(
              "start",
              start.clock,
              isTransport ? "Departure clock" : "Start clock"
            )}
            className={mergeClasses(
              classes.clockInput,
              attraction && classes.attractionClock
            )}
            title={start.title}
          />
          {start.offset && <Caption2>{start.offset}</Caption2>}
          {isBriefStop ? (
            <Caption2>Brief stop</Caption2>
          ) : (
            <>
              <Input
                {...inputProps("end", end.clock, `${endLabel} clock`)}
                className={mergeClasses(
                  classes.clockInput,
                  classes.endClock,
                  draft?.field === "end" &&
                    startsWithClockDate(draft.value) &&
                    classes.datedClock
                )}
                title={`${end.title}. Planned length: ${minutes} min. ${endHint}`}
                aria-description={`${endLabel} date: ${endDate}${arrivalZone ? ` in ${arrivalZone}` : ""}. Planned length: ${minutes} min. ${endHint}`}
              />
              {endDate !== start.date && (
                <Caption2>
                  <time dateTime={endDate}>
                    {endDateLabel.format(new Date(endDate))}
                  </time>
                </Caption2>
              )}
              {end.offset && <Caption2>{end.offset}</Caption2>}
            </>
          )}
          <ToggleButton
            size="small"
            appearance="transparent"
            icon={<startLock.Icon />}
            checked={entry.fixedStart}
            aria-label={`${startLock.text} start for ${entry.name}`}
            title={startLock.title}
            aria-describedby={lockError ? lockErrorId : undefined}
            disabledFocusable={blocked}
            className={mergeClasses(
              classes.startLock,
              attraction && classes.attractionStartLock
            )}
            onClick={() => {
              setLockError(undefined);
              void editing
                .save(entry.entryId, { fixedStart: !entry.fixedStart })
                .then((failure) => setLockError(failure?.message));
            }}
          >
            {startLock.text}
          </ToggleButton>
        </div>
        <span
          title={`Drag ${entry.name}`}
          data-entry-marker={entry.entryId}
          className={mergeClasses(
            classes.timelineMarker,
            importance?.tone === "faint" && classes.faint
          )}
        >
          {Marker && <Marker aria-hidden />}
        </span>
        <div
          className={mergeClasses(
            classes.entryBody,
            !attraction && classes.typedBody
          )}
        >
          {kind && (
            <Caption2 block className={classes.entryKind}>
              {kind.label}
            </Caption2>
          )}
          <div
            className={classes.iconLabel}
            title={importance?.label ?? "Edit item details, timing or note"}
          >
            {Star && <Star aria-hidden className={classes.star} />}
            {nameButton}
            {importance && (
              <span className={classes.visuallyHidden}>{importance.label}</span>
            )}
          </div>
          {attraction && (
            <Caption1 block className={classes.timelineMeta}>
              {[
                readableFactValue(entry.category),
                entry.visitDuration,
                entry.workingHours
              ]
                .filter(Boolean)
                .join(" · ")}
            </Caption1>
          )}
          {arrivalZone && (
            <Caption1 block className={classes.timelineMeta}>
              Arrives in {arrivalZone}
            </Caption1>
          )}
          {stay && (
            <Caption1 block className={classes.timelineMeta}>
              {[
                checkIn &&
                  `${stay.nights} ${stay.nights === 1 ? "night" : "nights"}`,
                checkIn
                  ? stay.checkInFrom && `Check-in from ${stay.checkInFrom}`
                  : stay.checkOutBy && `Check-out by ${stay.checkOutBy}`
              ]
                .filter(Boolean)
                .join(" \u00b7 ")}
            </Caption1>
          )}
          {stayNote && (
            <div
              role="note"
              aria-label="Stay note"
              className={mergeClasses(
                classes.timelineNote,
                classes.compactNote
              )}
            >
              <Note16Regular aria-hidden />
              <Caption1 className={classes.notePreview}>{stayNote}</Caption1>
            </div>
          )}
          {note && (
            <div
              role="note"
              aria-label={attraction ? "Trip note" : "Entry note"}
              className={mergeClasses(
                classes.timelineNote,
                attraction ? "sticky-note" : classes.compactNote
              )}
            >
              <Note16Regular aria-hidden />
              <Caption1 className={classes.notePreview}>{note}</Caption1>
            </div>
          )}
          {entry.warnings
            .filter((warning) => warning !== "MISSING_TRANSFER")
            .map((warning) => (
              <ItineraryWarning key={warning}>
                {entryWarningLabels[warning]}
              </ItineraryWarning>
            ))}
        </div>
        <div>{renderActions(setTimingAnchor)}</div>
      </div>
      {timingAnchor && (
        <Popover
          open
          positioning={{
            target: timingAnchor,
            position: "below",
            align: "end"
          }}
          onOpenChange={(event, { open }) => {
            if (open) return;
            setTimingAnchor(undefined);
            if (event.type === "keydown") timingAnchor.focus();
          }}
        >
          <PopoverSurface
            role="dialog"
            aria-label={`Timing for ${entry.name}`}
            className={classes.timingControls}
          >
            <Field label="Planned length (minutes)">
              <Input
                {...inputProps("length", String(minutes), "Planned length")}
                inputMode="numeric"
                contentAfter={<Caption1>min</Caption1>}
              />
            </Field>
            {error?.field === "length" && inputAlert}
          </PopoverSurface>
        </Popover>
      )}
      {grouping}
      {focusedClock?.field === "end" && !blocked && (
        <Caption1 className={classes.entryMessage}>{endHint}</Caption1>
      )}
      {(!timingAnchor || error?.field !== "length") && inputAlert}
      {lockAlert}
      {status && (
        <Caption1 role="status" className={classes.entryMessage}>
          {status}
        </Caption1>
      )}
    </li>
  );
}
