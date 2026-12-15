import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Body1Strong,
  Button,
  Caption1,
  Caption1Strong,
  Card,
  CardHeader,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Divider,
  Field,
  Input,
  Link,
  List,
  ListItem,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle2,
  Text,
  Tooltip,
  mergeClasses,
  type AccordionToggleEventHandler
} from "@fluentui/react-components";
import {
  Add16Regular,
  Checkmark16Regular,
  Circle16Regular,
  Copy16Regular,
  Food16Regular,
  Star16Filled,
  Star16Regular
} from "@fluentui/react-icons";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactElement
} from "react";
import type { GetItineraryResponse } from "../../clients/manager";
import {
  attractionFactsTriggerId,
  useItineraryCardDrag,
  type DraggedItineraryItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import { useClasses } from "./Itinerary.styles";

type Attraction = GetItineraryResponse["unscheduledAttractions"][number];
type DropSide = "before" | "after";
const dropSide = (event: DragEvent<HTMLLIElement>): DropSide => {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY < top + height / 2 ? "before" : "after";
};

const importance = {
  mustSee: { label: "Must see", Icon: Star16Filled, tone: "star" },
  worthSeeing: { label: "Worth seeing", Icon: Star16Regular, tone: "star" },
  fitNearby: { label: "Fit in nearby", Icon: Circle16Regular, tone: "ring" },
  passingBy: { label: "If passing by", Icon: Circle16Regular, tone: "faint" }
} as const;

const columns = [
  {
    group: "PRIMARY",
    title: "Top Attractions",
    marked: importance.mustSee,
    unmarked: importance.worthSeeing
  },
  {
    group: "SECONDARY",
    title: "Secondary Spots",
    marked: importance.fitNearby,
    unmarked: importance.passingBy
  }
] as const;

type Days = GetItineraryResponse["days"];
type ScheduleAttraction = (
  attraction: Attraction,
  day: Days[number],
  trigger: HTMLButtonElement | null
) => void;

export const attractionImportance = ({
  attractionGroup,
  mustVisit,
  category
}: Pick<Attraction, "attractionGroup" | "mustVisit" | "category">): {
  label: string;
  Icon: typeof Star16Regular;
  Marker: typeof Circle16Regular;
  Star?: typeof Star16Regular;
  tone: (typeof importance)[keyof typeof importance]["tone"];
} => {
  const column = attractionGroup === "PRIMARY" ? columns[0] : columns[1];
  const mark = mustVisit ? column.marked : column.unmarked;
  const eatery = category === "EATERY";
  return {
    ...mark,
    label: eatery ? `Eatery: ${mark.label}` : mark.label,
    Icon: eatery ? Food16Regular : mark.Icon,
    Marker: eatery ? Food16Regular : Circle16Regular,
    Star: mark.tone === "star" ? mark.Icon : undefined
  };
};

const AttractionCard = ({
  attraction,
  days,
  scheduleBlocked,
  formatDate,
  onSchedule,
  onMoveUp,
  onMoveDown,
  onGrab,
  onRelease,
  onOpenFacts,
  lastLookedUp,
  onSearch,
  copied,
  onCopyName
}: {
  attraction: Attraction;
  days: Days;
  scheduleBlocked: boolean;
  formatDate: (date: string) => string;
  onSchedule: ScheduleAttraction;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
  onOpenFacts: OpenAttractionFacts;
  lastLookedUp: boolean;
  onSearch: () => void;
  copied: boolean;
  onCopyName: (trigger: HTMLButtonElement) => void;
}): ReactElement => {
  const classes = useClasses();
  const nameId = useId();
  const factsId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const { attractionId, name, place, visitDuration } = attraction;
  const { Icon, tone, label } = attractionImportance(attraction);
  const { interaction } = useItineraryCardDrag({
    item: { kind: "pool", attraction },
    blocked: scheduleBlocked,
    onGrab,
    onRelease
  });
  return (
    <Card
      role="article"
      size="small"
      appearance="filled-alternative"
      focusMode="off"
      aria-labelledby={nameId}
      aria-describedby={factsId}
      aria-current={lastLookedUp || undefined}
      className={classes.unscheduledCard}
      {...interaction}
    >
      <div className={classes.unscheduledNameRow}>
        <Icon aria-hidden className={classes[tone]} />
        <Link
          inline
          id={nameId}
          href={`https://www.google.com/search?q=${encodeURIComponent(`${name} ${place}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          className={mergeClasses(
            classes.unscheduledName,
            attraction.attractionGroup === "SECONDARY" &&
              classes.unscheduledSecondaryName
          )}
          onClick={onSearch}
          onAuxClick={({ button }) => {
            if (button === 1) onSearch();
          }}
        >
          {name}
        </Link>
        <Tooltip
          content={copied ? "Copied" : "Copy name"}
          relationship="description"
        >
          <Button
            appearance="subtle"
            size="small"
            aria-label={`Copy name: ${name}`}
            icon={copied ? <Checkmark16Regular /> : <Copy16Regular />}
            onClick={({ currentTarget }) => onCopyName(currentTarget)}
          />
        </Tooltip>
      </div>
      <div className={classes.unscheduledFacts}>
        <span id={factsId}>
          <Caption1 className={classes.visuallyHidden}>{label}</Caption1>
          {visitDuration?.trim() && (
            <Caption1>Visit duration: {visitDuration}</Caption1>
          )}
        </span>
        <Button
          id={attractionFactsTriggerId(attractionId)}
          appearance="subtle"
          size="small"
          aria-label={`Details for ${name}`}
          aria-haspopup="dialog"
          onClick={({ currentTarget }) =>
            onOpenFacts(attractionId, currentTarget)
          }
        >
          Details
        </Button>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button
              ref={addButton}
              id={`itinerary-add-${attractionId}`}
              appearance="subtle"
              size="small"
              icon={<Add16Regular />}
              aria-label={`Add ${name}`}
              aria-description="Choose a day or reorder within this city."
              disabledFocusable={scheduleBlocked}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList className={classes.dateList}>
              {days.map((day) => (
                <MenuItem
                  key={day.id}
                  disabled={scheduleBlocked}
                  onClick={() => onSchedule(attraction, day, addButton.current)}
                >
                  {formatDate(day.date)}
                </MenuItem>
              ))}
              {(onMoveUp || onMoveDown) && <MenuDivider />}
              {onMoveUp && (
                <MenuItem disabled={scheduleBlocked} onClick={onMoveUp}>
                  Move up in this city
                </MenuItem>
              )}
              {onMoveDown && (
                <MenuItem disabled={scheduleBlocked} onClick={onMoveDown}>
                  Move down in this city
                </MenuItem>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </Card>
  );
};

const groupByPlace = (
  attractions: Attraction[],
  boardPlaceOrder: readonly string[]
): [string, Attraction[]][] => {
  const places = new Map<string, Attraction[]>();
  for (const attraction of attractions) {
    const cards = places.get(attraction.place);
    if (cards) cards.push(attraction);
    else places.set(attraction.place, [attraction]);
  }
  // Keep the open board's place order; new places follow in server order.
  const position = new Map(
    boardPlaceOrder.map((place, index) => [place, index])
  );
  return Array.from(places).sort(
    ([left], [right]) =>
      (position.get(left) ?? boardPlaceOrder.length) -
      (position.get(right) ?? boardPlaceOrder.length)
  );
};

const citySection = (
  group: Attraction["attractionGroup"],
  place: string
): string => `${group}:${place}`;

interface PoolSections {
  openItems: (sections: string[]) => string[];
  onToggle: AccordionToggleEventHandler<string>;
  reveal: (attraction: Attraction) => void;
}

export function usePoolSections(): PoolSections {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return {
    openItems: (sections) => sections.filter((key) => !collapsed.includes(key)),
    onToggle: (_event, { value, openItems }) =>
      setCollapsed((current) =>
        openItems.includes(value)
          ? current.filter((key) => key !== value)
          : [...current, value]
      ),
    reveal: ({ attractionGroup, place }) =>
      setCollapsed((current) =>
        current.filter(
          (key) =>
            key !== attractionGroup &&
            key !== citySection(attractionGroup, place)
        )
      )
  };
}

export const UnscheduledAttractions = ({
  attractions,
  draggedAttraction,
  onReorder,
  sections,
  boardPlaceOrder,
  prepareBlocked,
  onPrepare,
  days,
  formatDate,
  scheduleBlocked,
  onSchedule,
  onGrab,
  onRelease,
  onOpenFacts,
  onReturnToPool
}: {
  attractions: Attraction[];
  draggedAttraction?: Attraction;
  onReorder: (attraction: Attraction, anchorId: number, side: DropSide) => void;
  sections: PoolSections;
  boardPlaceOrder: readonly string[];
  prepareBlocked: boolean;
  onPrepare: () => void;
  days: Days;
  formatDate: (date: string) => string;
  scheduleBlocked: boolean;
  onSchedule: ScheduleAttraction;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
  onOpenFacts: OpenAttractionFacts;
  onReturnToPool?: () => void;
}): ReactElement => {
  const classes = useClasses();
  const [insertion, setInsertion] = useState<{ id: number; side: DropSide }>();
  const [lastLookupId, setLastLookupId] = useState<number>();
  const [copyFeedback, setCopyFeedback] = useState<{
    id: number;
    name: string;
    sequence: number;
  }>();
  const [copyFallback, setCopyFallback] = useState<{
    name: string;
    trigger: HTMLButtonElement;
  }>();
  useEffect(() => {
    if (!copyFeedback) return;
    const timer = window.setTimeout(() => setCopyFeedback(undefined), 1600);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const copyName = async (
    { attractionId, name }: Attraction,
    trigger: HTMLButtonElement
  ): Promise<void> => {
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      setCopyFallback({ name, trigger });
      return;
    }
    try {
      await clipboard.writeText(name);
    } catch {
      setCopyFallback({ name, trigger });
      return;
    }
    setLastLookupId(attractionId);
    setCopyFeedback((previous) => ({
      id: attractionId,
      name,
      sequence: (previous?.sequence ?? 0) + 1
    }));
  };
  const closeCopyFallback = (): void => {
    const trigger = copyFallback?.trigger;
    setCopyFallback(undefined);
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
  };
  return (
    <Card
      role="region"
      aria-label="Unscheduled attractions"
      className={mergeClasses(
        classes.unscheduledAttractions,
        onReturnToPool && classes.activeDropTarget
      )}
      onDragOver={(event) => {
        if (!onReturnToPool) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        if (!onReturnToPool) return;
        event.preventDefault();
        onReturnToPool();
      }}
    >
      <CardHeader
        header={
          <Subtitle2 as="h2" className={classes.unscheduledTitle}>
            Unscheduled <Badge color="informative">{attractions.length}</Badge>
          </Subtitle2>
        }
        description={
          onReturnToPool ? (
            <Caption1>Drop here to review removal from the itinerary.</Caption1>
          ) : attractions.length > 0 ? (
            <div className={classes.unscheduledHint}>
              <Caption1 block>From your board. Drag one onto a day.</Caption1>
              <Caption1 block>Names open Google in a new tab.</Caption1>
            </div>
          ) : undefined
        }
      />
      {attractions.length === 0 && (
        <>
          <Text>No attractions are available to schedule.</Text>
          <Button
            appearance="secondary"
            className={classes.unscheduledPrepare}
            disabled={prepareBlocked}
            onClick={onPrepare}
          >
            Find more attractions on the board
          </Button>
        </>
      )}
      <span role="status" className={classes.visuallyHidden}>
        {copyFeedback && (
          <span key={copyFeedback.sequence}>Copied {copyFeedback.name}.</span>
        )}
      </span>
      <Accordion
        multiple
        collapsible
        openItems={sections.openItems(columns.map(({ group }) => group))}
        onToggle={sections.onToggle}
        className={classes.unscheduledColumns}
      >
        {columns.map(({ group, title, marked, unmarked }) => {
          const inColumn = attractions.filter(
            (attraction) => attraction.attractionGroup === group
          );
          const places = groupByPlace(inColumn, boardPlaceOrder);
          if (!places.length) return null;
          return (
            <AccordionItem
              value={group}
              role="region"
              aria-label={title}
              key={group}
            >
              <Divider className={classes.unscheduledDivider} />
              <AccordionHeader
                as="h3"
                size="small"
                button={{ className: classes.unscheduledToggle }}
              >
                <span className={classes.unscheduledTitle}>
                  <Body1Strong>{title}</Body1Strong>{" "}
                  <Badge color="informative">{inColumn.length}</Badge>
                </span>
              </AccordionHeader>
              <AccordionPanel className={classes.unscheduledPanel}>
                <div className={classes.unscheduledGroup}>
                  <List className={classes.unscheduledLegend}>
                    {[marked, unmarked].map(({ label, Icon, tone }) => (
                      <ListItem key={label}>
                        <Caption1 className={classes.iconLabel}>
                          <Icon aria-hidden className={classes[tone]} /> {label}
                        </Caption1>
                      </ListItem>
                    ))}
                  </List>
                  <Accordion
                    multiple
                    collapsible
                    openItems={sections.openItems(
                      places.map(([place]) => citySection(group, place))
                    )}
                    onToggle={sections.onToggle}
                  >
                    {places.map(([place, cards]) => (
                      <AccordionItem
                        value={citySection(group, place)}
                        key={place}
                      >
                        <AccordionHeader
                          as="h4"
                          size="small"
                          button={{ className: classes.unscheduledToggle }}
                        >
                          <Caption1Strong className={classes.unscheduledCity}>
                            {place}
                          </Caption1Strong>
                        </AccordionHeader>
                        <AccordionPanel className={classes.unscheduledPanel}>
                          {/* Fluent List expects grid navigation for focusable children. */}
                          <ul className={classes.unscheduledCards}>
                            {cards.map((attraction, index) => {
                              const canDrop =
                                !scheduleBlocked &&
                                draggedAttraction &&
                                draggedAttraction.attractionId !==
                                  attraction.attractionId &&
                                draggedAttraction.attractionGroup === group &&
                                draggedAttraction.place === place;
                              return (
                                <li
                                  key={attraction.attractionId}
                                  data-pool-insert={
                                    canDrop &&
                                    insertion?.id === attraction.attractionId
                                      ? insertion.side
                                      : undefined
                                  }
                                  onDragOver={(event) => {
                                    if (!canDrop) return;
                                    event.preventDefault();
                                    event.dataTransfer.dropEffect = "move";
                                    setInsertion({
                                      id: attraction.attractionId,
                                      side: dropSide(event)
                                    });
                                  }}
                                  onDragLeave={(event) => {
                                    if (!(
                                      event.relatedTarget instanceof Node &&
                                      event.currentTarget.contains(
                                        event.relatedTarget
                                      )
                                    ))
                                      setInsertion(undefined);
                                  }}
                                  onDrop={(event) => {
                                    if (!canDrop) return;
                                    event.preventDefault();
                                    setInsertion(undefined);
                                    onReorder(
                                      draggedAttraction,
                                      attraction.attractionId,
                                      dropSide(event)
                                    );
                                  }}
                                >
                                  <AttractionCard
                                    attraction={attraction}
                                    days={days}
                                    formatDate={formatDate}
                                    scheduleBlocked={scheduleBlocked}
                                    onSchedule={onSchedule}
                                    onMoveUp={
                                      index > 0
                                        ? () =>
                                            onReorder(
                                              attraction,
                                              cards[index - 1].attractionId,
                                              "before"
                                            )
                                        : undefined
                                    }
                                    onMoveDown={
                                      index + 1 < cards.length
                                        ? () =>
                                            onReorder(
                                              attraction,
                                              cards[index + 1].attractionId,
                                              "after"
                                            )
                                        : undefined
                                    }
                                    onGrab={onGrab}
                                    onRelease={onRelease}
                                    onOpenFacts={onOpenFacts}
                                    lastLookedUp={
                                      lastLookupId === attraction.attractionId
                                    }
                                    onSearch={() =>
                                      setLastLookupId(attraction.attractionId)
                                    }
                                    copied={
                                      copyFeedback?.id ===
                                      attraction.attractionId
                                    }
                                    onCopyName={(trigger) =>
                                      void copyName(attraction, trigger)
                                    }
                                  />
                                </li>
                              );
                            })}
                          </ul>
                        </AccordionPanel>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              </AccordionPanel>
            </AccordionItem>
          );
        })}
      </Accordion>
      {copyFallback && (
        <Dialog
          open
          onOpenChange={(_event, { open }) => !open && closeCopyFallback()}
        >
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Copy attraction name</DialogTitle>
              <DialogContent>
                <Text block>
                  Clipboard access is unavailable. Select and copy the name
                  below.
                </Text>
                <Field label="Attraction name">
                  <Input
                    readOnly
                    value={copyFallback.name}
                    onFocus={({ currentTarget }) => currentTarget.select()}
                  />
                </Field>
              </DialogContent>
              <DialogActions>
                <Button onClick={closeCopyFallback}>Close</Button>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </Card>
  );
};
