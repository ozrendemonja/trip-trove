import type {
  GetItineraryResponse,
  TransportRouteDto
} from "../../clients/manager";
import { clockDate, clockInstant, occupiesEndDate } from "./itineraryClocks";
import {
  alternativeOccupiesDay,
  entriesOnPath,
  isAttractionEntry,
  type ItineraryAlternative,
  type ItineraryEntry
} from "./itineraryEntries";

type Day = GetItineraryResponse["days"][number];
type Reminder = { date: string; entry: ItineraryEntry } & (
  | { kind: "arrival"; route: TransportRouteDto }
  | { kind: "continuation"; endsHere: boolean }
);
export type DocumentBlock =
  | { kind: "entry"; entry: ItineraryEntry; hasArrivalReminder: boolean }
  | Reminder;

export interface AlternativePage {
  date: string;
  path: ItineraryAlternative;
  number: number;
  name: string;
  blocks: DocumentBlock[];
  mainBlock?: DocumentBlock;
  incomingTransfer?: ItineraryAlternative["incomingTransfer"];
  outgoingTransfer?: ItineraryAlternative["outgoingTransfer"];
  next?: { date: string; reminder?: Reminder };
}

interface DocumentDay {
  day: Day;
  main: DocumentBlock[];
  alternatives: AlternativePage[];
}

export function savedTransport(
  entry: ItineraryEntry
): TransportRouteDto | undefined {
  if (isAttractionEntry(entry) || entry.kind !== "TRANSPORT") return;
  if (!entry.transport)
    throw new Error("Missing route for a saved transport item.");
  return entry.transport;
}

function remindersByDate(days: readonly Day[]): Map<string, Reminder[]> {
  const reminders = new Map<string, Reminder[]>(
    days.map(({ date }) => [date, []])
  );
  for (const [index, day] of days.entries()) {
    for (const entry of day.entries) {
      const { end, zone } = entry.timing;
      const endDate = clockDate(end);
      if (endDate === day.date) continue;

      const route = savedTransport(entry);
      if (route)
        reminders
          .get(endDate)
          ?.push({ kind: "arrival", date: endDate, entry, route });
      if (endDate < day.date) continue;

      const occupiesLastDate = !route && occupiesEndDate(end, zone);
      for (let next = index + 1; next < days.length; next++) {
        const { date } = days[next];
        const endsHere = date === endDate;
        if (date > endDate || (endsHere && !occupiesLastDate)) break;
        reminders
          .get(date)
          ?.push({ kind: "continuation", date, entry, endsHere });
      }
    }
  }
  return reminders;
}

function blocksOnPath(
  entries: readonly ItineraryEntry[],
  reminders: readonly Reminder[],
  arrivals: ReadonlySet<number>
): DocumentBlock[] {
  const reminderTime = (reminder: Reminder): number =>
    reminder.kind === "arrival"
      ? clockInstant(reminder.entry.timing.end)
      : Number.MIN_SAFE_INTEGER;
  const ordered = reminders.toSorted(
    (a, b) => reminderTime(a) - reminderTime(b)
  );
  const blocks: DocumentBlock[] = [];
  let next = 0;
  for (const entry of entries) {
    const start = clockInstant(entry.timing.start);
    while (next < ordered.length && reminderTime(ordered[next]) <= start)
      blocks.push(ordered[next++]);
    blocks.push({
      kind: "entry",
      entry,
      hasArrivalReminder: arrivals.has(entry.entryId)
    });
  }
  blocks.push(...ordered.slice(next));
  return blocks;
}

function mainBlockFor(
  main: readonly DocumentBlock[],
  { split, periodStart, periodEnd, reunionEntryId }: ItineraryAlternative
): DocumentBlock | undefined {
  const start = clockInstant(periodStart);
  const end = clockInstant(periodEnd);
  return (
    main.find(({ entry }) => entry.entryId === split?.entryId) ??
    main.find(
      ({ entry }) =>
        clockInstant(entry.timing.start) < end &&
        clockInstant(entry.timing.end) > start
    ) ??
    // The main path need not have an overnight continuation on this date.
    main.find(
      ({ kind, entry }) => kind === "entry" && entry.entryId === reunionEntryId
    )
  );
}

export function composeDocumentDays(
  days: readonly Day[],
  alternatives: readonly ItineraryAlternative[]
): DocumentDay[] {
  const reminders = remindersByDate(days);
  const arrivals = new Set<number>();
  for (const dateReminders of reminders.values())
    for (const { kind, entry } of dateReminders)
      if (kind === "arrival") arrivals.add(entry.entryId);
  const remindersOn = (date: string, id?: number): Reminder[] =>
    reminders.get(date)?.filter(({ entry }) => entry.alternativeId === id) ??
    [];
  const documentDays: DocumentDay[] = days.map((day) => ({
    day,
    main: blocksOnPath(
      entriesOnPath(day.entries),
      remindersOn(day.date),
      arrivals
    ),
    alternatives: []
  }));
  const routes = new Map<number, ItineraryEntry[]>(
    alternatives.map(({ alternativeId }) => [alternativeId, []])
  );
  for (const { entries } of days) {
    for (const entry of entries) {
      if (entry.alternativeId === undefined) continue;
      const route = routes.get(entry.alternativeId);
      if (!route)
        throw new Error(`Missing saved alternative ${entry.alternativeId}.`);
      route.push(entry);
    }
  }
  const ordered = alternatives.toSorted(
    (a, b) =>
      clockDate(a.periodStart).localeCompare(clockDate(b.periodStart)) ||
      clockInstant(a.periodStart) - clockInstant(b.periodStart)
  );
  for (const [index, path] of ordered.entries()) {
    const id = path.alternativeId;
    const route = routes.get(id);
    const first = route?.[0];
    const last = route?.at(-1);
    if (!first || !last)
      throw new Error(`No entries for saved alternative ${id}.`);
    const parts = documentDays.flatMap((documentDay) => {
      const { date, entries } = documentDay.day;
      if (
        date < clockDate(path.periodStart) ||
        date > clockDate(path.periodEnd)
      )
        return [];
      const starts = entriesOnPath(entries, id);
      const reminders = remindersOn(date, id);
      if (
        !starts.length &&
        !reminders.length &&
        !alternativeOccupiesDay(path, date, first.timing.zone)
      )
        return [];
      return [{ documentDay, starts, reminders }];
    });
    // Outgoing travel starts when the last activity finishes, possibly overnight.
    const endTravelDate = clockDate(last.timing.end);
    const outgoing =
      parts.find(({ documentDay }) => documentDay.day.date === endTravelDate) ??
      parts.at(-1);
    for (const [partIndex, part] of parts.entries()) {
      const { documentDay, starts, reminders } = part;
      const next = parts[partIndex + 1];
      documentDay.alternatives.push({
        date: documentDay.day.date,
        path,
        number: index + 1,
        name: starts[0]?.name ?? reminders[0]?.entry.name ?? first.name,
        blocks: blocksOnPath(starts, reminders, arrivals),
        mainBlock: mainBlockFor(documentDay.main, path),
        incomingTransfer: partIndex === 0 ? path.incomingTransfer : undefined,
        outgoingTransfer: part === outgoing ? path.outgoingTransfer : undefined,
        next: next && {
          date: next.documentDay.day.date,
          reminder: next.reminders[0]
        }
      });
    }
  }
  return documentDays;
}
