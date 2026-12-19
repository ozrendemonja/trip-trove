import type {
  ItineraryTimingResponse,
  WorkingHoursDto
} from "../../clients/manager";
import { clockDate, clockInstant, localClock } from "./itineraryClocks";
import { formatShortItineraryDate } from "./itineraryDateLabel";
import {
  adjacentDate,
  resolveDatedWorkingHours,
  type DatedOpening,
  type LocalMinute
} from "./itineraryWorkingHours";

type Interval = Pick<ItineraryTimingResponse, "start" | "end" | "zone">;
type Span = { start: number; end: number };
type Opening = {
  possible: Span;
  certain?: Span;
  cutoff?: { minute: LocalMinute; instants: number[] };
};
type Gap = Span & { uncertain: boolean };

interface EntryZoneClock {
  occurrences: (minute: LocalMinute) => number[];
  startOfDate: (date: string) => number;
  localIso: (instant: number) => string;
}

export interface ScheduledHoursWarning {
  kind: "conflict" | "uncertain";
  reasons: string[];
  limits: string[];
}

const dayMs = 86_400_000;
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function entryZone(zone: string): EntryZoneClock {
  const formatter =
    offsetFormatters.get(zone) ??
    new Intl.DateTimeFormat("en", {
      timeZone: zone,
      timeZoneName: "longOffset"
    });
  offsetFormatters.set(zone, formatter);
  const offsetAt = (instant: number): number => {
    const offset = formatter
      .formatToParts(instant)
      .find(({ type }) => type === "timeZoneName")?.value;
    if (!offset) throw new Error(`Missing UTC offset for ${zone}.`);
    return -clockInstant(`1970-01-01T00:00${offset.slice(3) || "Z"}`);
  };
  const candidates = (wall: number): number[] =>
    [
      ...new Set(
        [wall - dayMs, wall, wall + dayMs].map(
          (probe) => wall - offsetAt(probe)
        )
      )
    ].sort((a, b) => a - b);
  const wallInstant = (instant: number): number => instant + offsetAt(instant);
  const occurrences = ({ date, clock }: LocalMinute): number[] => {
    const wall = Date.parse(`${date}T${clock}Z`);
    return candidates(wall).filter((instant) => wallInstant(instant) === wall);
  };
  const startOfDate = (date: string): number => {
    const wall = Date.parse(`${date}T00:00Z`);
    const probes = candidates(wall);
    const exact = probes.find((instant) => wallInstant(instant) === wall);
    if (exact !== undefined) return exact;

    // Midnight can be skipped. Use the first actual instant of the date.
    let before = probes[0];
    let after = probes[probes.length - 1];
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (wallInstant(middle) < wall) before = middle;
      else after = middle;
    }
    return after;
  };
  const localIso = (instant: number): string =>
    new Date(wallInstant(instant)).toISOString();
  return { occurrences, startOfDate, localIso };
}

function openingInZone(
  { start, end, kind, lastAdmission }: DatedOpening,
  clock: EntryZoneClock
): Opening {
  const starts =
    kind === "all-day"
      ? [clock.startOfDate(start.date)]
      : clock.occurrences(start);
  const ends =
    end.clock === "00:00"
      ? [clock.startOfDate(end.date)]
      : clock.occurrences(end);
  const firstStart = starts[0];
  const lastStart = starts.at(-1);
  const firstEnd = ends[0];
  const lastEnd = ends.at(-1);
  return {
    possible: {
      start: firstStart ?? clock.startOfDate(start.date),
      end: lastEnd ?? clock.startOfDate(adjacentDate(end.date, 1))
    },
    certain:
      lastStart !== undefined && firstEnd !== undefined
        ? { start: lastStart, end: firstEnd }
        : undefined,
    cutoff: lastAdmission
      ? { minute: lastAdmission, instants: clock.occurrences(lastAdmission) }
      : undefined
  };
}

const contains = (span: Span | undefined, instant: number): boolean =>
  span !== undefined && span.start <= instant && instant < span.end;

function coverageGaps(
  visit: Span,
  openings: readonly Opening[],
  unknownDay: boolean
): Gap[] {
  const boundaries = new Set([visit.start, visit.end]);
  for (const { possible, certain } of openings) {
    for (const boundary of [
      possible.start,
      possible.end,
      certain?.start,
      certain?.end
    ]) {
      if (
        boundary !== undefined &&
        visit.start < boundary &&
        boundary < visit.end
      )
        boundaries.add(boundary);
    }
  }
  const ordered = [...boundaries].sort((a, b) => a - b);
  const slices =
    visit.start === visit.end
      ? [visit]
      : ordered
          .slice(0, -1)
          .map((start, index) => ({ start, end: ordered[index + 1] }));
  const gaps: Gap[] = [];
  for (const { start, end } of slices) {
    if (openings.some(({ certain }) => contains(certain, start))) continue;
    const uncertain =
      unknownDay || openings.some(({ possible }) => contains(possible, start));
    const previous = gaps.at(-1);
    if (previous?.end === start && previous.uncertain === uncertain)
      previous.end = end;
    else gaps.push({ start, end, uncertain });
  }
  return gaps;
}

