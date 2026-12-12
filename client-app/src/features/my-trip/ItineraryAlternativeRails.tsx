import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import type { DayPath, ItineraryEntry } from "./itineraryEntries";
import { useClasses } from "./Itinerary.styles";

function railSegments(
  parent: HTMLElement,
  paths: readonly DayPath[]
): string[] {
  const { top, left } = parent.getBoundingClientRect();
  const marker = (entry: ItineraryEntry): HTMLElement | null =>
    parent.querySelector<HTMLElement>(`[data-entry-marker="${entry.entryId}"]`);
  const centerX = (element: HTMLElement): number => {
    const box = element.getBoundingClientRect();
    return box.left + box.width / 2 - left;
  };
  const main = paths[0].entries;
  const mainMarker = main.length ? marker(main[0]) : null;
  const mainX = mainMarker && centerX(mainMarker);
  return paths.slice(1).flatMap(({ entries }) => {
    const first = entries[0];
    const last = entries.at(-1);
    if (!last) return [];
    const firstMarker = marker(first);
    const list = firstMarker?.closest("ol");
    const startSlot = list?.firstElementChild;
    const endSlot = list?.lastElementChild;
    if (!firstMarker || !startSlot || !endSlot) return [];

    const start = Date.parse(first.timing.start);
    const finish = Date.parse(last.timing.end);
    const host = main.find(
      (entry) =>
        Date.parse(entry.timing.start) < start &&
        start < Date.parse(entry.timing.end)
    );
    const splits =
      !!host || main.some((entry) => Date.parse(entry.timing.end) <= start);
    const rejoins = main.some(
      (entry) => Date.parse(entry.timing.start) >= finish
    );
    let splitY = startSlot.getBoundingClientRect().top - top + 2;
    if (host) {
      const card = marker(host)?.parentElement?.getBoundingClientRect();
      if (card) {
        const hostStart = Date.parse(host.timing.start);
        const share =
          (start - hostStart) / (Date.parse(host.timing.end) - hostStart);
        // A departure partway through a visit leaves partway down its card.
        splitY = card.top - top + 22 + share * Math.max(0, card.height - 32);
      }
    }
    const reunionY = endSlot.getBoundingClientRect().bottom - top - 4;
    const laneX = centerX(firstMarker);
    const lead =
      splits && mainX !== null
        ? `M ${mainX} ${splitY} C ${mainX} ${splitY + 8}, ${laneX} ${splitY + 6}, ${laneX} ${splitY + 14}`
        : `M ${laneX} ${splitY}`;
    const tail =
      rejoins && mainX !== null
        ? `V ${reunionY - 14} C ${laneX} ${reunionY - 6}, ${mainX} ${reunionY - 8}, ${mainX} ${reunionY}`
        : `V ${reunionY}`;
    return [`${lead} ${tail}`];
  });
}

export function ItineraryAlternativeRails({
  paths
}: {
  paths: readonly DayPath[];
}): ReactElement {
  const classes = useClasses();
  const ref = useRef<SVGSVGElement>(null);
  const [segments, setSegments] = useState<string[]>([]);
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent || paths.length < 2) return;
    const refresh = (): void => {
      setSegments(railSegments(parent, paths));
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
  }, [paths]);
  return (
    <svg ref={ref} aria-hidden="true" className={classes.alternativeRails}>
      {segments.map((segment) => (
        <path key={segment} d={segment} />
      ))}
    </svg>
  );
}
