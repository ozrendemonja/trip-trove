import {
  destinationKey,
  type BoardPlace,
  type TouristDestination
} from "../components/Board.types";
import type { Attraction as BoardAttraction } from "../components/AttractionList.types";
import {
  Attraction,
  AttractionType
} from "../../continent/domain/Attraction.types";
import type {
  AttractionVisitHistory,
  VisitHistoryEntry
} from "../../my-trip/domain/VisitHistory.types";
import type { Rating } from "../../my-trip/domain/Trip.types";
import type { TripAttractionFromServer } from "../../my-trip/infra/TripApi";

const GROUP_TO_COLUMN = {
  PRIMARY: "top",
  SECONDARY: "secondary",
  EXCLUDED: "excluded"
} as const;

type DestinationTasks = BoardPlace & Record<ColumnTarget, BoardAttraction[]>;

function tasksForDestination(
  groups: Map<string, DestinationTasks>,
  { cityName, regionName, countryName }: Attraction["destination"]
): DestinationTasks {
  const place: BoardPlace = {
    name: cityName || regionName || countryName,
    kind: cityName ? "CITY" : "REGION"
  };
  const key = destinationKey(place);
  let tasks = groups.get(key);
  if (!tasks) {
    tasks = { ...place, top: [], secondary: [], excluded: [] };
    groups.set(key, tasks);
  }
  return tasks;
}

export function mapSavedTripAttractionsToBoard(
  items: TripAttractionFromServer[]
): TouristDestination[] {
  const groups = new Map<string, DestinationTasks>();
  for (const item of items) {
    const columns = tasksForDestination(groups, item);
    columns[GROUP_TO_COLUMN[item.attractionGroup]].push({
      id: item.attractionId,
      mustVisit: item.mustVisit,
      stable: item.attractionType === "STABLE",
      isTraditional: item.isTraditional,
      isCountrywide: item.isCountrywide,
      permanentlyClosedAt: item.permanentlyClosedAt ?? undefined,
      name: item.attractionName,
      address: item.attractionAddress || "",
      location: item.attractionLocation,
      category: item.attractionCategory || "",
      infoFrom: (item.infoFrom || "") + " " + (item.infoRecorded || ""),
      catalogueTip: item.tip ?? undefined,
      note: item.note ?? "",
      optimalVisitPeriod: item.optimalVisitPeriod
        ? `${item.optimalVisitPeriod.fromDate} - ${item.optimalVisitPeriod.toDate}`
        : undefined,
      workingHours: item.workingHours,
      visitDuration: item.visitDuration
    });
  }
  return toBoard(groups);
}

function toStableFlag(type: AttractionType): boolean {
  return type === AttractionType.STABLE;
}

const RATING_SCORE: Record<Rating, number> = {
  DISLIKED: 1,
  BELOW_AVERAGE: 2,
  AVERAGE: 3,
  VERY_GOOD: 4,
  EXCELLENT: 5
};

export type VisitHistoryMap = Map<number, VisitHistoryEntry[]>;

export function buildVisitHistoryMap(
  history: AttractionVisitHistory[]
): VisitHistoryMap {
  const map: VisitHistoryMap = new Map();
  for (const entry of history) {
    map.set(entry.attractionId, entry.visits ?? []);
  }
  return map;
}

/**
 * Returns the most recent visit (latest tripToDate). Backend already orders
 * DESC, so we take the first; we still defensively sort in case input is mixed.
 */
function latestVisit(
  visits: VisitHistoryEntry[]
): VisitHistoryEntry | undefined {
  if (!visits || visits.length === 0) return undefined;
  return [...visits].sort((a, b) => {
    const ad = a.tripToDate || "";
    const bd = b.tripToDate || "";
    return bd.localeCompare(ad);
  })[0];
}

function latestRatingScore(visits: VisitHistoryEntry[] | undefined): number {
  const latest = latestVisit(visits ?? []);
  return latest?.rating ? RATING_SCORE[latest.rating] : 0;
}

/**
 * Sorts excluded attractions by their latest visit rating, from best
 * (EXCELLENT) to worst (DISLIKED).
 */
function sortExcludedByRatingDesc(
  tasks: BoardAttraction[],
  visitHistoryMap: VisitHistoryMap | undefined
): void {
  tasks.sort(
    (a, b) =>
      latestRatingScore(visitHistoryMap?.get(b.id)) -
      latestRatingScore(visitHistoryMap?.get(a.id))
  );
}

export function pickColumnForAttraction(
  attraction: BoardAttraction,
  visits: VisitHistoryEntry[] | undefined
): "top" | "secondary" | "excluded" {
  if (attraction.permanentlyClosedAt) return "excluded";

  const last = latestVisit(visits ?? []);
  if (last) {
    // Visited before: unless the user explicitly wants to revisit it, exclude it.
    return last.wouldVisitAgain === true ? "secondary" : "excluded";
  }
  return attraction.mustVisit ? "top" : "secondary";
}

