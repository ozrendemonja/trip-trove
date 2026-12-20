import type {
  OpeningPeriodDto,
  WorkingDayDto,
  WorkingHoursDto
} from "../../../clients/manager";

export const weekdays = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY"
] as const;
export type Weekday = (typeof weekdays)[number];
export type WorkingWeek = WorkingHoursDto["week"];
export type DatedHours = Pick<WorkingHoursDto, "season" | "exceptions">;

interface Parsed<T> {
  value: T;
  rest: string;
}

interface WeekRule {
  days: readonly Weekday[];
  priority: 0 | 1 | 2;
  day: WorkingDayDto;
}

const closed: WorkingDayDto = { state: "CLOSED" };
const unknown: WorkingDayDto = { state: "UNKNOWN" };
export const unknownWeek: WorkingWeek = Object.fromEntries(
  weekdays.map((day) => [day, unknown])
);
const clock = String.raw`\d{1,2}(?:\s*[:.]\s*\d{2}\s*h?|\s*h\s*\d{2}|\s*h)?(?:\s*[ap]\.?\s*m\.?)?`;
const timeRange = new RegExp(
  `^(?:from\\s+)?(${clock})\\s*(?:-|\\bto\\b)\\s*(${clock})`,
  "i"
);
const cutoff = new RegExp(`^@\\s*(${clock})`, "i");
const allDay = /^(?:24\s*\/\s*7|(?:open\s+)?24\s*(?:hours?|h))\b/i;
const dayName =
  "(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?\\b";
const dayRange = `${dayName}(?:\\s*(?:-|\\bto\\b)\\s*${dayName})?`;
const daySelection = new RegExp(
  `^${dayRange}(?:\\s*(?:,|\\band\\b)\\s*${dayRange})*`,
  "i"
);
const periodSeparator = /^(?:[,;/\u00b7]|\band\b|\bi\b)\s*/i;
const ruleSeparator = /^(?:[,;]|\band\b)\s*/i;
const dailyPrefix = /^(?:daily|every day)\b\s*/i;
const dayState = /^(closed|unknown)\b\s*/i;
const exceptPrefix = /^except\s+/i;
const daySeparator = /^(?::|-)\s*/;
const dayMinutes = 24 * 60;

export function readHoursClock(text: string): string | undefined {
  const match =
    /^(\d{1,2})(?:\s*[:.]\s*(\d{2})\s*h?|\s*h\s*(\d{2})|\s*h)?\s*(?:([ap])\.?\s*m\.?)?$/i.exec(
      text
    );
  if (!match) return;
  let hour = Number(match[1]);
  const minutes = match[2] ?? match[3] ?? "00";
  const half = match[4]?.toLowerCase();
  if (half) {
    if (
      hour >= 24 ||
      (hour > 12 && half === "a") ||
      (hour === 0 && half === "p")
    )
      return;
    if (hour > 0 && hour <= 12) hour = (hour % 12) + (half === "p" ? 12 : 0);
  }
  if (Number(minutes) > 59 || hour > 24 || (hour === 24 && minutes !== "00"))
    return;
  return `${String(hour).padStart(2, "0")}:${minutes}`;
}

