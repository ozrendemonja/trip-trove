import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, type RefObject } from "react";
import type { UnscheduledPlace } from "./unscheduledCategoryMatches";

type RowKey = number | string;

interface UnscheduledRows {
  measure: (element: HTMLElement | null) => void;
  placeLayout: (key: string) =>
    | {
        headingIndex: number;
        height: number;
        cards: { cardIndex: number; virtualIndex: number; top: number }[];
      }
    | undefined;
  center: (id: number) => void;
}

export function useUnscheduledRows(
  list: RefObject<HTMLDivElement | null>,
  places: readonly UnscheduledPlace[],
  openItems: readonly string[],
  enabled: boolean,
  pinnedIds: readonly (number | undefined)[]
): UnscheduledRows {
  const { keys, indices, sections, headings } = useMemo(() => {
    const keys: RowKey[] = [];
    const indices = new Map<RowKey, number>();
    const sections = new Map<string, { heading: number; end: number }>();
    const headings: number[] = [];
    if (enabled) {
      for (const { key, cards } of places) {
        const heading = keys.length;
        headings.push(heading);
        indices.set(key, heading);
        keys.push(key);
        if (openItems.includes(key)) {
          for (const { attractionId } of cards) {
            indices.set(attractionId, keys.length);
            keys.push(attractionId);
          }
        }
        sections.set(key, { heading, end: keys.length });
      }
    }
    return { keys, indices, sections, headings };
  }, [enabled, openItems, places]);

  const virtual = useVirtualizer<HTMLDivElement, HTMLElement>({
    enabled,
    count: keys.length,
    getScrollElement: () => list.current,
    getItemKey: (index) => keys[index],
    estimateSize: (index) => (typeof keys[index] === "string" ? 36 : 78),
    overscan: 6,
    rangeExtractor: (range) => {
      const visible = new Set([...defaultRangeExtractor(range), ...headings]);
      // Keep native drag and focus targets mounted even outside the viewport.
      for (const id of pinnedIds) {
        const index = id === undefined ? undefined : indices.get(id);
        if (index !== undefined) visible.add(index);
      }
      return [...visible].sort((a, b) => a - b);
    }
  });
  const visible = virtual.getVirtualItems();
  const totalSize = virtual.getTotalSize();
  return {
    measure: virtual.measureElement,
    placeLayout: (key: string) => {
      const span = sections.get(key);
      if (!span) return;
      const { heading, end } = span;
      const top = virtual.measurementsCache[heading]?.end ?? 0;
      const bottom = virtual.measurementsCache[end]?.start ?? totalSize;
      return {
        headingIndex: heading,
        height: bottom - top,
        cards: visible
          .filter(({ index }) => index > heading && index < end)
          .map(({ index, start }) => ({
            cardIndex: index - heading - 1,
            virtualIndex: index,
            top: start - top
          }))
      };
    },
    center: (id: number) => {
      const index = indices.get(id);
      if (index !== undefined)
        virtual.scrollToIndex(index, { align: "center" });
    }
  };
}
