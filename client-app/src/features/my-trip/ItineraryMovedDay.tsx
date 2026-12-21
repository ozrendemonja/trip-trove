import {
  Button,
  Caption1,
  Caption1Strong,
  Card,
  makeStyles,
  tokens
} from "@fluentui/react-components";
import type { ReactElement } from "react";
import type {
  GetItineraryResponse,
  MovedDayClockChange,
  MovedDayStayChange
} from "../../clients/manager";
import { isAlwaysOpen } from "../AI-table/utils/WorkingHours";
import { transferLabel, transportModes } from "./ItineraryTransfer";
import { clockOffset, localClock, utcOffsetLabel } from "./itineraryClocks";
import {
  formatItineraryWeekday,
  formatShortItineraryDate
} from "./itineraryDateLabel";
import {
  entriesOnRoute,
  entryPositionLabel,
  hasDayContents,
  isAttractionEntry,
  type ItineraryAlternative
} from "./itineraryEntries";
import { formatDatedWorkingHours } from "./itineraryWorkingHours";

type Day = GetItineraryResponse["days"][number];
type RecheckRow = { key: string; label: string };

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground2,
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingHorizontalS
  },
  muted: { color: tokens.colorNeutralForeground3 },
  list: {
    display: "grid",
    gap: tokens.spacingVerticalXXS,
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalL,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere"
  },
  showDay: {
    alignSelf: "start",
    fontWeight: tokens.fontWeightRegular
  }
});

const endClock = (start: string, end: string): string =>
  end.slice(0, 10) === start.slice(0, 10)
    ? localClock(end)
    : `${localClock(end)} on ${formatShortItineraryDate(end.slice(0, 10))}`;

function clockChangeLabel(change: MovedDayClockChange): string {
  const {
    start,
    end,
    previousStart,
    previousEnd,
    afterEntry,
    startChanged,
    endChanged
  } = change;
  const details: string[] = [];
  if (startChanged) {
    const reason = afterEntry
      ? `after ${afterEntry}`
      : "to fit the plans on the new date";
    details.push(
      `Start ${localClock(start)}, was ${localClock(previousStart)}, ${reason}`
    );
  }
  if (change.secondStartOccurrence !== undefined) {
    const occurrence = change.secondStartOccurrence ? "second" : "first";
    details.push(
      `${localClock(start)}: ${occurrence} occurrence (${utcOffsetLabel(clockOffset(start))})`
    );
  }
  if (endChanged) {
    const reason = startChanged ? "" : ", because of local time rules";
    details.push(
      `End ${endClock(start, end)}, was ${endClock(previousStart, previousEnd)}${reason}`
    );
  }
  if (change.zone !== change.previousZone) {
    details.push(
      `Inherited time zone ${change.zone}, was ${change.previousZone}`
    );
  }
  return `${change.name}: ${details.join("; ")}`;
}

const nights = (count: number): string =>
  `${count} ${count === 1 ? "night" : "nights"}`;

function stayChangeLabel(change: MovedDayStayChange): string {
  const details = [];
  if (change.arrival !== change.previousArrival) {
    details.push(
      `Arrival ${formatShortItineraryDate(change.arrival)}, was ${formatShortItineraryDate(change.previousArrival)}`
    );
  }
  if (change.nights !== change.previousNights) {
    details.push(
      `${nights(change.nights)}, was ${nights(change.previousNights)}`
    );
  }
  return `${change.name}: ${details.join("; ")}`;
}

