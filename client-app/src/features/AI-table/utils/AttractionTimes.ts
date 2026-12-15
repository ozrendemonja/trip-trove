import {
  durationLabel,
  isLocalClock,
  readPlannedMinutes
} from "../../my-trip/itineraryClocks";

export type AttractionTimeField = "working-hours" | "visit-time";

export interface AttractionTimeValues {
  workingHours?: string | null;
  visitTime?: string | null;
}

interface TimeSuggestion {
  label: string;
  value: string;
}

interface TimeInterpretation {
  suggestions: readonly TimeSuggestion[];
  value?: AttractionTimeValues;
}

const rangeSeparator = /\s*(?:[-\u2010-\u2015\u2212]|\bto\b)\s*/i;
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

export const formatAttractionTimePair = (
  workingHours: string,
  visitTime: string
): string => `${workingHours} \u00b7 ${visitTime}`;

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
  const complete = readWorkingHours(text);
  const compact = text.toLowerCase().replace(/\s+/g, "");
  const allDayPrefix =
    compact !== "2" &&
    ["open24hours", "24/7", "24hours"].some((value) =>
      value.startsWith(compact)
    );
  const ranges = complete
    ? [complete]
    : allDayPrefix
      ? [openAllDay]
      : completeWorkingHours(text, ranked);
  if (
    ranges.length ||
    /^[\d\s:./apm\u2010-\u2015\u2212-]+$/i.test(text.replace(/\bto\b/gi, "-"))
  ) {
    return {
      suggestions: ranges.map(suggestion),
      value: ranges.length === 1 ? { workingHours: ranges[0] } : undefined
    };
  }
  return { suggestions: [], value: { workingHours: text } };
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

function readVisitDuration(raw: string): string | undefined {
  const [first, last, ...rest] = raw
    .toLowerCase()
    .replace(/hours?|hrs?\.?|sat(?:a|i)?|\u010d/g, "h")
    .replace(/minutes?|minut[ai]|mins?\.?/g, "m")
    .split(rangeSeparator);
  if (rest.length) return;
  const sharedHours =
    last !== undefined &&
    /^\d+(?:[.,]\d+)?$/.test(first) &&
    /^\d+(?:[.,]\d+)?\s*h$/.test(last);
  const lower = durationMinutes(sharedHours ? `${first}h` : first);
  if (lower === undefined) return;
  if (last === undefined) return durationLabel(lower);
  const upper = durationMinutes(last);
  if (upper !== undefined && lower <= upper) {
    return `${durationLabel(lower)}-${durationLabel(upper)}`;
  }
}

function readCombinedTimes(text: string): AttractionTimeValues | undefined {
  let result: AttractionTimeValues | undefined;
  for (const { index, 0: separator } of text.matchAll(/[\s,;|\u00b7]+/g)) {
    const left = text.slice(0, index);
    const right = text.slice(index + separator.length);
    for (const [hours, duration] of [
      [left, right],
      [right, left]
    ]) {
      const workingHours = readWorkingHours(hours);
      if (!workingHours || readClockRange(duration)) continue;
      const visitTime = readVisitDuration(duration);
      if (!visitTime) continue;
      if (
        result &&
        (result.workingHours !== workingHours || result.visitTime !== visitTime)
      )
        return;
      result = { workingHours, visitTime };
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
      suggestions: field === "working-hours" ? hourExamples : durationExamples
    };
  }
  const pair = readCombinedTimes(text);
  if (pair) return { suggestions: [], value: pair };
  if (field === "working-hours") return interpretWorkingHours(text, ranked);
  const visitTime = readVisitDuration(text);
  return { suggestions: [], value: visitTime ? { visitTime } : undefined };
}
