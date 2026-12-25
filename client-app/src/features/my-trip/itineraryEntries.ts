import type {
  AttractionEntry,
  GetItineraryResponse,
  GroupedAttraction,
  ItineraryBoundaryRemovalResponse,
  ItineraryBoundaryTransferDto,
  ItineraryStayResponse,
  ItineraryTimingResponse,
  ItineraryTransferDto,
  ItineraryTransferStepDto,
  TypedItineraryEntryResponse,
  UnscheduledAttraction
} from "../../clients/manager";
import { clockDate, occupiesEndDate } from "./itineraryClocks";
import { isFoodOrDrink } from "../continent/domain/Attraction.types";

export type ItineraryEntry =
  GetItineraryResponse["days"][number]["entries"][number];
export type ItineraryAttraction =
  UnscheduledAttraction | AttractionEntry | GroupedAttraction;
export type ItineraryAlternative = NonNullable<
  GetItineraryResponse["alternatives"]
>[number];
export type BoundaryDirection =
  ItineraryBoundaryRemovalResponse["transfers"][number]["direction"];

export const transferSteps = (
  transfer: ItineraryTransferDto | ItineraryBoundaryTransferDto
): ItineraryTransferStepDto[] =>
  "steps" in transfer ? transfer.steps : [transfer];

export const transferMinutes = (transfer?: ItineraryTransferDto): number =>
  transfer?.steps.reduce((total, step) => total + step.minutes, 0) ?? 0;

export const boundaryTransfer = (
  path: ItineraryAlternative,
  direction: BoundaryDirection
): ItineraryAlternative["incomingTransfer"] =>
  direction === "INCOMING" ? path.incomingTransfer : path.outgoingTransfer;

export function boundaryRemovalFor(
  itinerary: Pick<GetItineraryResponse, "days" | "alternatives">,
  entry: ItineraryEntry
): ItineraryBoundaryRemovalResponse | undefined {
  const { alternativeId } = entry;
  if (alternativeId === undefined) return undefined;
  if (
    itinerary.days.some(({ entries }) =>
      entries.some(
        (other) =>
          other.alternativeId === alternativeId &&
          other.entryId !== entry.entryId
      )
    )
  )
    return undefined;
  const path = itinerary.alternatives?.find(
    (candidate) => candidate.alternativeId === alternativeId
  );
  if (!path?.boundaryRemovalApproval) return undefined;
  const directions: BoundaryDirection[] = ["INCOMING", "OUTGOING"];
  return {
    approval: path.boundaryRemovalApproval,
    transfers: directions.flatMap((direction) => {
      const transfer = boundaryTransfer(path, direction);
      return transfer ? [{ alternativeId, direction, transfer }] : [];
    })
  };
}

type Day = GetItineraryResponse["days"][number];
export type DayPath = Day & { alternativeId?: number };

export const hasDayContents = (day: Day): boolean =>
  !!day.note || day.entries.length > 0;

export function entriesOnPath(
  entries: readonly ItineraryEntry[],
  alternativeId?: number
): ItineraryEntry[] {
  return entries.filter((entry) => entry.alternativeId === alternativeId);
}

export function pathsOnDay(day: Day): DayPath[] {
  const paths = new Map<number | undefined, DayPath>([
    [undefined, { ...day, entries: [] }]
  ]);
  for (const entry of day.entries) {
    const id = entry.alternativeId;
    const path = paths.get(id);
    if (path) path.entries.push(entry);
    else paths.set(id, { ...day, alternativeId: id, entries: [entry] });
  }
  return [...paths.values()];
}

export function entriesOnRoute(
  days: readonly Day[],
  path: DayPath
): ItineraryEntry[] {
  return path.alternativeId === undefined
    ? path.entries
    : days.flatMap(({ entries }) => entriesOnPath(entries, path.alternativeId));
}

export function alternativeOccupiesDay(
  alternative: ItineraryAlternative,
  date: string,
  zone: string
): boolean {
  const lastDate = clockDate(alternative.periodEnd);
  if (date < clockDate(alternative.periodStart) || date > lastDate)
    return false;
  return date < lastDate || occupiesEndDate(alternative.periodEnd, zone);
}

export function destinationPathsOnDay(
  day: Day,
  days: readonly Day[]
): (DayPath & { label: string })[] {
  const alternatives = new Map<number, string>();
  for (const { entries } of days) {
    for (const { alternativeId, name } of entries) {
      if (alternativeId !== undefined && !alternatives.has(alternativeId)) {
        alternatives.set(alternativeId, `Alternative with ${name}`);
      }
    }
  }
  return [
    { ...day, entries: entriesOnPath(day.entries), label: "Main path" },
    ...Array.from(alternatives, ([alternativeId, label]) => ({
      ...day,
      alternativeId,
      entries: entriesOnPath(day.entries, alternativeId),
      label
    }))
  ];
}