function clockLabel(iso: string): string {
  const local = localClock(iso).replace(/\.0+$/, "");
  return local.endsWith(":00") && local.length > 5 ? local.slice(0, 5) : local;
}

function spanLabel(gap: Span, date: string, clock: EntryZoneClock): string {
  const from = clockLabel(clock.localIso(gap.start));
  const day = formatShortItineraryDate(date);
  if (gap.start === gap.end) return `at ${from} on ${day}`;
  const end = clock.localIso(gap.end);
  const to =
    clockDate(end) > date && clockLabel(end) === "00:00"
      ? "24:00"
      : clockLabel(end);
  return `on ${day}, ${from}-${to}`;
}

function admissionAt(
  openings: readonly Opening[],
  start: number,
  arrival: string,
  unknownDay: boolean
): { reason?: string; limit?: string } {
  let couldAdmit = unknownDay;
  let certainlyOpen = false;
  let latestCutoff: { instant: number; minute: LocalMinute } | undefined;
  for (const { possible, certain, cutoff } of openings) {
    if (!contains(possible, start)) continue;
    const open = contains(certain, start);
    certainlyOpen ||= open;
    const earliest = cutoff?.instants[0];
    const latest = cutoff?.instants.at(-1);
    if (
      open &&
      (!cutoff || (earliest !== undefined && start < earliest + 60_000))
    )
      return {};
    if (latest === undefined || start < latest + 60_000) couldAdmit = true;
    else if (cutoff && (!latestCutoff || latest > latestCutoff.instant))
      latestCutoff = { instant: latest, minute: cutoff.minute };
  }

  const date = clockDate(arrival);
  const time = clockLabel(arrival);
  const arrivalLabel = `${time} on ${formatShortItineraryDate(date)}`;
  if (couldAdmit)
    return certainlyOpen
      ? { limit: `Last admission cannot be verified for ${arrivalLabel}.` }
      : {};
  if (!latestCutoff) return {}; // No potentially active opening; coverage reports closure.
  if (!certainlyOpen)
    return { reason: `Entry is not possible at ${arrivalLabel}.` };

  const { minute } = latestCutoff;
  const cutoffLabel =
    minute.date === date
      ? minute.clock
      : `${formatShortItineraryDate(minute.date)} ${minute.clock}`;
  return { reason: `Last admission ${cutoffLabel}. Planned start ${time}.` };
}

export function checkScheduledHours(
  hours: WorkingHoursDto | undefined,
  timing: Interval
): ScheduledHoursWarning | undefined {
  const firstDate = clockDate(timing.start);
  if (!hours) {
    return {
      kind: "uncertain",
      reasons: [],
      limits: [
        `Working hours not recorded for ${formatShortItineraryDate(firstDate)}.`
      ]
    };
  }

  const start = clockInstant(timing.start);
  const end = clockInstant(timing.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    throw new Error("Invalid saved timing for the working-hours check.");
  const clock = entryZone(timing.zone);
  const reasons: string[] = [];
  const limits: string[] = [];
  for (const reading of resolveDatedWorkingHours(hours, timing)) {
    const { date, startingState } = reading;
    const visit = {
      start: Math.max(start, clock.startOfDate(date)),
      end: Math.min(end, clock.startOfDate(adjacentDate(date, 1)))
    };
    if (start !== end && visit.start >= visit.end) continue;

    const openings = reading.openings.map((opening) =>
      openingInZone(opening, clock)
    );
    const unknownDay =
      startingState === "unknown" || startingState === "unconfirmed";
    if (date === firstDate) {
      const { reason, limit } = admissionAt(
        openings,
        start,
        timing.start,
        unknownDay
      );
      if (reason) reasons.push(reason);
      if (limit) limits.push(limit);
    }
    for (const gap of coverageGaps(visit, openings, unknownDay)) {
      const label = spanLabel(gap, date, clock);
      if (gap.uncertain)
        limits.push(
          `Working hours ${unknownDay ? startingState : "uncertain"} ${label}.`
        );
      else if (startingState === "closed" && openings.length === 0)
        reasons.push(`Closed on ${formatShortItineraryDate(date)}.`);
      else if (
        gap.end === end &&
        date === clockDate(timing.end) &&
        openings.some(
          ({ certain, possible }) =>
            certain?.end === gap.start &&
            certain.start < gap.start &&
            possible.end === gap.start
        ) &&
        gap.start > start
      )
        reasons.push(
          `Closes at ${clockLabel(clock.localIso(gap.start))}. Planned end ${clockLabel(timing.end)}.`
        );
      else reasons.push(`Closed ${label}.`);
    }
  }
  if (reasons.length) return { kind: "conflict", reasons, limits };
  if (limits.length) return { kind: "uncertain", reasons, limits };
}
