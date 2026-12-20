import {
  Caption1,
  Caption2,
  Field,
  Input,
  Popover,
  PopoverSurface,
  Spinner,
  ToggleButton,
  Tooltip,
  mergeClasses,
  type InputProps
} from "@fluentui/react-components";
import {
  Bed16Regular,
  CalendarLtr16Regular,
  CheckmarkCircle16Filled,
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
  useRef,
  useState,
  type ReactElement
} from "react";
import type {
  ItineraryTransferDto,
  ItineraryTransferRemovalResponse
} from "../../clients/manager";
import { readableFactValue } from "./AttractionFactsDialog";
import type { TimingEdit } from "./infra/ItinerarySchedulingApi";
import { formatVisitDuration } from "../AI-table/utils/AttractionTimes";
import { formatDatedWorkingHours } from "./itineraryWorkingHours";
import {
  useItineraryCard,
  type DraggedItineraryItem,
  type OpenAttractionFacts,
  type OpenTypedItem
} from "./ItineraryDrag";
import { useClasses } from "./Itinerary.styles";
import { transportModes } from "./ItineraryTransfer";
import {
  entryWarningLabels,
  ItineraryWarning,
  scheduledHoursRows,
  WorkingHoursWarning
} from "./ItineraryWarning";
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
const timingActivity = {
  saving: "Saving entry change...",
  loading: "Loading saved entry..."
};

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

type ClockSelection = Pick<
  HTMLInputElement,
  "value" | "selectionStart" | "selectionEnd" | "selectionDirection"
> & { input: HTMLInputElement };

function readClockSelection(input: HTMLInputElement): ClockSelection {
  const { value, selectionStart, selectionEnd, selectionDirection } = input;
  return { input, value, selectionStart, selectionEnd, selectionDirection };
}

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
  onOpenItem,
  onReviewStartTransfers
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
  onReviewStartTransfers: (
    transfers: ItineraryTransferRemovalResponse[],
    confirm: (transfersToRemove: ItineraryTransferDto[]) => void
  ) => void;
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
  const clockSelection = useRef<ClockSelection | undefined>(undefined);
  const [error, setError] = useState<{
    input: HTMLInputElement;
    field: TimingField;
    message: string;
  }>();
  const [lockError, setLockError] = useState<string>();
  const [timingAnchor, setTimingAnchor] = useState<HTMLButtonElement>();
  const attraction = isAttractionEntry(entry);
  const hoursWarning = attraction
    ? scheduledHoursRows(entry).get(entry.attractionId)
    : undefined;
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
  const pending =
    editing.pending?.entryId === entry.entryId ? editing.pending : undefined;
  const feedback =
    editing.feedback?.entryId === entry.entryId ? editing.feedback : undefined;
  const status = pending?.activity && timingActivity[pending.activity];
  const timingStatus =
    pending && !("action" in pending.edit) ? status : undefined;
  const confirmation = feedback?.kind === "timing" ? feedback.text : undefined;
  const message = timingStatus
    ? undefined
    : (status ?? (feedback?.kind === "message" ? feedback.text : undefined));

  // Select on focus, but preserve the user's selection when a save reloads the clock.
  useLayoutEffect(() => {
    const input = focusedClock?.input;
    if (!input) {
      clockSelection.current = undefined;
      return;
    }
    const previous = clockSelection.current;
    if (previous?.input !== input) {
      input.select();
    } else if (previous.value !== input.value) {
      const { selectionStart, selectionEnd, selectionDirection } = previous;
      if (selectionStart === 0 && selectionEnd === previous.value.length) {
        input.select();
      } else if (selectionStart !== null && selectionEnd !== null) {
        input.setSelectionRange(
          selectionStart,
          selectionEnd,
          selectionDirection ?? undefined
        );
      }
    } else {
      return;
    }
    clockSelection.current = readClockSelection(input);
  }, [focusedClock, start.clock, end.clock]);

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
    onSelect: ({ currentTarget }) => {
      if (field !== "length") {
        clockSelection.current = readClockSelection(currentTarget);
      }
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
      const save = (change: TimingEdit): void => {
        void editing.saveTiming(entry, change).then((failure) => {
          if (!failure) return;
          if ("startTime" in change && failure.transfersToRemove) {
            onReviewStartTransfers(
              failure.transfersToRemove,
              (transfersToRemove) => save({ ...change, transfersToRemove })
            );
            return;
          }
          setError({ input, field, message: failure.message });
        });
      };
      save(edit);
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
          className={mergeClasses(
            classes.clocks,
            confirmation && classes.savedClocks
          )}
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
                .saveTiming(entry, { fixedStart: !entry.fixedStart })
                .then((failure) => setLockError(failure?.message));
            }}
          >
            {startLock.text}
          </ToggleButton>
        </div>
        <div
          title={confirmation ? undefined : `Drag ${entry.name}`}
          data-entry-marker={entry.entryId}
          className={mergeClasses(
            classes.timelineMarker,
            importance?.tone === "faint" && classes.faint
          )}
        >
          {timingStatus ? (
            <Spinner size="extra-tiny" aria-label={timingStatus} />
          ) : confirmation ? (
            <Tooltip
              content={confirmation}
              relationship="inaccessible"
              withArrow
            >
              <CheckmarkCircle16Filled
                role="img"
                aria-label="Timing change saved"
                className={classes.savedMarker}
              />
            </Tooltip>
          ) : (
            Marker && <Marker aria-hidden />
          )}
          <span role="status" className={classes.visuallyHidden}>
            {timingStatus ?? confirmation}
          </span>
        </div>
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
                formatVisitDuration(entry.visitDuration),
                entry.workingHours &&
                  formatDatedWorkingHours(entry.workingHours, entry.timing)
              ]
                .filter(Boolean)
                .join(" · ")}
            </Caption1>
          )}
          {hoursWarning && (
            <WorkingHoursWarning warning={hoursWarning.result} />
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
      {message && (
        <Caption1 role="status" className={classes.entryMessage}>
          {message}
        </Caption1>
      )}
    </li>
  );
}