export function mapAttractionToBoardTask(a: Attraction): BoardAttraction {
  return {
    id: a.id,
    mustVisit: a.mustVisit,
    stable: toStableFlag(a.type),
    isTraditional: a.isTraditional,
    isCountrywide: a.destination.isCountrywide,
    permanentlyClosedAt: a.permanentlyClosedAt,
    name: a.name.name,
    address: a.address.streetAddress || "",
    location: a.address.location,
    category: a.category,
    infoFrom: a.infoFrom.source + " " + a.infoFrom.recorded,
    catalogueTip: a.tip,
    note: "",
    optimalVisitPeriod: a.optimalVisitPeriod
      ? `${a.optimalVisitPeriod.fromDate} - ${a.optimalVisitPeriod.toDate}`
      : undefined,
    workingHours: undefined,
  };
}

export function mapServerResponseToTouristDestinations(
  items: Attraction[],
  visitHistoryMap?: VisitHistoryMap
): TouristDestination[] {
  const groups = new Map<string, DestinationTasks>();
  for (const a of items) {
    const columns = tasksForDestination(groups, a.destination);
    const task = mapAttractionToBoardTask(a);
    const target = pickColumnForAttraction(task, visitHistoryMap?.get(task.id));
    columns[target].push(task);
  }
  for (const { excluded } of groups.values()) {
    sortExcludedByRatingDesc(excluded, visitHistoryMap);
  }
  return toBoard(groups);
}

function toBoard(groups: Map<string, DestinationTasks>): TouristDestination[] {
  return Array.from(groups, ([key, group]) => ({
    name: group.name,
    kind: group.kind,
    columns: Object.values(GROUP_TO_COLUMN).map((target) => ({
      id: `${key}_${target}`,
      title: STANDARD_COLUMN_TITLES[target],
      tasks: group[target]
    }))
  }));
}

const STANDARD_COLUMN_TITLES = {
  top: "Top Attractions",
  secondary: "Secondary Spots",
  excluded: "Excluded Attractions"
} as const;

type ColumnTarget = keyof typeof STANDARD_COLUMN_TITLES;

function titleToTarget(title: string): ColumnTarget | undefined {
  const entry = Object.entries(STANDARD_COLUMN_TITLES).find(
    ([, value]) => value === title
  );
  return entry?.[0] as ColumnTarget | undefined;
}

export function setPermanentClosureInCities(
  cities: TouristDestination[],
  attractionId: number,
  permanentlyClosedAt: string | undefined,
  visits: VisitHistoryEntry[] | undefined
): TouristDestination[] {
  return cities.map((city) => {
    const attraction = city.columns
      .flatMap((column) => column.tasks)
      .find((task) => task.id === attractionId);
    if (!attraction) return city;

    const updatedAttraction = { ...attraction, permanentlyClosedAt };
    const target = pickColumnForAttraction(updatedAttraction, visits);
    const targetTitle = STANDARD_COLUMN_TITLES[target];
    if (!city.columns.some((column) => column.title === targetTitle)) {
      return {
        ...city,
        columns: city.columns.map((column) => ({
          ...column,
          tasks: column.tasks.map((task) =>
            task.id === attractionId ? updatedAttraction : task
          )
        }))
      };
    }

    return {
      ...city,
      columns: city.columns.map((column) => {
        const tasks = column.tasks.filter((task) => task.id !== attractionId);
        return {
          ...column,
          tasks:
            column.title === targetTitle ? [...tasks, updatedAttraction] : tasks
        };
      })
    };
  });
}

/**
 * Re-distributes tasks across each city's three standard columns based on
 * visit history. A task that has been visited moves to "Excluded Attractions"
 * unless its latest visit is flagged wouldVisitAgain === true; tasks without
 * history stay in their current column. Non-standard columns are left untouched.
 */
export function applyVisitHistoryToCities(
  cities: TouristDestination[],
  visitHistoryMap: VisitHistoryMap | undefined
): TouristDestination[] {
  return cities.map((city) => {
    const tasksByTarget: Record<ColumnTarget, BoardAttraction[]> = {
      top: [],
      secondary: [],
      excluded: []
    };

    let movedAny = false;
    let hasStandardColumn = false;

    for (const col of city.columns) {
      const sourceTarget = titleToTarget(col.title);
      if (!sourceTarget) continue;
      hasStandardColumn = true;

      for (const task of col.tasks) {
        const visits = visitHistoryMap?.get(task.id);
        const latest = latestVisit(visits ?? []);
        // A permanent closure always wins over revisit preference.
        const shouldExclude =
          !!task.permanentlyClosedAt ||
          (latest !== undefined && latest.wouldVisitAgain !== true);
        const target: ColumnTarget = shouldExclude ? "excluded" : sourceTarget;
        tasksByTarget[target].push(task);
        if (target !== sourceTarget) movedAny = true;
      }
    }

    if (!hasStandardColumn || !movedAny) return city;

    sortExcludedByRatingDesc(tasksByTarget.excluded, visitHistoryMap);

    return {
      ...city,
      columns: city.columns.map((col) => {
        const target = titleToTarget(col.title);
        return target ? { ...col, tasks: tasksByTarget[target] } : col;
      })
    };
  });
}
