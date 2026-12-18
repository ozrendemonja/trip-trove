import type { VisitDurationDto } from "../../../clients/manager";
import {
  durationLabel,
  isLocalClock,
  readPlannedMinutes
} from "../../my-trip/itineraryClocks";

export type AttractionTimeField = "working-hours" | "visit-time";

interface TimeSuggestion {
  label: string;
  value: string;
}

type TimeInterpretation =
  | { kind: "ready"; value: string }
  | { kind: "as-written"; value: string }
  | { kind: "suggestions"; suggestions: readonly TimeSuggestion[] }
  | { kind: "mixed"; activeValue: string }
  | { kind: "access-condition" }
  | { kind: "invalid" };

const rangeSeparator = /\s*(?:[-\u2010-\u2015\u2212]|\bto\b)\s*/i;
const accessCondition =
  /\b(?:appointments?|reservations?|advance booking|on request|(?:guided )?tours? only)\b/i;
const weekday =
  "(?:Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)s?";
const weekdays = `${weekday}(?:\\s*(?:[-\u2010-\u2015,]|\\bto\\b|\\band\\b)\\s*${weekday})*`;
const hoursByDay = new RegExp(`^${weekdays}(?:\\s+|:\\s*)(.+)$`, "i");
const hoursExcept = new RegExp(`^(.+)\\s+except\\s+${weekdays}$`, "i");
const closedDays = new RegExp(`^closed\\s+${weekdays}$`, "i");
const openAllDay = "Open 24 hours";
const hourExamples = [
  { label: "10.00 \u2013 17.00", value: "10:00\u201317:00" },
  { label: "8\u202fam\u20136:30\u202fpm", value: "08:00\u201318:30" },
  { label: openAllDay, value: openAllDay }
];
const durationExamples = [
  { label: "15 min", value: "15m" },
  { label: "30 min", value: "30m" },
  { label: "45 min", value: "45m" },
  { label: "1h", value: "1h" },
  { label: "1h 30m", value: "1h 30m" },
  { label: "2h", value: "2h" }
];
const typicalClosings = [
  "17:00",
  "18:00",
  "19:00",
  "20:00",
  "22:00",
  "23:00",
  "21:00"
];
const earlyClosings = ["00:00", "01:00", "02:00"];
const canExtendHour = (text: string): boolean => /^[012]$/.test(text);
const suggestion = (value: string): TimeSuggestion => ({ label: value, value });

