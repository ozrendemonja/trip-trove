import type {
  ItineraryTimingResponse,
  WorkingHoursDto
} from "../../clients/manager";
import { adjacentDate } from "../AI-table/utils/WorkingHours";
import {
  clockDate,
  clockInstant,
  clockOffset,
  entryZone,
  localClock,
  utcOffsetLabel,
  type EntryZoneClock,
  type LocalMinute
} from "./itineraryClocks";
import { formatShortItineraryDate } from "./itineraryDateLabel";
import {
  resolveDatedWorkingHours,
  type DatedOpening
} from "./itineraryWorkingHours";

type Interval = Pick<ItineraryTimingResponse, "start" | "end" | "zone">;
type Span = { start: number; end: number };
type Opening = {
  possible: Span;
  certain?: Span;
  cutoff?: { minute: LocalMinute; instants: number[] };
};
type Gap = Span & { uncertain: boolean };
type Evidence = "certain" | "possible";
type VisitWindow = Span & { admitsAtStart: boolean };
type ResolvedInterval = Span & { timing: Interval; clock: EntryZoneClock };
type ZonedReading = Omit<
  ReturnType<typeof resolveDatedWorkingHours>[number],
  "openings"
> & {
  visit: Span;
  openings: Opening[];
  unknownDay: boolean;
};

export interface ScheduledHoursWarning {
  kind: "conflict" | "uncertain";
  reasons: string[];
  limits: string[];
}

const minuteMs = 60_000;

function openingInZone(
  { start, end, kind, lastAdmission }: DatedOpening,
  clock: EntryZoneClock
): Opening {
  const starts =
    kind === "all-day"
      ? [clock.startOfDate(start.date)]
      : clock.occurrences(start);
  const ends =
    kind === "all-day" ? [clock.startOfDate(end.date)] : clock.occurrences(end);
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

function admissionEnd({ cutoff }: Opening, evidence: Evidence): number {
  if (!cutoff) return Infinity;
  return evidence === "certain"
    ? (cutoff.instants[0] ?? -Infinity) + minuteMs
    : (cutoff.instants.at(-1) ?? Infinity) + minuteMs;
}

function savedInterval(timing: Interval): ResolvedInterval {
  const first = clockInstant(timing.start);
  const last = clockInstant(timing.end);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first)
    throw new Error("Invalid saved timing for the working-hours check.");
  return { start: first, end: last, timing, clock: entryZone(timing.zone) };
}