function minutesAt(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export type OpeningPeriodIssue =
  | { field: "opens"; code: "opening-clock" }
  | { field: "closes"; code: "closing-clock" | "equal-clocks" }
  | { field: "lastAdmission"; code: "admission-clock" | "admission-range" };

export function validateOpeningPeriod(
  draft: OpeningPeriodDto
): { period: OpeningPeriodDto } | OpeningPeriodIssue {
  let period: OpeningPeriodDto = { span: "00-24" };
  let start = 0;
  let end = dayMinutes;
  if (!draft.span) {
    const opens = readHoursClock(draft.opens?.trim() ?? "");
    if (!opens || opens === "24:00") {
      return { field: "opens", code: "opening-clock" };
    }
    const closes = readHoursClock(draft.closes?.trim() ?? "");
    if (!closes) return { field: "closes", code: "closing-clock" };
    if (opens === closes) {
      return { field: "closes", code: "equal-clocks" };
    }
    start = minutesAt(opens);
    end = minutesAt(closes);
    if (end < start) end += dayMinutes;
    if (start !== 0 || end !== dayMinutes) {
      period = { opens, closes: closes === "00:00" ? "24:00" : closes };
    }
  }
  const admission = draft.lastAdmission?.trim();
  if (admission) {
    const lastAdmission = readHoursClock(admission);
    if (!lastAdmission || lastAdmission === "24:00") {
      return { field: "lastAdmission", code: "admission-clock" };
    }
    let minute = minutesAt(lastAdmission);
    if (end > dayMinutes && minute < start) minute += dayMinutes;
    if (minute < start || minute >= end) {
      return { field: "lastAdmission", code: "admission-range" };
    }
    period = { ...period, lastAdmission };
  }
  return { period };
}

function readPeriod(text: string): Parsed<OpeningPeriodDto> | undefined {
  const whole = allDay.exec(text);
  const range = whole ? undefined : timeRange.exec(text);
  const matched = whole ?? range;
  if (!matched || (range && /^[012]$/.test(range[2].trim()))) return;
  const rest = text.slice(matched[0].length).trimStart();
  const admission = cutoff.exec(rest);
  const result = validateOpeningPeriod({
    ...(range ? { opens: range[1], closes: range[2] } : { span: "00-24" }),
    lastAdmission: admission?.[1]
  });
  if ("period" in result) {
    return {
      value: result.period,
      rest: admission ? rest.slice(admission[0].length).trimStart() : rest
    };
  }
}

function periodKey(period: OpeningPeriodDto): string {
  return `${period.opens ?? ""}/${period.closes ?? ""}/${period.lastAdmission ?? ""}`;
}

function sortedPeriods(
  periods: readonly OpeningPeriodDto[]
): OpeningPeriodDto[] {
  return [...new Map(periods.map((period) => [periodKey(period), period]))]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([, period]) => period);
}

function readPeriods(text: string): Parsed<WorkingDayDto> | undefined {
  const first = readPeriod(text);
  if (!first) return;
  const periods = [first.value];
  let { rest } = first;
  for (
    let separator = periodSeparator.exec(rest);
    separator;
    separator = periodSeparator.exec(rest)
  ) {
    const next = readPeriod(rest.slice(separator[0].length));
    if (!next) break;
    periods.push(next.value);
    rest = next.rest;
  }
  return { value: { periods: sortedPeriods(periods) }, rest };
}

function readDays(text: string): Parsed<Weekday[]> | undefined {
  const match = daySelection.exec(text);
  if (!match) return;
  const dayIndex = (day: string): number =>
    weekdays.findIndex((key) => key.startsWith(day.slice(0, 3).toUpperCase()));
  const days = new Set<Weekday>();
  for (const range of match[0].split(/\s*(?:,|\band\b)\s*/i)) {
    const [from, to = from] = range.split(/\s*(?:-|\bto\b)\s*/i);
    const start = dayIndex(from);
    const end = dayIndex(to);
    if (start === -1 || end === -1) return;
    for (
      let offset = 0;
      offset <= (end - start + weekdays.length) % weekdays.length;
      offset++
    ) {
      days.add(weekdays[(start + offset) % weekdays.length]);
    }
  }
  return { value: [...days], rest: text.slice(match[0].length).trimStart() };
}

function weekdayRule(days: readonly Weekday[], day: WorkingDayDto): WeekRule {
  return { days, priority: days.length === 1 ? 2 : 1, day };
}

function readRule(text: string): Parsed<WeekRule[]> | undefined {
  const daily = dailyPrefix.exec(text);
  const selected = daily ? undefined : readDays(text);
  const body = daily
    ? text.slice(daily[0].length).replace(daySeparator, "")
    : (selected?.rest.replace(daySeparator, "") ?? text);
  const state = dayState.exec(body);
  if (state) {
    const day = state[1].toLowerCase() === "closed" ? closed : unknown;
    const afterState = body.slice(state[0].length);
    if (selected)
      return { value: [weekdayRule(selected.value, day)], rest: afterState };
    if (daily)
      return {
        value: [{ days: weekdays, priority: 0, day }],
        rest: afterState
      };
    const afterDays = readDays(afterState);
    if (afterDays)
      return {
        value: [weekdayRule(afterDays.value, day)],
        rest: afterDays.rest
      };
    return;
  }

  const openings = readPeriods(body);
  if (!openings) return;
  if (selected)
    return {
      value: [weekdayRule(selected.value, openings.value)],
      rest: openings.rest
    };

  const value: WeekRule[] = [
    { days: weekdays, priority: 0, day: openings.value }
  ];
  const except = exceptPrefix.exec(openings.rest);
  if (!except) return { value, rest: openings.rest };
  const exceptions = readDays(openings.rest.slice(except[0].length));
  if (exceptions) {
    return {
      value: [...value, weekdayRule(exceptions.value, closed)],
      rest: exceptions.rest
    };
  }
}

