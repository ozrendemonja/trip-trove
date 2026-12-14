import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Select,
  Text
} from "@fluentui/react-components";
import { MoreHorizontal16Regular } from "@fluentui/react-icons";
import { useRef, useState, type ReactElement } from "react";
import type { GetItineraryResponse } from "../../clients/manager";
import { useClasses } from "./Itinerary.styles";
import { PlanChanges } from "./ItineraryZoneDialogs";
import { clockInstant, localClock, utcOffsetLabel } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import { hasDayContents, isStayEndpoint } from "./itineraryEntries";
import type { ItineraryDayMoveEditing } from "./useItineraryDayMove";
import type { useItineraryDayContentsRemoval } from "./useItineraryDayContentsRemoval";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Day = GetItineraryResponse["days"][number];
type Destination = { date: string; swap: boolean; hint: string };

export function dayMoveDestinations(days: readonly Day[]): Destination[] {
  let continuation: string | undefined;
  return days.map((day) => {
    const swap = hasDayContents(day);
    let hint = swap ? "Swap" : "Empty";
    if (!swap && continuation) {
      const date = continuation.slice(0, 10);
      const clock = localClock(continuation);
      if (date > day.date) {
        hint = `Free from ${clock} on ${formatItineraryDate(date)}`;
      } else if (
        date === day.date &&
        clock !== "00:00" &&
        clock !== "00:00:00"
      ) {
        hint = `Free from ${clock}`;
      }
    }
    for (const { timing, alternativeId } of day.entries) {
      if (
        alternativeId == null &&
        timing.end.slice(0, 10) > day.date &&
        (!continuation || clockInstant(timing.end) > clockInstant(continuation))
      ) {
        continuation = timing.end;
      }
    }
    return { date: day.date, swap, hint };
  });
}

