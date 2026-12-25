import { Button } from "@fluentui/react-components";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type ReactElement,
  type RefObject
} from "react";
import type {
  AttractionEntry,
  GetItineraryResponse,
  ScheduleAttractionRequest,
  TypedItineraryEntryResponse
} from "../../clients/manager";
import { useClasses } from "./Itinerary.styles";
import { clockOffset, localClock } from "./itineraryClocks";
import {
  canMoveMemberTo,
  entriesOnPath,
  isAttractionEntry,
  isGroupHost,
  sharesEntryTime,
  type GroupHost,
  type DayPath,
  type ItineraryAttraction,
  type ItineraryEntry
} from "./itineraryEntries";

type Day = GetItineraryResponse["days"][number];
type Attraction = GetItineraryResponse["unscheduledAttractions"][number];
export type GroupedAttraction = NonNullable<
  AttractionEntry["groupedAttractions"]
>[number];

export type GroupMemberItem = {
  kind: "member";
  host: GroupHost;
  member: GroupedAttraction;
};

export const canDropMember = (
  item: GroupMemberItem,
  host?: GroupHost
): boolean =>
  host
    ? canMoveMemberTo(item.host, host, item.member)
    : !sharesEntryTime(item.host, item.member);

export type DraggedItineraryItem =
  | { kind: "pool"; attraction: Attraction }
  | { kind: "entry"; entry: ItineraryEntry }
  | GroupMemberItem;

export type OpenAttractionFacts = (
  attractionId: number,
  trigger: HTMLButtonElement
) => void;

export type OpenTypedItem = (
  item: TypedItineraryEntryResponse,
  trigger: HTMLButtonElement
) => void;

export const attractionFactsTriggerId = (attractionId: number): string =>
  `itinerary-attraction-${attractionId}`;

const controlSelector =
  "button, a[href], input, select, textarea, label, [contenteditable], [role='menuitem']";

function identifyCard(item: DraggedItineraryItem): {
  key: string;
  subject: ItineraryAttraction | ItineraryEntry;
} {
  switch (item.kind) {
    case "entry":
      return { key: `entry:${item.entry.entryId}`, subject: item.entry };
    case "pool":
      return {
        key: `pool:${item.attraction.attractionId}`,
        subject: item.attraction
      };
    case "member":
      return {
        key: `member:${item.member.attractionId}`,
        subject: item.member
      };
  }
}

const CarriedCard = createContext<string | undefined>(undefined);

export function ItineraryDragArea({
  dragged,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  dragged?: DraggedItineraryItem;
}): ReactElement {
  return (
    <CarriedCard value={dragged && identifyCard(dragged).key}>
      <div {...props} />
    </CarriedCard>
  );
}

function setCardDragImage(
  event: DragEvent<HTMLElement>,
  previewClass: string
): void {
  const source = event.currentTarget;
  const bounds = source.getBoundingClientRect();
  const preview = source.ownerDocument.createElement("div");
  preview.className = previewClass;
  preview.inert = true;
  preview.setAttribute("aria-hidden", "true");
  preview.style.width = `${bounds.width}px`;
  preview.style.left = `${bounds.left}px`;
  preview.style.top = `${bounds.top}px`;

  const card = source.cloneNode(true) as HTMLElement;
  card.removeAttribute("id");
  card.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  preview.append(card);
  // Keep the row's inherited grid dimensions and Fluent theme in the snapshot.
  source.after(preview);
  const { left, top } = preview.getBoundingClientRect();
  event.dataTransfer.setDragImage(
    preview,
    Math.max(0, event.clientX - left),
    Math.max(0, event.clientY - top)
  );
  // The browser carries the snapshot; don't leave a second card on the page.
  window.setTimeout(() => preview.remove(), 0);
}

interface ItineraryCardDragOptions {
  item: DraggedItineraryItem;
  blocked: boolean;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
}

type ItineraryCardInteraction = Pick<
  HTMLAttributes<HTMLElement>,
  | "draggable"
  | "onPointerDown"
  | "onPointerUp"
  | "onPointerCancel"
  | "onDragStart"
  | "onDragEnd"
> & { "data-itinerary-dragging"?: true };

export function useItineraryCardDrag(
  { item, blocked, onGrab, onRelease }: ItineraryCardDragOptions,
  dragHandle?: RefObject<HTMLButtonElement | null>
): {
  interaction: ItineraryCardInteraction;
  subject: ReturnType<typeof identifyCard>["subject"];
  wasDragged: () => boolean;
} {
  const classes = useClasses();
  const { key, subject } = identifyCard(item);
  const dragging = useContext(CarriedCard) === key;
  const [pressedControl, setPressedControl] = useState(false);
  const didDrag = useRef(false);
  const isIndependentControl = (target: Element): boolean => {
    const control = target.closest(controlSelector);
    return control !== null && control !== dragHandle?.current;
  };
  return {
    interaction: {
      draggable: !blocked && !pressedControl,
      "data-itinerary-dragging": dragging || undefined,
      onPointerDown: ({ target }) => {
        didDrag.current = false;
        // Native dragstart targets the draggable ancestor, not the pressed input or button.
        setPressedControl(
          target instanceof Element && isIndependentControl(target)
        );
      },
      onPointerUp: () => setPressedControl(false),
      onPointerCancel: () => setPressedControl(false),
      onDragStart: (event) => {
        const { dataTransfer, currentTarget, target } = event;
        if (
          blocked ||
          pressedControl ||
          !(target instanceof Element) ||
          !currentTarget.contains(target) ||
          isIndependentControl(target)
        ) {
          event.preventDefault();
          return;
        }
        didDrag.current = true;
        dataTransfer.effectAllowed = item.kind === "pool" ? "copyMove" : "move";
        dataTransfer.setData(
          "application/x-trip-trove-itinerary",
          subject.name
        );
        setCardDragImage(event, classes.dragPreview);
        onGrab(item);
      },
      onDragEnd: onRelease
    },
    subject,
    wasDragged: () => didDrag.current
  };
}