export function parseWorkingWeek(raw: string): WorkingWeek | undefined {
  let text = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-");
  const rules = [0, 1, 2].map(() => new Map<Weekday, WorkingDayDto>());
  let hasWeekdayOpenings = false;
  while (true) {
    const parsed = readRule(text);
    if (!parsed) return;
    for (const { days, priority, day } of parsed.value) {
      hasWeekdayOpenings ||= priority > 0 && !!day.periods;
      for (const key of days) {
        const previous = rules[priority].get(key);
        if (previous && formatDayRule(previous) !== formatDayRule(day)) return;
        rules[priority].set(key, day);
      }
    }
    if (!parsed.rest) break;
    const separator = ruleSeparator.exec(parsed.rest);
    if (!separator) return;
    text = parsed.rest.slice(separator[0].length);
  }
  return Object.fromEntries(
    weekdays.map((day) => [
      day,
      rules[2].get(day) ??
        rules[1].get(day) ??
        rules[0].get(day) ??
        (hasWeekdayOpenings ? closed : unknown)
    ])
  );
}

function formatPeriod(period: OpeningPeriodDto): string {
  const { span, opens, closes, lastAdmission } = period;
  if (!span && (!opens || !closes)) {
    throw new Error("A saved opening period is missing its clocks.");
  }
  const hours = span ? "Open 24 hours" : `${opens}\u2013${closes}`;
  return lastAdmission ? `${hours} @${lastAdmission}` : hours;
}

export function formatDayRule(day: WorkingDayDto): string {
  if (day.state === "CLOSED") return "Closed";
  if (day.state === "UNKNOWN") return "Unknown";
  if (!day.periods?.length) throw new Error("A saved open day has no periods.");
  return sortedPeriods(day.periods).map(formatPeriod).join(" \u00b7 ");
}

export function weekdayName(day: Weekday): string {
  return day[0] + day.slice(1).toLowerCase();
}

export function formatWeekdays(days: readonly Weekday[]): string {
  if (days.length === weekdays.length) return "Every day";
  const shortDay = (day: Weekday): string => weekdayName(day).slice(0, 3);
  const ranges: string[] = [];
  let first = 0;
  for (let last = 0; last < days.length; last++) {
    if (weekdays.indexOf(days[last + 1]) === weekdays.indexOf(days[last]) + 1)
      continue;
    ranges.push(
      first === last
        ? shortDay(days[first])
        : `${shortDay(days[first])}-${shortDay(days[last])}`
    );
    first = last + 1;
  }
  return ranges.join(", ");
}

export interface WorkingWeekGroup {
  days: Weekday[];
  hours: string;
}

