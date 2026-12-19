import type {
  ItineraryTimingResponse,
  OpeningPeriodDto,
  WorkingHoursDto
} from "../../clients/manager";
import {
  formatShortHoursDate,
  ruleStartingOn
} from "../AI-table/utils/WorkingHours";
import { clockDate, occupiesEndDate } from "./itineraryClocks";
import {
  formatItineraryWeekday,
  formatShortItineraryDate
} from "./itineraryDateLabel";

type Interval = Pick<ItineraryTimingResponse, "start" | "end" | "zone">;

interface LocalMinute {
  date: string;
  clock: string;
}

interface DatedOpening {
  start: LocalMinute;
  end: LocalMinute;
  lastAdmission?: LocalMinute;
  kind: "all-day" | "same-day" | "until-midnight" | "overnight";
}

interface DatedHoursReading {
  date: string;
  startingState: "open" | "closed" | "unknown" | "unconfirmed";
  openings: DatedOpening[];
}

function adjacentDate(date: string, offset: number): string {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function onDate(
  { span, opens, closes, lastAdmission }: OpeningPeriodDto,
  date: string
): DatedOpening {
  const allDay = span === "00-24";
  const open = allDay ? "00:00" : opens;
  const close = allDay ? "24:00" : closes;
  if (!open || !close)
    throw new Error("A saved opening period is missing its clocks.");
  const endsAtMidnight = close === "24:00" || close === "00:00";
  const kind = allDay
    ? "all-day"
    : endsAtMidnight
      ? "until-midnight"
      : close < open
        ? "overnight"
        : "same-day";
  const endDate = kind === "same-day" ? date : adjacentDate(date, 1);
  return {
    start: { date, clock: open },
    end: { date: endDate, clock: endsAtMidnight ? "00:00" : close },
    lastAdmission: lastAdmission
      ? { date: lastAdmission < open ? endDate : date, clock: lastAdmission }
      : undefined,
    kind
  };
}

function hoursStartingOn(
  hours: WorkingHoursDto,
  date: string
): DatedHoursReading {
  const rule = ruleStartingOn(hours, date);
  if (!rule) return { date, startingState: "unconfirmed", openings: [] };
  if (rule.state === "CLOSED")
    return { date, startingState: "closed", openings: [] };
  if (rule.state === "UNKNOWN")
    return { date, startingState: "unknown", openings: [] };
  if (!rule.periods?.length)
    throw new Error("A saved open day has no periods.");
  return {
    date,
    startingState: "open",
    openings: rule.periods.map((period) => onDate(period, date))
  };
}

export function resolveDatedWorkingHours(
  hours: WorkingHoursDto,
  { start, end, zone }: Interval
): DatedHoursReading[] {
  const first = clockDate(start);
  const endDate = clockDate(end);
  const last =
    first === endDate || occupiesEndDate(end, zone)
      ? endDate
      : adjacentDate(endDate, -1);
  const readings: DatedHoursReading[] = [];
  // A recorded overnight opening survives the next day's replacement or closure.
  let previous = hoursStartingOn(hours, adjacentDate(first, -1));
  for (let date = first; date <= last; date = adjacentDate(date, 1)) {
    const current = hoursStartingOn(hours, date);
    const continuing = previous.openings.filter(
      ({ end, kind }) => kind === "overnight" && end.date === date
    );
    readings.push({
      ...current,
      openings: [...continuing, ...current.openings]
    });
    previous = current;
  }
  return readings;
}

function weekdayClock(
  { date, clock }: LocalMinute,
  includeDate = false
): string {
  const day = includeDate
    ? formatShortItineraryDate(date)
    : formatItineraryWeekday(date).slice(0, 3);
  return `${day} ${clock}`;
}

function formatOpening(
  { start, end, lastAdmission, kind }: DatedOpening,
  includeDates: boolean
): string {
  const closing = kind === "until-midnight" ? "24:00" : end.clock;
  const span =
    kind === "all-day"
      ? "00-24"
      : kind === "overnight"
        ? `${weekdayClock(start, includeDates)} - ${weekdayClock(end, includeDates)}`
        : `${start.clock}-${closing}`;
  const admission =
    lastAdmission &&
    (kind === "overnight" ? weekdayClock(lastAdmission) : lastAdmission.clock);
  return admission ? `${span} (last admission ${admission})` : span;
}

export function formatDatedWorkingHours(
  hours: WorkingHoursDto,
  timing: Interval
): string {
  const readings = resolveDatedWorkingHours(hours, timing);
  const multipleDates = readings.length > 1;
  const shown = new Set<DatedOpening>();
  const lines: string[] = [];
  for (const { date, startingState, openings } of readings) {
    const dateLabel = formatShortHoursDate(date);
    let labelledSameDay = false;
    for (const opening of openings) {
      if (shown.has(opening)) continue;
      shown.add(opening);
      const text = formatOpening(opening, multipleDates);
      if (multipleDates && opening.kind !== "overnight" && !labelledSameDay) {
        lines.push(`${dateLabel} ${text}`);
        labelledSameDay = true;
      } else {
        lines.push(text);
      }
    }
    if (startingState === "closed" && !openings.length) {
      lines.push(multipleDates ? `${dateLabel} closed` : "Closed");
    }
    if (startingState === "unknown" || startingState === "unconfirmed") {
      if (openings.length)
        lines.push(`other openings on ${dateLabel} ${startingState}`);
      else if (multipleDates) lines.push(`${dateLabel} hours ${startingState}`);
      else
        lines.push(
          startingState === "unknown"
            ? "Hours unknown"
            : "Hours unconfirmed for this date"
        );
    }
  }
  return lines.join("; ");
}