export function useItineraryCard({
  onOpenFacts,
  onOpenItem,
  description,
  displayName,
  ...drag
}: ItineraryCardDragOptions & {
  onOpenFacts: OpenAttractionFacts;
  onOpenItem?: OpenTypedItem;
  description?: string;
  displayName?: string;
}): { interaction: ItineraryCardInteraction; nameButton: ReactElement } {
  const classes = useClasses();
  const trigger = useRef<HTMLButtonElement>(null);
  const { interaction, subject, wasDragged } = useItineraryCardDrag(
    drag,
    trigger
  );
  return {
    interaction,
    nameButton: (
      <Button
        id={
          "attractionId" in subject
            ? attractionFactsTriggerId(subject.attractionId)
            : undefined
        }
        ref={trigger}
        type="button"
        size="small"
        appearance="transparent"
        aria-haspopup="dialog"
        aria-description={description}
        disabledFocusable={!("attractionId" in subject) && drag.blocked}
        className={classes.attractionName}
        onClick={({ currentTarget, detail, defaultPrevented }) => {
          if (defaultPrevented || (detail !== 0 && wasDragged())) return;
          if ("attractionId" in subject) {
            onOpenFacts(subject.attractionId, currentTarget);
          } else if (!drag.blocked) {
            onOpenItem?.(subject, currentTarget);
          }
        }}
      >
        {displayName ?? subject.name}
      </Button>
    )
  };
}

export function groupedDropTarget(
  event: DragEvent<HTMLElement>,
  day: Day
): { host: GroupHost; memberIndex?: number } | undefined {
  if (!(event.target instanceof Element)) return;
  const hostTarget = event.target.closest<HTMLElement>(
    "[data-itinerary-group-host]"
  );
  const host = day.entries.find(
    (entry) => entry.entryId === Number(hostTarget?.dataset.itineraryGroupHost)
  );
  if (!host || !isGroupHost(host)) return;
  const memberTarget = event.target.closest<HTMLElement>(
    "[data-itinerary-group-member-index]"
  );
  return {
    host,
    memberIndex: memberTarget
      ? Number(memberTarget.dataset.itineraryGroupMemberIndex)
      : undefined
  };
}

export function dropSlot(event: DragEvent<HTMLElement>, day: DayPath): number {
  const target = event.target;
  if (target instanceof Element) {
    const slot = target.closest<HTMLElement>("[data-itinerary-slot]");
    if (slot) return Number(slot.dataset.itinerarySlot);

    const entry = target.closest<HTMLElement>("[data-itinerary-entry-index]");
    if (entry) {
      const { top, height } = entry.getBoundingClientRect();
      const index = Number(entry.dataset.itineraryEntryIndex);
      return event.clientY < top + height / 2 ? index : index + 1;
    }
  }
  // The column header and whitespace between rows also have a position.
  const entries = event.currentTarget.querySelectorAll<HTMLElement>(
    "[data-itinerary-path='main'] [data-itinerary-entry-index]"
  );
  for (const entry of entries) {
    const { top, height } = entry.getBoundingClientRect();
    if (event.clientY < top + height / 2)
      return Number(entry.dataset.itineraryEntryIndex);
  }
  return day.entries.length;
}

export function gapSuggestion(
  days: readonly Day[],
  day: DayPath,
  slot: number
): Pick<ScheduleAttractionRequest, "startTime" | "startOffset"> {
  const previous =
    day.entries[slot - 1] ??
    days
      .findLast(
        (candidate) =>
          candidate.date < day.date &&
          entriesOnPath(candidate.entries, day.alternativeId).length
      )
      ?.entries.filter((entry) => entry.alternativeId === day.alternativeId)
      .at(-1);
  if (!previous?.timing.end.startsWith(`${day.date}T`)) return {};
  const { end, repeatedEnd } = previous.timing;
  const hasJourneyZones = days.some(({ entries }) =>
    entries.some(
      (entry) =>
        entry.outgoingTransfer?.destinationZone ||
        (!isAttractionEntry(entry) && entry.transport?.destinationZone)
    )
  );
  return {
    startTime: localClock(end),
    startOffset: repeatedEnd || hasJourneyZones ? clockOffset(end) : undefined
  };
}