function* hoursInZone(
  hours: WorkingHoursDto,
  { start, end, timing, clock }: ResolvedInterval
): Iterable<ZonedReading> {
  for (const reading of resolveDatedWorkingHours(hours, timing)) {
    const { date, startingState } = reading;
    const visit = {
      start: Math.max(start, clock.startOfDate(date)),
      end: Math.min(end, clock.startOfDate(adjacentDate(date, 1)))
    };
    if (start !== end && visit.start >= visit.end) continue;

    yield {
      date,
      startingState,
      visit,
      openings: reading.openings.map((opening) =>
        openingInZone(opening, clock)
      ),
      unknownDay: startingState === "unknown" || startingState === "unconfirmed"
    };
  }
}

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
  const start = clock.localIso(gap.start);
  const from = clockLabel(start);
  const day = formatShortItineraryDate(date);
  if (gap.start === gap.end) return `at ${from} on ${day}`;
  const end = clock.localIso(gap.end);
  const to =
    clockDate(end) > date && clockLabel(end) === "00:00"
      ? "24:00"
      : clockLabel(end);
  const fromOffset = clockOffset(start);
  const toOffset = clockOffset(end);
  const range =
    fromOffset === toOffset
      ? `${from}-${to}`
      : `${from} ${utcOffsetLabel(fromOffset)} - ${to} ${utcOffsetLabel(toOffset)}`;
  return `on ${day}, ${range}`;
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
  for (const opening of openings) {
    const { possible, certain, cutoff } = opening;
    if (!contains(possible, start)) continue;
    const open = contains(certain, start);
    certainlyOpen ||= open;
    if (open && start < admissionEnd(opening, "certain")) return {};
    const latest = cutoff?.instants.at(-1);
    if (start < admissionEnd(opening, "possible")) couldAdmit = true;
    else if (
      cutoff &&
      latest !== undefined &&
      (!latestCutoff || latest > latestCutoff.instant)
    )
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

  const interval = savedInterval(timing);
  const { start, end, clock } = interval;
  const reasons: string[] = [];
  const limits: string[] = [];
  for (const {
    date,
    startingState,
    visit,
    openings,
    unknownDay
  } of hoursInZone(hours, interval)) {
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

function addVisitWindow(
  windows: VisitWindow[],
  visit: Span,
  opening: Opening,
  evidence: Evidence
): void {
  const span = opening[evidence];
  if (!span) return;
  const start = Math.max(span.start, visit.start);
  const end = Math.min(span.end, visit.end);
  if (start < end)
    windows.push({
      start,
      end,
      admitsAtStart: start < admissionEnd(opening, evidence)
    });
}

function canFitVisit(
  windows: VisitWindow[],
  duration: number,
  requiresAdmission = true
): boolean {
  let earliestArrival = Infinity;
  let end = -Infinity;
  // Keep the earliest admitting instant for each uninterrupted run of openings.
  for (const window of windows.toSorted((a, b) => a.start - b.start)) {
    if (window.start > end) earliestArrival = Infinity;
    if (window.admitsAtStart || !requiresAdmission)
      earliestArrival = Math.min(earliestArrival, window.start);
    end = Math.max(end, window.end);
    if (earliestArrival + duration <= end) return true;
  }
  return false;
}

function hostIntervalLabel(interval: ResolvedInterval): string {
  const { timing, clock } = interval;
  const firstDate = clockDate(timing.start);
  const lastDate = clockDate(timing.end);
  if (firstDate === lastDate) return spanLabel(interval, firstDate, clock);
  const from = `${formatShortItineraryDate(firstDate)} ${clockLabel(timing.start)}`;
  const to = `${formatShortItineraryDate(lastDate)} ${clockLabel(timing.end)}`;
  return `from ${from} to ${to}`;
}

export function checkGroupedHours(
  hours: WorkingHoursDto | undefined,
  timing: Interval,
  contributionMinutes: number
): ScheduledHoursWarning | undefined {
  if (!Number.isSafeInteger(contributionMinutes) || contributionMinutes < 0)
    throw new Error("Invalid saved grouped duration contribution.");
  const interval = savedInterval(timing);
  const duration = contributionMinutes * minuteMs;
  const stay = contributionMinutes
    ? `a ${contributionMinutes}-minute stay`
    : "a brief stop";
  if (duration > interval.end - interval.start)
    return {
      kind: "conflict",
      reasons: [
        `The host interval is too short for ${stay} ${hostIntervalLabel(interval)}.`
      ],
      limits: []
    };
  if (!hours || interval.start === interval.end)
    return checkScheduledHours(hours, timing);

  const certain: VisitWindow[] = [];
  const possible: VisitWindow[] = [];
  for (const { visit, openings, unknownDay } of hoursInZone(hours, interval)) {
    if (unknownDay) possible.push({ ...visit, admitsAtStart: true });
    for (const opening of openings) {
      addVisitWindow(certain, visit, opening, "certain");
      addVisitWindow(possible, visit, opening, "possible");
    }
  }

  if (canFitVisit(certain, duration)) return;
  const when = hostIntervalLabel(interval);
  if (canFitVisit(possible, duration))
    return {
      kind: "uncertain",
      reasons: [],
      limits: [`An admitting opening for ${stay} is unconfirmed ${when}.`]
    };

  const reasons: string[] = [];
  if (!possible.length)
    reasons.push(`Closed throughout the host interval ${when}.`);
  else {
    if (!canFitVisit(possible, duration, false))
      reasons.push(`No uninterrupted opening for ${stay} ${when}.`);
    if (!canFitVisit(possible, 0))
      reasons.push(
        `No opening admits visitors during the host interval ${when}.`
      );
    if (!reasons.length)
      reasons.push(
        `No possible start allows both admission and ${stay} ${when}.`
      );
  }
  return { kind: "conflict", reasons, limits: [] };
}