function readClock(text: string): string | undefined {
  const match =
    /^(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(?:([ap])\.?\s*m\.?)?$/i.exec(text);
  if (!match) return;
  let hour = Number(match[1]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return;
    hour = (hour % 12) + (match[3].toLowerCase() === "p" ? 12 : 0);
  }
  const clock = `${String(hour).padStart(2, "0")}:${match[2] ?? "00"}`;
  return isLocalClock(clock) ? clock : undefined;
}

function readClockRange(
  text: string
): { start: string; end: string; partialEnd: boolean } | undefined {
  const [from, to, ...rest] = text.split(rangeSeparator);
  if (rest.length || !to) return;
  const start = readClock(from);
  const end = readClock(to);
  if (start && end) return { start, end, partialEnd: canExtendHour(to) };
}

function readWorkingHours(text: string): string | undefined {
  if (/^(?:24\s*\/\s*7|(?:open\s+)?24\s*(?:h|hours?))$/i.test(text))
    return openAllDay;
  const range = readClockRange(text);
  if (range && !range.partialEnd && range.start !== range.end)
    return `${range.start}\u2013${range.end}`;
}

function readOpeningPeriods(text: string): string | undefined {
  const parts = text.split(/\s*[,;\u00b7]\s*/);
  if (parts.length === 1) return readWorkingHours(text);
  const ranges = parts.map(readWorkingHours);
  if (ranges.every((range) => range && range !== openAllDay)) {
    return ranges.join(" \u00b7 ");
  }
}

function isLegacyWeekdayText(text: string): boolean {
  if (closedDays.test(text)) return true;
  const hours = hoursByDay.exec(text)?.[1] ?? hoursExcept.exec(text)?.[1];
  return hours !== undefined && !!readOpeningPeriods(hours.trim());
}

export function rankWorkingHours(
  hours: readonly (string | undefined)[]
): string[] {
  const counts = new Map<string, number>();
  for (const raw of hours) {
    const range = raw && readWorkingHours(raw.trim());
    if (range && range !== openAllDay)
      counts.set(range, (counts.get(range) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([range]) => range);
}

function clockPrefix(text: string): string | undefined {
  const match = /^(\d{1,2})\s*[:.]\s*([0-5]?)$/.exec(text);
  if (match && readClock(match[1])) {
    return `${match[1].padStart(2, "0")}:${match[2]}`;
  }
}

function completeWorkingHours(
  text: string,
  ranked: readonly string[]
): string[] {
  const [from, to, ...rest] = text.split(rangeSeparator);
  if (rest.length) return [];
  const leadingHour = to === undefined && canExtendHour(from);
  const start = leadingHour
    ? ["09:00", "10:00", "20:00"][Number(from)]
    : (readClock(from) ?? clockPrefix(from)?.padEnd(5, "0"));
  if (!start) return [];
  const startPrefix = leadingHour ? from : (clockPrefix(from) ?? start);
  const endPrefix = !to || canExtendHour(to) ? (to ?? "") : clockPrefix(to);
  if (endPrefix === undefined) return [];

  const endings = endPrefix.includes(":")
    ? (endPrefix.endsWith(":") ? ["00", "30", "15"] : ["0", "5"]).map(
        (ending) => endPrefix + ending
      )
    : [...typicalClosings.filter((end) => end > start), ...earlyClosings];
  const defaults = endings
    .filter((end) => end !== start && isLocalClock(end))
    .map((end) => `${start}\u2013${end}`);
  return [...new Set([...ranked, ...defaults])]
    .filter((range) => {
      const [opening, closing] = range.split("\u2013");
      return opening.startsWith(startPrefix) && closing.startsWith(endPrefix);
    })
    .slice(0, 3);
}

function interpretWorkingHours(
  text: string,
  ranked: readonly string[]
): TimeInterpretation {
  const compact = text.toLowerCase().replace(/\s+/g, "");
  const allDayPrefix =
    compact !== "2" &&
    ["open24hours", "24/7", "24hours"].some((value) =>
      value.startsWith(compact)
    );
  const ranges = allDayPrefix
    ? [openAllDay]
    : completeWorkingHours(text, ranked);
  return ranges.length
    ? { kind: "suggestions", suggestions: ranges.map(suggestion) }
    : { kind: "invalid" };
}

function durationMinutes(text: string): number | undefined {
  const clock = /^(\d+):([0-5]\d)$/.exec(text);
  if (clock) {
    return readPlannedMinutes(
      String(Number(clock[1]) * 60 + Number(clock[2])),
      0
    );
  }
  const units = /^(?:(\d+)(?:[.,](\d+))?\s*h\s*)?(?:(\d+)\s*m?)?$/.exec(text);
  if (!units || (!units[1] && !units[3])) return;

  const fraction = (units[2] ?? "").replace(/0+$/, "");
  // Only multiples of five hundredths of an hour are whole minutes.
  if (fraction.length > 2) return;
  const minutes =
    Number(units[1] ?? 0) * 60 +
    (Number(fraction) * 60) / 10 ** fraction.length +
    Number(units[3] ?? 0);
  return readPlannedMinutes(String(minutes), 0);
}

function durationNotation(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/hours?|hrs?\.?|sat(?:a|i)?|\u010d/g, "h")
    .replace(/minutes?|minut[ai]|mins?\.?/g, "m");
}

function readVisitDuration(text: string): VisitDurationDto | undefined {
  const [first, last, ...rest] = text.split(rangeSeparator);
  if (rest.length || (last !== undefined && !/[hm]/.test(text))) return;
  const sharedHours =
    last !== undefined &&
    /^\d+(?:[.,]\d+)?$/.test(first) &&
    /^\d+(?:[.,]\d+)?\s*h$/.test(last);
  const lower = durationMinutes(sharedHours ? `${first}h` : first);
  if (lower === undefined) return;
  const upper = last === undefined ? lower : durationMinutes(last);
  if (upper !== undefined && lower <= upper) {
    return { minMinutes: lower, maxMinutes: upper };
  }
}

export function parseVisitDuration(raw: string): VisitDurationDto | undefined {
  return readVisitDuration(durationNotation(raw.trim()));
}

export function formatVisitDuration(duration?: VisitDurationDto | null): string {
  if (!duration) return "";
  const { minMinutes, maxMinutes } = duration;
  const minimum = durationLabel(minMinutes);
  return minMinutes === maxMinutes
    ? minimum
    : `${minimum}-${durationLabel(maxMinutes)}`;
}

export function sameVisitDuration(
  first?: VisitDurationDto | null,
  second?: VisitDurationDto | null
): boolean {
  return (
    first?.minMinutes === second?.minMinutes &&
    first?.maxMinutes === second?.maxMinutes
  );
}

function readCombinedTimes(
  text: string
): { workingHours: string; duration: string } | undefined {
  let result: { workingHours: string; duration: string } | undefined;
  for (const { index, 0: separator } of text.matchAll(/[\s,;|\u00b7]+/g)) {
    const left = text.slice(0, index);
    const right = text.slice(index + separator.length);
    for (const [hours, duration] of [
      [left, right],
      [right, left]
    ]) {
      const workingHours = readOpeningPeriods(hours);
      const notation = durationNotation(duration);
      if (!workingHours || !/[hm]/.test(notation)) continue;
      const durationText = formatVisitDuration(readVisitDuration(notation));
      if (!durationText) continue;
      if (
        result &&
        (result.workingHours !== workingHours || result.duration !== durationText)
      )
        return;
      result = { workingHours, duration: durationText };
    }
  }
  return result;
}

export function interpretAttractionTime(
  field: AttractionTimeField,
  raw: string,
  ranked: readonly string[]
): TimeInterpretation {
  const text = raw.trim();
  if (!text) {
    return {
      kind: "suggestions",
      suggestions: field === "working-hours" ? hourExamples : durationExamples
    };
  }
  if (accessCondition.test(text)) return { kind: "access-condition" };
  const value =
    field === "working-hours"
      ? readOpeningPeriods(text)
      : formatVisitDuration(parseVisitDuration(text));
  if (value) return { kind: "ready", value };
  const pair = readCombinedTimes(text);
  if (pair) {
    return {
      kind: "mixed",
      activeValue:
        field === "working-hours" ? pair.workingHours : pair.duration
    };
  }
  if (field === "working-hours" && isLegacyWeekdayText(text)) {
    return { kind: "as-written", value: text };
  }
  return field === "working-hours"
    ? interpretWorkingHours(text, ranked)
    : { kind: "invalid" };
}
