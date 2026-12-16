import type { TouristDestination } from "../components/Board.types";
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
  PRIMARY: "Top Attractions",
  SECONDARY: "Secondary Spots",
  EXCLUDED: "Excluded Attractions"
} as const;

export function mapSavedTripAttractionsToBoard(
  items: TripAttractionFromServer[]
): TouristDestination[] {
  const cityColumnMap = new Map<string, Map<string, BoardAttraction[]>>();
  for (const item of items) {
    const cityKey = item.cityName || item.regionName || item.countryName;
    const columnTitle = GROUP_TO_COLUMN[item.attractionGroup];
    let columns = cityColumnMap.get(cityKey);
    if (!columns) {
      columns = new Map();
      cityColumnMap.set(cityKey, columns);
    }
    const tasks = columns.get(columnTitle) ?? [];
    tasks.push({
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
      workingHours: item.workingHours || undefined,
      VisitTime: item.visitTime || ""
    });
    columns.set(columnTitle, tasks);
  }
  return Array.from(cityColumnMap, ([name, columns]) => ({
    name,
    columns: Object.values(GROUP_TO_COLUMN).map((title) => ({
      id: `${name.toLowerCase().replace(/\s+/g, "_")}_${title.toLowerCase().replace(/\s+/g, "_")}`,
      title,
      tasks: columns.get(title) ?? []
    }))
  }));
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
    VisitTime: ""
  };
}

export function mapServerResponseToTouristDestinations(
  items: Attraction[],
  visitHistoryMap?: VisitHistoryMap
): TouristDestination[] {
  const groups = new Map<string, BoardAttraction[]>();
  for (const a of items) {
    const key =
      a.destination.cityName ||
      a.destination.regionName ||
      a.destination.countryName;
    const task = mapAttractionToBoardTask(a);
    const arr = groups.get(key) || [];
    arr.push(task);
    groups.set(key, arr);
  }

  const cities: TouristDestination[] = [];
  for (const [cityName, items] of groups.entries()) {
    const topTasks: BoardAttraction[] = [];
    const secondaryTasks: BoardAttraction[] = [];
    const excludedTasks: BoardAttraction[] = [];

    for (const t of items) {
      const visits = visitHistoryMap?.get(t.id);
      const target = pickColumnForAttraction(t, visits);
      if (target === "top") topTasks.push(t);
      else if (target === "excluded") excludedTasks.push(t);
      else secondaryTasks.push(t);
    }

    sortExcludedByRatingDesc(excludedTasks, visitHistoryMap);

    const baseId = cityName.toLowerCase().replace(/\s+/g, "_");
    const city: TouristDestination = {
      name: cityName,
      columns: [
        { id: `${baseId}_top`, title: "Top Attractions", tasks: topTasks },
        {
          id: `${baseId}_secondary`,
          title: "Secondary Spots",
          tasks: secondaryTasks
        },
        {
          id: `${baseId}_excluded`,
          title: "Excluded Attractions",
          tasks: excludedTasks
        }
      ]
    };
    cities.push(city);
  }
  return cities;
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
