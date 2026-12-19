import type {
  ItineraryTimingResponse,
  OpeningPeriodDto,
  WorkingHoursDto
} from "../../clients/manager";
import {
  formatShortHoursDate,
  ruleStartingOn
} from "../AI-table/utils/WorkingHours";
import {
  clockDate,
  entryZone,
  occupiesEndDate,
  type LocalMinute
} from "./itineraryClocks";
import {
  formatItineraryWeekday,
  formatShortItineraryDate
} from "./itineraryDateLabel";

type Interval = Pick<ItineraryTimingResponse, "start" | "end" | "zone">;

export interface DatedOpening {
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

export interface DatedHoursCopy {
  prefix: string;
  dateLabel: (date: string) => string;
  overnightDay: (date: string, includeDates: boolean) => string;
  lastAdmission: string;
  closedLine: string;
  closedOn: (label: string) => string;
  uncertain: Record<
    "unknown" | "unconfirmed",
    {
      single: string;
      dated: (label: string) => string;
      otherOpenings: (label: string) => string;
    }
  >;
}

const timelineCopy: DatedHoursCopy = {
  prefix: "",
  dateLabel: formatShortHoursDate,
  overnightDay: (date, includeDates) =>
    includeDates
      ? formatShortItineraryDate(date)
      : formatItineraryWeekday(date).slice(0, 3),
  lastAdmission: "last admission",
  closedLine: "Closed",
  closedOn: (label) => `${label} closed`,
  uncertain: {
    unknown: {
      single: "Hours unknown",
      dated: (label) => `${label} hours unknown`,
      otherOpenings: (label) => `other openings on ${label} unknown`
    },
    unconfirmed: {
      single: "Hours unconfirmed for this date",
      dated: (label) => `${label} hours unconfirmed`,
      otherOpenings: (label) => `other openings on ${label} unconfirmed`
    }
  }
};

export function adjacentDate(date: string, offset: number): string {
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
  const clock = entryZone(zone);
  // A recorded overnight opening survives the next day's replacement or closure.
  let previous = hoursStartingOn(hours, adjacentDate(first, -1));
  for (let date = first; date <= last; date = adjacentDate(date, 1)) {
    const current = hoursStartingOn(hours, date);
    // An ambiguous midnight closing can leave coverage unresolved on the next date.
    const continuing = previous.openings.filter(
      ({ end, kind }) =>
        end.date === date &&
        (kind === "overnight" ||
          (kind === "until-midnight" && clock.occurrences(end).length !== 1))
    );
    readings.push({
      ...current,
      openings: [...continuing, ...current.openings]
    });
    previous = current;
  }
  return readings;
}

function formatOpening(
  { start, end, lastAdmission, kind }: DatedOpening,
  showWeekdays: boolean,
  includeDates: boolean,
  copy: DatedHoursCopy
): string {
  const weekdayClock = ({ date, clock }: LocalMinute, full: boolean): string =>
    `${copy.overnightDay(date, full)} ${clock}`;
  const closing = kind === "until-midnight" ? "24:00" : end.clock;
  const span =
    kind === "all-day"
      ? "00-24"
      : showWeekdays
        ? `${weekdayClock(start, includeDates)} - ${weekdayClock(end, includeDates)}`
        : `${start.clock}-${closing}`;
  const admission =
    lastAdmission &&
    (showWeekdays
      ? weekdayClock(lastAdmission, false)
      : lastAdmission.clock);
  return admission ? `${span} (${copy.lastAdmission} ${admission})` : span;
}

export function formatDatedWorkingHours(
  hours: WorkingHoursDto,
  timing: Interval,
  copy = timelineCopy
): string {
  const readings = resolveDatedWorkingHours(hours, timing);
  const multipleDates = readings.length > 1;
  const shown = new Set<DatedOpening>();
  const lines: string[] = [];
  for (const { date, startingState, openings } of readings) {
    const dateLabel = copy.dateLabel(date);
    let labelledSameDay = false;
    for (const opening of openings) {
      if (shown.has(opening)) continue;
      shown.add(opening);
      const showWeekdays =
        opening.kind === "overnight" || opening.start.date !== date;
      const text = formatOpening(opening, showWeekdays, multipleDates, copy);
      if (multipleDates && !showWeekdays && !labelledSameDay) {
        lines.push(`${dateLabel} ${text}`);
        labelledSameDay = true;
      } else {
        lines.push(text);
      }
    }
    if (startingState === "closed" && !openings.length) {
      if (!multipleDates) return copy.closedLine;
      lines.push(copy.closedOn(dateLabel));
    }
    if (startingState === "unknown" || startingState === "unconfirmed") {
      const wording = copy.uncertain[startingState];
      if (openings.length) lines.push(wording.otherOpenings(dateLabel));
      else if (multipleDates) lines.push(wording.dated(dateLabel));
      else lines.push(wording.single);
    }
  }
  return `${copy.prefix}${lines.join("; ")}`;
}