function groupWeekdays(
  describe: (day: Weekday) => { hours: string; key?: string }
): WorkingWeekGroup[] {
  const groups = new Map<string, WorkingWeekGroup>();
  for (const day of weekdays) {
    const { hours, key = hours } = describe(day);
    const group = groups.get(key) ?? { days: [], hours };
    group.days.push(day);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export type WorkingDayIssue =
  { code: "missing-opening" } | (OpeningPeriodIssue & { opening: number });

export type WorkingWeekIssue = WorkingDayIssue & { weekday: Weekday };

export function validateWorkingDay(
  day: WorkingDayDto
): { day: WorkingDayDto } | WorkingDayIssue {
  if (day.state) return { day };
  if (!day.periods?.length) return { code: "missing-opening" };
  const periods: OpeningPeriodDto[] = [];
  for (const [index, period] of day.periods.entries()) {
    const result = validateOpeningPeriod(period);
    if ("code" in result) return { ...result, opening: index };
    periods.push(result.period);
  }
  return { day: { periods: sortedPeriods(periods) } };
}

export function isHoursDate(date: string): boolean {
  if (!/^(?:199\d|20\d{2})-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return (
    Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

const hoursDateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC"
});

const shortHoursDateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC"
});

export function formatHoursDate(date: string): string {
  return hoursDateLabel.format(new Date(date));
}

export function formatShortHoursDate(date: string): string {
  return shortHoursDateLabel.format(new Date(date));
}

export function describeDatedRules({ season, exceptions }: DatedHours): string {
  const dates = Object.keys(exceptions).sort().map(formatHoursDate);
  const seasonLabel =
    season &&
    (isHoursDate(season.effectiveFrom)
      ? `the seasonal change from ${formatHoursDate(season.effectiveFrom)}`
      : "the seasonal change");
  const exceptionLabel =
    dates.length === 1
      ? `the date exception for ${dates[0]}`
      : dates.length > 1 && `the date exceptions for ${dates.join(", ")}`;
  return [seasonLabel, exceptionLabel].filter(Boolean).join(" and ");
}

export function validConfirmedRange(
  season: NonNullable<WorkingHoursDto["season"]>
): boolean {
  return (
    isHoursDate(season.coveredFrom) &&
    isHoursDate(season.coveredThrough) &&
    season.coveredFrom <= season.coveredThrough
  );
}

export function prefillReplacementRule(day?: WorkingDayDto): WorkingDayDto {
  if (!day) return unknown;
  return day.periods
    ? {
        periods: day.periods.map(({ lastAdmission: _unused, ...period }) => period)
      }
    : day;
}

export function ruleStartingOn(
  { week, season, exceptions }: DatedHours & { week?: WorkingWeek },
  date: string
): WorkingDayDto | undefined {
  const exception = exceptions[date];
  if (exception) return exception;
  if (
    season &&
    (!isHoursDate(season.effectiveFrom) ||
      !validConfirmedRange(season) ||
      date < season.coveredFrom ||
      date > season.coveredThrough)
  ) return;
  const weekday = weekdays[(new Date(date).getUTCDay() + 6) % weekdays.length];
  return season && date >= season.effectiveFrom
    ? (season.weekdays[weekday] ?? week?.[weekday])
    : week?.[weekday];
}

function checkedDayRules(
  rules: Record<string, WorkingDayDto>
): Record<string, WorkingDayDto> | undefined {
  const checked: Record<string, WorkingDayDto> = {};
  for (const [key, day] of Object.entries(rules)) {
    const result = validateWorkingDay(day);
    if ("code" in result) return;
    checked[key] = result.day;
  }
  return checked;
}

export function resolveDatedHoursDraft({
  season,
  exceptions
}: DatedHours): DatedHours | undefined {
  if (!Object.keys(exceptions).every(isHoursDate)) return;
  const checkedExceptions = checkedDayRules(exceptions);
  if (!checkedExceptions) return;
  if (!season) return { season, exceptions: checkedExceptions };
  if (!isHoursDate(season.effectiveFrom) || !validConfirmedRange(season)) return;
  const weekdays = checkedDayRules(season.weekdays);
  if (!weekdays || !Object.keys(weekdays).length) return;
  return { season: { ...season, weekdays }, exceptions: checkedExceptions };
}

export function resolveWorkingWeekDraft(draft: WorkingWeek): {
  groups: WorkingWeekGroup[];
  week?: WorkingWeek;
  issues: WorkingWeekIssue[];
} {
  const week: WorkingWeek = {};
  const issues: WorkingWeekIssue[] = [];
  const groups = groupWeekdays((weekday) => {
    const day = draft[weekday];
    const result = validateWorkingDay(day);
    if ("code" in result) {
      issues.push({ ...result, weekday });
      return { hours: "Check hours", key: JSON.stringify(day) };
    }
    week[weekday] = result.day;
    return { hours: formatDayRule(result.day) };
  });
  return { groups, week: issues.length ? undefined : week, issues };
}

const savedWeekGroups = (week: WorkingWeek): WorkingWeekGroup[] =>
  groupWeekdays((key) => ({ hours: formatDayRule(week[key]) }));

export function formatWeekGroups(groups: readonly WorkingWeekGroup[]): string {
  if (groups.length === 1) {
    const { hours } = groups[0];
    return hours === "Closed" || hours === "Unknown" ? `Daily ${hours}` : hours;
  }
  return groups
    .map(({ days, hours }) => `${formatWeekdays(days)} ${hours}`)
    .join("; ");
}

export function formatWorkingWeek(week: WorkingWeek): string {
  return formatWeekGroups(savedWeekGroups(week));
}

export function formatWeeklyHours(hours?: WorkingHoursDto | null): string {
  return hours ? formatWorkingWeek(hours.week) : "";
}

export function boardWorkingHours({ week, season, exceptions }: WorkingHoursDto): {
  full: string;
  summary: string;
} {
  const groups = savedWeekGroups(week);
  const dated = [];
  if (season) dated.push(`Changes ${formatShortHoursDate(season.effectiveFrom)}`);
  const count = Object.keys(exceptions).length;
  if (count > 0)
    dated.push(`${count} ${count === 1 ? "exception" : "exceptions"}`);

  const fullWeek = formatWeekGroups(groups);
  const summary = [];
  if (groups.length > 1) {
    summary.push("Varies by day");
  } else {
    const { periods } = week.MONDAY;
    if (periods?.length) {
      summary.push(
        "Daily",
        `${periods.length} ${periods.length === 1 ? "opening" : "openings"}`
      );
      if (periods.some(({ lastAdmission }) => lastAdmission))
        summary.push("Last admission");
    } else {
      summary.push(fullWeek);
    }
  }
  return {
    full: [fullWeek, ...dated].join(" \u00b7 "),
    summary: [...summary, ...dated].join(" \u00b7 ")
  };
}

export function workingHoursRuleFacts({
  week,
  season,
  exceptions
}: WorkingHoursDto): (readonly [string, string])[] {
  const facts: (readonly [string, string])[] = [
    ["Usual week", formatWorkingWeek(week)]
  ];
  if (season) {
    const changedDays = weekdays.flatMap((day) => {
      const rule = season.weekdays[day];
      return rule ? [`${weekdayName(day)} ${formatDayRule(rule)}`] : [];
    });
    facts.push(
      [
        `Seasonal change from ${formatHoursDate(season.effectiveFrom)}`,
        changedDays.join("; ")
      ],
      [
        "Confirmed dates",
        `${formatHoursDate(season.coveredFrom)} to ${formatHoursDate(season.coveredThrough)}`
      ]
    );
  }
  for (const date of Object.keys(exceptions).sort()) {
    facts.push([
      `Exception on ${formatHoursDate(date)}`,
      formatDayRule(exceptions[date])
    ]);
  }
  return facts;
}

export function isAlwaysOpen(hours: WorkingHoursDto): boolean {
  return (
    !hours.season &&
    Object.keys(hours.exceptions).length === 0 &&
    weekdays.every((day) => {
      const periods = hours.week[day].periods;
      return (
        periods?.length === 1 &&
        periods[0].span === "00-24" &&
        !periods[0].lastAdmission
      );
    })
  );
}

export function rankWorkingHours(
  hours: readonly (WorkingHoursDto | undefined)[]
): string[] {
  const counts = new Map<string, number>();
  for (const calendar of hours) {
    if (!calendar) continue;
    const ranges = new Set(
      Object.values(calendar.week).flatMap(({ periods }) =>
        (periods ?? [])
          .filter(({ span }) => !span)
          .map(({ opens, closes }) => `${opens}\u2013${closes}`)
      )
    );
    for (const range of ranges) counts.set(range, (counts.get(range) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([range]) => range);
}

function hoursKey(hours: WorkingHoursDto): string {
  const rules = (values: Record<string, WorkingDayDto>) =>
    Object.keys(values)
      .sort()
      .map((key) => {
        const result = validateWorkingDay(values[key]);
        if ("code" in result) {
          throw new Error("Cannot compare calendars with an invalid day rule.");
        }
        const { state, periods } = result.day;
        return [key, state, periods?.map(periodKey)];
      });
  const { season } = hours;
  return JSON.stringify([
    rules(hours.week),
    season && [
      season.coveredFrom,
      season.coveredThrough,
      season.effectiveFrom,
      rules(season.weekdays)
    ],
    rules(hours.exceptions)
  ]);
}

export function sameWorkingHours(
  first?: WorkingHoursDto | null,
  second?: WorkingHoursDto | null
): boolean {
  if (!first || !second) return !first && !second;
  return hoursKey(first) === hoursKey(second);
}
