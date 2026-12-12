import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import type { DayPath, ItineraryEntry } from "./itineraryEntries";
import { useClasses } from "./Itinerary.styles";

function railSegments(
  parent: HTMLElement,
  paths: readonly DayPath[]
): string[] {
  const { top, left } = parent.getBoundingClientRect();
  const markers = new Map(
    Array.from(
      parent.querySelectorAll<HTMLElement>("[data-entry-marker]"),
      (marker) => [
        Number(marker.dataset.entryMarker),
        marker.getBoundingClientRect()
      ]
    )
  );
  const marker = (entry?: ItineraryEntry): DOMRect | undefined =>
    entry && markers.get(entry.entryId);
  const main = paths[0].entries;
  return paths.slice(1).flatMap(({ entries }) => {
    const first = entries[0];
    const last = entries.at(-1);
    const firstMarker = marker(first);
    const lastMarker = marker(last);
    if (!firstMarker || !lastMarker || !last) return [];
    const start = Date.parse(first.timing.start);
    const finish = Date.parse(last.timing.end);
    const split = marker(
      main.find(
        (entry) =>
          Date.parse(entry.timing.start) < start &&
          start < Date.parse(entry.timing.end)
      ) ?? main.findLast((entry) => Date.parse(entry.timing.end) <= start)
    );
    const reunion = marker(
      main.find((entry) => Date.parse(entry.timing.start) >= finish)
    );
    const x = firstMarker.left + firstMarker.width / 2 - left;
    const startY = firstMarker.top - top;
    const endY = lastMarker.bottom - top;
    const startX = split ? split.left + split.width / 2 - left : x;
    const endX = reunion ? reunion.left + reunion.width / 2 - left : x;
    const splitY = split ? Math.min(split.bottom - top, startY - 5) : startY;
    const reunionY = reunion ? Math.max(reunion.top - top, endY + 5) : endY + 8;
    return [
      `M ${startX} ${splitY} L ${x} ${startY} V ${endY} L ${endX} ${reunionY}`
    ];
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
      .querySelectorAll<HTMLElement>("[data-itinerary-entry-index]")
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