function recheckRows(
  day: Day,
  days: readonly Day[],
  alternatives: readonly ItineraryAlternative[]
): RecheckRow[] {
  const rows: RecheckRow[] = [];
  for (const entry of day.entries) {
    if (isAttractionEntry(entry)) {
      for (const attraction of [entry, ...(entry.groupedAttractions ?? [])]) {
        if (attraction.workingHours && !isAlwaysOpen(attraction.workingHours)) {
          rows.push({
            key: `hours-${attraction.attractionId}`,
            label: `${attraction.name}: ${formatDatedWorkingHours(attraction.workingHours, entry.timing)}`
          });
        }
      }
    } else if (entry.transport) {
      const { start, end } = entry.timing;
      rows.push({
        key: `journey-${entry.entryId}`,
        label: `${transportModes[entry.transport.mode].label}: ${entry.name}, ${localClock(start)} to ${endClock(start, end)}`
      });
    }
    if (entry.outgoingTransfer?.steps.some(({ mode }) => mode !== "WALKING")) {
      rows.push({
        key: `transfer-${entry.entryId}`,
        label: `Transfer after ${entryPositionLabel(entry)}: ${transferLabel(entry.outgoingTransfer)}`
      });
    }
  }

  for (const alternative of alternatives) {
    const { alternativeId, incomingTransfer, outgoingTransfer } = alternative;
    if (!day.entries.some((entry) => entry.alternativeId === alternativeId))
      continue;
    const route = entriesOnRoute(days, { ...day, alternativeId });
    const first = route[0];
    const last = route.at(-1);
    if (incomingTransfer && first?.timing.start.slice(0, 10) === day.date) {
      rows.push({
        key: `incoming-${alternativeId}`,
        label: `Alternative travel before ${first.name}: ${transferLabel(incomingTransfer)}`
      });
    }
    if (outgoingTransfer && last?.timing.start.slice(0, 10) === day.date) {
      rows.push({
        key: `outgoing-${alternativeId}`,
        label: `Alternative travel after ${last.name}: ${transferLabel(outgoingTransfer)}`
      });
    }
  }
  return rows;
}

export function ItineraryMovedDay({
  day,
  days,
  alternatives,
  jumpBlocked,
  onJump
}: {
  day: Day;
  days: readonly Day[];
  alternatives: readonly ItineraryAlternative[];
  jumpBlocked: boolean;
  onJump: (date: string) => void;
}): ReactElement {
  const classes = useStyles();
  const { move } = day;
  const destinations = hasDayContents(day)
    ? []
    : days.filter(
        (destination) =>
          destination.move?.departedDates.includes(day.date) &&
          hasDayContents(destination)
      );
  const weekday = formatItineraryWeekday(day.date);
  const previousWeekday = move
    ? formatItineraryWeekday(move.fromDate)
    : weekday;
  const rows = move ? recheckRows(day, days, alternatives) : [];
  const changes = [
    ...(move?.clockChanges.map((change) => ({
      key: `clock-${change.entryId}`,
      label: clockChangeLabel(change)
    })) ?? []),
    ...(move?.stayChanges.map((change) => ({
      key: `stay-${change.stayId}`,
      label: stayChangeLabel(change)
    })) ?? [])
  ];
  return (
    <>
      {move && (
        <Card
          role="region"
          aria-label="Moved day"
          appearance="outline"
          className={classes.card}
        >
          <Caption1Strong>
            Moved from {formatShortItineraryDate(move.fromDate)}
          </Caption1Strong>
          <Caption1 className={classes.muted}>
            Changed since last check
          </Caption1>
          <Caption1>
            {weekday === previousWeekday
              ? `Still a ${weekday}`
              : `Now a ${weekday}, was a ${previousWeekday}`}
          </Caption1>
          {changes.length > 0 && (
            <ul className={classes.list}>
              {changes.map(({ key, label }) => (
                <li key={key}>
                  <Caption1>{label}</Caption1>
                </li>
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <>
              <Caption1Strong>
                Recheck for {formatShortItineraryDate(day.date)}
              </Caption1Strong>
              <ul className={classes.list}>
                {rows.map(({ key, label }) => (
                  <li key={key}>
                    <Caption1>{label}</Caption1>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}
      {destinations.map(({ date }) => (
        <Button
          key={date}
          size="small"
          appearance="subtle"
          className={classes.showDay}
          disabledFocusable={jumpBlocked}
          onClick={() => onJump(date)}
        >
          Plans moved to {formatShortItineraryDate(date)}
        </Button>
      ))}
    </>
  );
}
