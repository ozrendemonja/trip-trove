import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import type { DayPath, ItineraryAlternative } from "./itineraryEntries";
import { useClasses } from "./Itinerary.styles";

function railSegments(
  parent: HTMLElement,
  paths: readonly DayPath[],
  alternatives: readonly ItineraryAlternative[]
): string[] {
  const { top, left } = parent.getBoundingClientRect();
  const marker = (entryId: number): HTMLElement | null =>
    parent.querySelector<HTMLElement>(`[data-entry-marker="${entryId}"]`);
  const centerX = (element: HTMLElement): number => {
    const box = element.getBoundingClientRect();
    return box.left + box.width / 2 - left;
  };
  const main = paths[0].entries;
  const mainMarker = main.length ? marker(main[0].entryId) : null;
  const mainX = mainMarker && centerX(mainMarker);
  return paths.slice(1).flatMap(({ entries, alternativeId }) => {
    const first = entries[0];
    const alternative = alternatives.find(
      (item) => item.alternativeId === alternativeId
    );
    if (!first || !alternative) return [];
    const firstMarker = marker(first.entryId);
    const list = firstMarker?.closest("ol");
    const startSlot = list?.firstElementChild;
    const endSlot = list?.lastElementChild;
    if (!firstMarker || !startSlot || !endSlot) return [];

    const { split, reunionEntryId, periodStart } = alternative;
    const splitMarker = split && marker(split.entryId);
    const reunionMarker =
      reunionEntryId === undefined ? null : marker(reunionEntryId);
    let splitY = startSlot.getBoundingClientRect().top - top + 2;
    if (split?.position === "DURING" && splitMarker) {
      const card = splitMarker.parentElement?.getBoundingClientRect();
      const host = main.find(({ entryId }) => entryId === split.entryId);
      if (card && host) {
        const hostStart = Date.parse(host.timing.start);
        const share =
          (Date.parse(periodStart) - hostStart) /
          (Date.parse(host.timing.end) - hostStart);
        // A departure partway through a visit leaves partway down its card.
        splitY = card.top - top + 22 + share * Math.max(0, card.height - 32);
      }
    }
    const endY = endSlot.getBoundingClientRect().bottom - top - 4;
    const reunionRow = reunionMarker?.closest("[data-itinerary-entry-index]");
    const reunionY = reunionRow
      ? Math.max(endY, reunionRow.getBoundingClientRect().top - top - 2)
      : endY;
    const laneX = centerX(firstMarker);
    const lead =
      splitMarker && mainX !== null
        ? `M ${mainX} ${splitY} C ${mainX} ${splitY + 8}, ${laneX} ${splitY + 6}, ${laneX} ${splitY + 14}`
        : `M ${laneX} ${splitY}`;
    const tail =
      reunionMarker && mainX !== null
        ? `V ${reunionY - 14} C ${laneX} ${reunionY - 6}, ${mainX} ${reunionY - 8}, ${mainX} ${reunionY}`
        : `V ${reunionY}`;
    return [`${lead} ${tail}`];
  });
}

export function ItineraryAlternativeRails({
  paths,
  alternatives
}: {
  paths: readonly DayPath[];
  alternatives: readonly ItineraryAlternative[];
}): ReactElement {
  const classes = useClasses();
  const ref = useRef<SVGSVGElement>(null);
  const [segments, setSegments] = useState<string[]>([]);
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent || paths.length < 2) return;
    const refresh = (): void => {
      setSegments(railSegments(parent, paths, alternatives));
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(parent);
    parent
      .querySelectorAll<HTMLElement>(
        "[data-itinerary-entry-index], [data-itinerary-slot]"
      )
      .forEach((row) => observer.observe(row));
    refresh();
    return () => observer.disconnect();
  }, [paths, alternatives]);
  return (
    <svg ref={ref} aria-hidden="true" className={classes.alternativeRails}>
      {segments.map((segment) => (
        <path key={segment} d={segment} />
      ))}
    </svg>
  );
}