export function isIfPassingBy(attraction: ItineraryAttraction): boolean {
  return attraction.attractionGroup === "SECONDARY" && !attraction.mustVisit;
}

export function canJoinAlternative(entry: ItineraryEntry): boolean {
  return (
    (entry.groupedAttractions?.every(isIfPassingBy) ?? true) &&
    (isAttractionEntry(entry)
      ? isIfPassingBy(entry)
      : !entry.transport?.destinationZone)
  );
}

export const isAttractionEntry = (
  entry: ItineraryEntry
): entry is AttractionEntry => "attractionId" in entry;

type MealEntry = TypedItineraryEntryResponse & { kind: "MEAL" };
export type GroupHost = AttractionEntry | MealEntry;
export const isMealEntry = (entry: ItineraryEntry): entry is MealEntry =>
  !isAttractionEntry(entry) && entry.kind === "MEAL";
export const isGroupHost = (entry: ItineraryEntry): entry is GroupHost =>
  isAttractionEntry(entry) || isMealEntry(entry);

export const willShareEntryTime = (
  host: ItineraryEntry,
  attraction: ItineraryAttraction
): boolean =>
  isFoodOrDrink(attraction.category) &&
  (isMealEntry(host) ||
    (isAttractionEntry(host) &&
      (host.category === "EATERY" || host.category === "BEVERAGE_SPOT")));

// An existing timed member keeps its allocation after a category change.
export const sharesEntryTime = (
  host: ItineraryEntry,
  member: GroupedAttraction
): boolean =>
  isMealEntry(host) ||
  (member.contributionMinutes === 0 && willShareEntryTime(host, member));

export const canGroupOn = (
  host: GroupHost,
  attraction: ItineraryAttraction
): boolean =>
  (!isMealEntry(host) || isFoodOrDrink(attraction.category)) &&
  (host.alternativeId === undefined || isIfPassingBy(attraction));

export const canMoveMemberTo = (
  source: GroupHost,
  target: GroupHost,
  member: GroupedAttraction
): boolean =>
  (source.entryId === target.entryId ||
    sharesEntryTime(source, member) === willShareEntryTime(target, member)) &&
  canGroupOn(target, member);

export const scheduledAttractionIds = (entry: ItineraryEntry): number[] => [
  ...(isAttractionEntry(entry) ? [entry.attractionId] : []),
  ...(entry.groupedAttractions ?? []).map(({ attractionId }) => attractionId)
];

export type StayEndpoint = TypedItineraryEntryResponse & {
  kind: "CHECK_IN" | "CHECK_OUT";
  stay: ItineraryStayResponse;
};

export const isStayEndpoint = (entry: ItineraryEntry): entry is StayEndpoint =>
  !isAttractionEntry(entry) &&
  (entry.kind === "CHECK_IN" || entry.kind === "CHECK_OUT") &&
  entry.stay !== undefined;

export const entryPositionLabel = (entry: ItineraryEntry): string =>
  isStayEndpoint(entry)
    ? `${entry.kind === "CHECK_IN" ? "Check-in" : "Check-out"}: ${entry.name}`
    : entry.name;

export function stayEndpoints(
  days: GetItineraryResponse["days"],
  stayId: number
): { checkIn: StayEndpoint; checkOut: StayEndpoint } | undefined {
  const endpoints = days
    .flatMap(({ entries }) => entries)
    .filter(isStayEndpoint)
    .filter(({ stay }) => stay.stayId === stayId);
  const checkIn = endpoints.find(({ kind }) => kind === "CHECK_IN");
  const checkOut = endpoints.find(({ kind }) => kind === "CHECK_OUT");
  if (checkIn && checkOut) return { checkIn, checkOut };
}

export function locateAttraction(
  itinerary: GetItineraryResponse | undefined,
  attractionId: number
):
  | {
      attraction: ItineraryAttraction;
      date?: string;
      timing?: ItineraryTimingResponse;
      sharesTime?: boolean;
    }
  | undefined {
  if (!itinerary) return;
  for (const day of itinerary.days) {
    for (const entry of day.entries) {
      if (isAttractionEntry(entry) && entry.attractionId === attractionId)
        return { attraction: entry, date: day.date, timing: entry.timing };
      const member = entry.groupedAttractions?.find(
        (item) => item.attractionId === attractionId
      );
      if (member)
        return {
          attraction: member,
          date: day.date,
          timing: entry.timing,
          sharesTime: sharesEntryTime(entry, member)
        };
    }
  }
  const attraction = itinerary.unscheduledAttractions.find(
    (item) => item.attractionId === attractionId
  );
  if (attraction) return { attraction };
}
