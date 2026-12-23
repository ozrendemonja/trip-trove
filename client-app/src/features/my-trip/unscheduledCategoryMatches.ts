import type { UnscheduledAttraction } from "../../clients/manager";

export type UnscheduledCategory = UnscheduledAttraction["category"];
export type UnscheduledPlace = {
  key: string;
  cards: readonly UnscheduledAttraction[];
};
export type CategoryMatch = { id: number; place: string; position: number };

export function unscheduledCategoryMatches(
  places: readonly UnscheduledPlace[],
  category: UnscheduledCategory | undefined
): {
  ordered: CategoryMatch[];
  ids: Set<number>;
  counts: Map<string, number>;
} {
  const ordered: CategoryMatch[] = [];
  const ids = new Set<number>();
  const counts = new Map<string, number>();
  if (!category) return { ordered, ids, counts };
  let position = 0;
  for (const { key, cards } of places) {
    let count = 0;
    for (const { attractionId, category: cardCategory } of cards) {
      if (cardCategory === category) {
        ordered.push({ id: attractionId, place: key, position });
        ids.add(attractionId);
        count++;
      }
      position++;
    }
    counts.set(key, count);
  }
  return { ordered, ids, counts };
}