export function ItineraryDayMenu({
  day,
  destinations,
  blocked,
  onMove,
  onRemove,
  onEditTripDates
}: {
  day: Day;
  destinations: readonly Destination[];
  blocked: boolean;
  onMove: ItineraryDayMoveEditing["move"];
  onRemove: ReturnType<typeof useItineraryDayContentsRemoval>["open"];
  onEditTripDates: (trigger: HTMLButtonElement) => void;
}): ReactElement {
  const classes = useClasses();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const closeMenu = (): void => {
    setOpen(false);
    setDatesOpen(false);
  };
  return (
    <Menu
      open={open}
      onOpenChange={(_event, data) => (data.open ? setOpen(true) : closeMenu())}
    >
      <MenuTrigger disableButtonEnhancement>
        <Button
          ref={trigger}
          className={classes.dayMenuTrigger}
          appearance="subtle"
          size="small"
          icon={<MoreHorizontal16Regular />}
          aria-label={`Actions for ${formatItineraryDate(day.date)}`}
          disabledFocusable={blocked}
        />
      </MenuTrigger>
      <MenuPopover
        onKeyDownCapture={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          closeMenu();
          trigger.current?.focus();
        }}
      >
        <MenuList>
          <Menu
            open={datesOpen}
            openOnHover={false}
            onOpenChange={(_event, data) => {
              // A tap on the parent can also emit a hover event there.
              if (data.type !== "menuMouseEnter") setDatesOpen(data.open);
            }}
          >
            <MenuTrigger disableButtonEnhancement>
              <MenuItem>Move plans to</MenuItem>
            </MenuTrigger>
            <MenuPopover>
              <MenuList className={classes.dateList}>
                {destinations
                  .filter(({ date }) => date !== day.date)
                  .map(({ date, swap, hint }) => (
                    <MenuItem
                      key={date}
                      onClick={() => {
                        if (trigger.current)
                          void onMove({
                            source: day.date,
                            target: date,
                            swap,
                            trigger: trigger.current
                          });
                      }}
                    >
                      {formatItineraryDate(date)} {"\u00b7"} {hint}
                    </MenuItem>
                  ))}
                <MenuItem
                  aria-haspopup="dialog"
                  onClick={() => {
                    if (trigger.current) onEditTripDates(trigger.current);
                  }}
                >
                  Change trip dates...
                </MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
          <MenuItem
            aria-haspopup="dialog"
            disabled={!day.note && day.entries.every(isStayEndpoint)}
            onClick={() => {
              if (!trigger.current) return;
              closeMenu();
              void onRemove({ date: day.date, trigger: trigger.current });
            }}
          >
            Remove plans...
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export function DayMoveFeedback({
  editing
}: {
  editing: ItineraryDayMoveEditing;
}): ReactElement {
  const { activity, review, recovery } = editing;
  const classes = useClasses();
  usePlanningDraft(!!review, editing.cancelReview);
  return (
    <>
      {editing.error && (
        <MessageBar intent="error">
          <MessageBarBody>{editing.error}</MessageBarBody>
          <MessageBarActions>
            <Button size="small" onClick={editing.dismissError}>
              Dismiss
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}
      <div
        role="status"
        className={editing.status ? undefined : classes.visuallyHidden}
      >
        {editing.status}
      </div>
      {review && (
        <Dialog
          open
          onOpenChange={(_event, { open }) =>
            !open && !activity && editing.cancelReview()
          }
        >
          <DialogSurface>
            <DialogBody>
              <DialogTitle>
                {review.preview.swap ? "Swap day plans" : "Move day plans"}
              </DialogTitle>
              <DialogContent>
                <Text block>
                  {formatItineraryDate(review.move.source)}
                  {review.preview.swap ? " with " : " to "}
                  {formatItineraryDate(review.move.target)}
                </Text>
                {(review.error || review.preview.blocked) && (
                  <MessageBar intent="error">
                    <MessageBarBody>
                      {review.error ?? review.message}
                    </MessageBarBody>
                  </MessageBar>
                )}
                {review.preview.startChoices.map(
                  ({ entryId, name, date, clock, options }) => (
                    <Field
                      key={entryId}
                      label={`${name}: ${clock} on ${formatItineraryDate(date)}`}
                    >
                      <Select
                        disabled={activity}
                        value={review.offsets?.[entryId] ?? ""}
                        onChange={(_event, { value }) =>
                          editing.chooseOffset(entryId, value)
                        }
                      >
                        <option value="" disabled>
                          Choose a start occurrence
                        </option>
                        {options.map(({ zone, offset }, index) => (
                          <option key={offset} value={offset}>
                            {`${index + 1}. ${zone} (${utcOffsetLabel(offset)})`}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )
                )}
                {!!review.preview.stays.length && (
                  <>
                    <p>These itinerary dates change. Your bookings do not.</p>
                    <ul>
                      {review.preview.stays.map((stay) => (
                        <li key={`${stay.name}-${stay.previousArrival}`}>
                          {stay.name}:{" "}
                          {formatItineraryDate(stay.previousArrival)} (
                          {stay.previousNights} nights) to{" "}
                          {formatItineraryDate(stay.arrival)} ({stay.nights}{" "}
                          nights)
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {!!review.preview.timings.length && (
                  <PlanChanges entries={review.preview.timings} />
                )}
              </DialogContent>
              <DialogActions>
                <Button disabled={activity} onClick={editing.cancelReview}>
                  {review.preview.blocked && !review.preview.startChoices.length
                    ? "Close"
                    : "Cancel"}
                </Button>
                {(!review.preview.blocked ||
                  !!review.preview.startChoices.length) && (
                  <Button
                    appearance="primary"
                    disabled={
                      activity || !review.preview.confirmation || !!review.error
                    }
                    onClick={editing.confirm}
                  >
                    {review.preview.swap ? "Swap plans" : "Move plans"}
                  </Button>
                )}
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {recovery && (
        <DayContentsInspectionDialog
          dates={[recovery.move.source, recovery.move.target]}
          message={recovery.message}
          saved={recovery.saved}
          reloadFailed={recovery.reloadFailed}
          busy={activity}
          onInspect={editing.inspect}
          onDone={editing.finishInspection}
        />
      )}
    </>
  );
}

export function DayContentsInspectionDialog({
  dates,
  message,
  saved,
  reloadFailed,
  busy,
  onInspect,
  onDone
}: {
  dates: readonly string[];
  message: string;
  saved?: GetItineraryResponse;
  reloadFailed?: boolean;
  busy: boolean;
  onInspect: () => Promise<void>;
  onDone: () => void;
}): ReactElement {
  return (
    <Dialog open>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Inspect saved day plans</DialogTitle>
          <DialogContent>
            <Text block>{message}</Text>
            {reloadFailed && (
              <MessageBar intent="error">
                <MessageBarBody>
                  The itinerary couldn&apos;t be reloaded. Try again.
                </MessageBarBody>
              </MessageBar>
            )}
            {saved &&
              dates.map((date) => {
                const day = saved.days.find((day) => day.date === date);
                return (
                  <section key={date} aria-label={formatItineraryDate(date)}>
                    <Text as="h3" weight="semibold">
                      {formatItineraryDate(date)}
                    </Text>
                    {day?.note && <Text block>{day.note}</Text>}
                    {!!day?.entries.length && (
                      <ul>
                        {day.entries.map(({ entryId, name, timing }) => (
                          <li key={entryId}>
                            {localClock(timing.start)} {name}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!day && <Text block>Not in the saved itinerary.</Text>}
                    {day && !hasDayContents(day) && <Text block>Empty</Text>}
                  </section>
                );
              })}
          </DialogContent>
          <DialogActions>
            {saved ? (
              <Button appearance="primary" onClick={onDone}>
                Done
              </Button>
            ) : (
              <Button
                appearance="primary"
                disabled={busy}
                onClick={() => void onInspect()}
              >
                Reload saved itinerary
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
