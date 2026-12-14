import type { ItineraryTimingResponse } from "../../clients/manager";
import type {
  AddItemEdit,
  EntryEdit,
  TimingEdit
} from "./infra/ItinerarySchedulingApi";

export type TimingField = "start" | "end" | "length";

type ClockEdit =
  | { field: "start"; clock: string }
  | { field: "end"; clock: string; date: string }
  | { field: "length"; minutes: number };

export function clockEditInput(
  edit: EntryEdit | AddItemEdit
): ClockEdit | undefined {
  if ("startTime" in edit) return { field: "start", clock: edit.startTime };
  if ("endTime" in edit)
    return { field: "end", clock: edit.endTime, date: edit.endDate };
  if ("plannedMinutes" in edit)
    return { field: "length", minutes: edit.plannedMinutes };
}

const offsetPattern = /([+-]\d\d:\d\d(?::\d\d)?|Z)$/;
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const datedClockPattern = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/;

export const isLocalClock = (value: string): boolean =>
  clockPattern.test(value);

export const clockIncludesSeconds = (clock: string): boolean =>
  clock.split(":").length === 3;

export const startsWithClockDate = (text: string): boolean =>
  /^\d{4}-/.test(text.trimStart());

function normalizeEnteredClock(value: string): string | undefined {
  if (isLocalClock(value)) return value;
  const parts = /^(\d{1,2})[:.]?(\d{2})$/.exec(value);
  if (!parts) return;
  const clock = `${parts[1].padStart(2, "0")}:${parts[2]}`;
  return isLocalClock(clock) ? clock : undefined;
}

export const clockOffset = (clock: string): string =>
  clock.match(offsetPattern)?.[0] ?? "";

export const localClock = (dateTime: string): string =>
  dateTime.slice(11).replace(offsetPattern, "");

export const clockDate = (dateTime: string): string => dateTime.slice(0, 10);

export const utcOffsetLabel = (offset: string): string =>
  `UTC${offset === "Z" ? "+00:00" : offset}`;

interface DisplayClock {
  clock: string;
  date: string;
  offset?: string;
  title: string;
}

export function timelineClockLabels(
  { start, end, zone, repeatedStart, repeatedEnd }: ItineraryTimingResponse,
  arrivalZone = zone
): { start: DisplayClock; end: DisplayClock } {
  const startOffset = clockOffset(start);
  const endOffset = clockOffset(end);
  const label = (
    iso: string,
    localZone: string,
    offset: string,
    repeated?: boolean
  ): DisplayClock => ({
    clock: localClock(iso),
    date: iso.slice(0, 10),
    offset:
      startOffset !== endOffset || repeated
        ? utcOffsetLabel(offset)
        : undefined,
    title: `${iso} (${localZone})`
  });
  return {
    start: label(start, zone, startOffset, repeatedStart),
    end: label(end, arrivalZone, endOffset, repeatedEnd)
  };
}

export function clockInstant(dateTime: string): number {
  const offset = clockOffset(dateTime);
  // Some historic zone offsets have seconds, which Date.parse does not accept.
  return offset.length === 9
    ? Date.parse(dateTime.slice(0, -3)) -
        (offset.startsWith("-") ? -1 : 1) * Number(offset.slice(-2)) * 1000
    : Date.parse(dateTime);
}

export const elapsedMinutes = (from: string, to: string): number =>
  (clockInstant(to) - clockInstant(from)) / 60_000;

// A duration ending at the date boundary doesn't occupy the following day.
export function occupiesEndDate(end: string, timeZone: string): boolean {
  const date = new Intl.DateTimeFormat("en", { timeZone });
  const instant = clockInstant(end);
  return date.format(instant - 1) === date.format(instant);
}

export function readPlannedMinutes(
  text: string,
  minimum: number
): number | undefined {
  const value = text.trim();
  const minutes = Number(value);
  return /^\d+$/.test(value) && minutes >= minimum && minutes <= 2_147_483_647
    ? minutes
    : undefined;
}

export function freeTimeLabel(minutes: number): string {
  const wholeMinutes = Math.floor(minutes);
  if (wholeMinutes < 1) return "<1m free";
  return `${durationLabel(wholeMinutes)} free`;
}

export function durationLabel(wholeMinutes: number): string {
  const hours = Math.floor(wholeMinutes / 60);
  const remaining = wholeMinutes % 60;
  return hours
    ? `${hours}h${remaining ? ` ${remaining}m` : ""}`
    : `${remaining}m`;
}

export function parseTimingEdit(
  field: TimingField,
  text: string,
  displayedEndDate: string,
  minimumMinutes = 0
): TimingEdit | string {
  const value = text.trim();
  if (field === "length") {
    const minutes = readPlannedMinutes(value, minimumMinutes);
    return minutes !== undefined
      ? { plannedMinutes: minutes }
      : minimumMinutes === 0
        ? "Enter a planned length in whole minutes (0 for a brief stop)."
        : "Enter a positive planned length in whole minutes.";
  }
  if (field === "start") {
    const startTime = normalizeEnteredClock(value);
    return startTime ? { startTime } : "Enter a start clock in HH:mm format.";
  }

  const datedClock = value.match(datedClockPattern);
  const endTime = normalizeEnteredClock(datedClock?.[2] ?? value);
  return endTime
    ? { endTime, endDate: datedClock?.[1] ?? displayedEndDate }
    : "Enter an end clock as HH:mm, or YYYY-MM-DD HH:mm for another date.";
}
