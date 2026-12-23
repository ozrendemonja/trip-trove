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
  Field,
  Input,
  Link,
  Menu,
  MenuDivider,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle2,
  Tag,
  Text,
  Tooltip,
  mergeClasses
} from "@fluentui/react-components";
import {
  Add16Regular,
  Checkmark16Regular,
  ChevronDown16Regular,
  ChevronUp16Regular,
  Circle16Regular,
  Copy16Regular,
  Food16Regular,
  Star16Filled,
  Star16Regular
} from "@fluentui/react-icons";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactElement
} from "react";
import type { GetItineraryResponse } from "../../clients/manager";
import {
  destinationKey,
  type BoardPlace
} from "../AI-table/components/Board.types";
import {
  DestinationBadge,
  labelDestinations
} from "../AI-table/components/DestinationBadge";
import { formatVisitDuration } from "../AI-table/utils/AttractionTimes";
import { readableFactValue } from "./AttractionFactsDialog";
import {
  attractionFactsTriggerId,
  useItineraryCardDrag,
  type DraggedItineraryItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import { useClasses } from "./Itinerary.styles";
import type { ItineraryScheduling } from "./useItineraryScheduling";
import {
  useUnscheduledWalk,
  type UnscheduledWalkSections
} from "./useUnscheduledWalk";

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

const importanceByGroup = {
  PRIMARY: {
    marked: importance.mustSee,
    unmarked: importance.worthSeeing
  },
  SECONDARY: {
    marked: importance.fitNearby,
    unmarked: importance.passingBy
  }
} as const;

type Days = GetItineraryResponse["days"];
type ScheduleAttraction = ItineraryScheduling["choose"];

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
  const column =
    attractionGroup === "PRIMARY"
      ? importanceByGroup.PRIMARY
      : importanceByGroup.SECONDARY;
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
  match,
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
  match?: "current" | "match" | "other";
  onSearch: () => void;
  copied: boolean;
  onCopyName: (trigger: HTMLButtonElement) => void;
}): ReactElement => {
  const classes = useClasses();
  const nameId = useId();
  const factsId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const { attractionId, name, place, visitDuration } = attraction;
  const placeKind = attraction.cityId != null ? "city" : "region";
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
      aria-current={
        match === "current" || (!match && lastLookedUp) || undefined
      }
      data-current-match={match === "current" || undefined}
      data-last-looked-up={lastLookedUp || undefined}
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
          <Caption1Strong
            block
            className={
              match === "match" || match === "current"
                ? classes.unscheduledMatchCategory
                : undefined
            }
          >
            {readableFactValue(attraction.category)}
          </Caption1Strong>
          {visitDuration && (
            <Caption1>
              Visit duration: {formatVisitDuration(visitDuration)}
            </Caption1>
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
              aria-description={`Choose a day or reorder within this ${placeKind}.`}
              disabledFocusable={scheduleBlocked}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList className={classes.dateList}>
              {days.map((day) => (
                <MenuItem
                  key={day.id}
                  disabled={scheduleBlocked}
                  onClick={() => {
                    const button = addButton.current;
                    onSchedule(attraction, day, button && { button });
                  }}
                >
                  {formatDate(day.date)}
                </MenuItem>
              ))}
              {(onMoveUp || onMoveDown) && <MenuDivider />}
              {onMoveUp && (
                <MenuItem disabled={scheduleBlocked} onClick={onMoveUp}>
                  Move up in this {placeKind}
                </MenuItem>
              )}
              {onMoveDown && (
                <MenuItem disabled={scheduleBlocked} onClick={onMoveDown}>
                  Move down in this {placeKind}
                </MenuItem>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </Card>
  );
};

interface PlaceAttractions extends BoardPlace {
  primary: Attraction[];
  secondary: Attraction[];
}

const poolPlace = ({ place, cityId }: Attraction): BoardPlace => ({
  name: place,
  kind: cityId != null ? "CITY" : "REGION"
});

const poolKey = (attraction: Attraction): string =>
  destinationKey(poolPlace(attraction));

const groupByPlace = (
  attractions: Attraction[],
  boardPlaceOrder: readonly string[]
): PlaceAttractions[] => {
  const places = new Map<string, PlaceAttractions>();
  for (const attraction of attractions) {
    const { attractionGroup } = attraction;
    if (attractionGroup === "EXCLUDED") continue;
    const place = poolPlace(attraction);
    const key = destinationKey(place);
    const group = places.get(key) ?? { ...place, primary: [], secondary: [] };
    group[attractionGroup === "PRIMARY" ? "primary" : "secondary"].push(
      attraction
    );
    places.set(key, group);
  }
  // Keep the open board's place order; new places follow in server order.
  const position = new Map(
    boardPlaceOrder.map((place, index) => [place, index])
  );
  return Array.from(places.values()).sort(
    (left, right) =>
      (position.get(destinationKey(left)) ?? boardPlaceOrder.length) -
      (position.get(destinationKey(right)) ?? boardPlaceOrder.length)
  );
};

interface PoolSections extends UnscheduledWalkSections {
  headingId: string;
  focusCity: (attraction: Attraction) => void;
  reveal: (attraction: Attraction) => void;
}

export function usePoolSections(): PoolSections {
  const headingId = useId();
  const cityToggleId = useCallback(
    (place: string): string => `${headingId}-${encodeURIComponent(place)}`,
    [headingId]
  );
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const openPlace = (place: string): void =>
    setCollapsed((current) =>
      current.includes(place) ? current.filter((key) => key !== place) : current
    );
  return {
    headingId,
    cityToggleId,
    collapsed,
    openPlace,
    restoreCollapsed: setCollapsed,
    focusCity: (attraction) => {
      const heading =
        document.getElementById(cityToggleId(poolKey(attraction))) ??
        document.getElementById(headingId);
      heading?.focus();
    },
    onToggle: (_event, { value, openItems }) =>
      setCollapsed((current) =>
        openItems.includes(value)
          ? current.filter((key) => key !== value)
          : [...current, value]
      ),
    reveal: (attraction) => openPlace(poolKey(attraction))
  };
}

export const UnscheduledAttractions = ({
  attractions,
  draggedAttraction,
  onReorder,
  sections,
  focusAttractionId,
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
  focusAttractionId?: number;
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
  const places = useMemo(
    () =>
      labelDestinations(groupByPlace(attractions, boardPlaceOrder)).map(
        ({ destination: { name, kind, primary, secondary }, ...place }) => ({
          ...place,
          name,
          kind,
          cards: [...primary, ...secondary],
          mustSee: primary.filter(({ mustVisit }) => mustVisit).length
        })
      ),
    [attractions, boardPlaceOrder]
  );
  const {
    list,
    kindButton,
    rows,
    virtualized,
    placeId,
    openItems,
    togglePlace,
    toggleAll,
    jumpToPlace,
    category,
    categories,
    matches,
    selectedId,
    cursor,
    canStep,
    browsing,
    chooseCategory,
    step,
    finish,
    setFocusedId
  } = useUnscheduledWalk(places, sections, [
    draggedAttraction?.attractionId,
    focusAttractionId
  ]);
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
          <Subtitle2
            as="h2"
            id={sections.headingId}
            tabIndex={-1}
            className={classes.unscheduledTitle}
          >
            Unscheduled{" "}
            <Badge color="informative">
              {attractions.length.toLocaleString("en-US")}
            </Badge>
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
      {places.length > 0 && (
        <div className={classes.unscheduledBrowse}>
          <div className={classes.unscheduledTools}>
            <Menu checkedValues={{ category: category ? [category] : [] }}>
              <MenuTrigger disableButtonEnhancement>
                <Button
                  ref={kindButton}
                  size="small"
                  aria-label={
                    category
                      ? `Kind of stop: ${readableFactValue(category)}`
                      : "Kind of stop"
                  }
                  icon={<ChevronDown16Regular />}
                  iconPosition="after"
                  className={classes.unscheduledKind}
                >
                  {category ? readableFactValue(category) : "Kind of stop"}
                </Button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList className={classes.dateList}>
                  {categories.map((option) => (
                    <MenuItemRadio
                      name="category"
                      value={option}
                      key={option}
                      onClick={() => chooseCategory(option)}
                    >
                      {readableFactValue(option)}
                    </MenuItemRadio>
                  ))}
                </MenuList>
              </MenuPopover>
            </Menu>
            {browsing && (
              <Button
                size="small"
                appearance="subtle"
                onClick={() => finish("back")}
              >
                Back
              </Button>
            )}
          </div>
          <div
            className={mergeClasses(
              classes.unscheduledTools,
              classes.unscheduledNavigation
            )}
          >
            {category && openItems.length > 0 ? (
              <>
                <Button
                  size="small"
                  aria-label="Previous match"
                  title="Previous match"
                  icon={<ChevronUp16Regular />}
                  disabled={!canStep}
                  onClick={() => step(-1)}
                />
                <Caption1Strong role="status">
                  {cursor >= 0
                    ? `${cursor + 1} of ${matches.ordered.length}`
                    : `${matches.ordered.length} matches`}
                </Caption1Strong>
                <Button
                  size="small"
                  aria-label="Next match"
                  title="Next match"
                  icon={<ChevronDown16Regular />}
                  disabled={!canStep}
                  onClick={() => step(1)}
                />
              </>
            ) : category ? (
              <Caption1Strong role="status">
                {matches.ordered.length} matches
              </Caption1Strong>
            ) : (
              <Caption1>
                {browsing
                  ? "All stops in board order"
                  : "Pick a kind to jump between stops."}
              </Caption1>
            )}
            {browsing && openItems.length > 0 && (
              <Button
                size="small"
                appearance="subtle"
                onClick={() => finish("stay")}
              >
                Stay here
              </Button>
            )}
          </div>
          <div className={classes.unscheduledTools}>
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button
                  size="small"
                  icon={<ChevronDown16Regular />}
                  iconPosition="after"
                >
                  Jump to place
                </Button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList className={classes.dateList}>
                  {places.map(({ key, name, kind, cards }) => {
                    const count = matches.counts.get(key) ?? 0;
                    return (
                      <MenuItem
                        key={key}
                        disabled={!!category && count === 0}
                        secondaryContent={
                          category
                            ? `${count} of ${cards.length}`
                            : `${cards.length}`
                        }
                        onClick={() => jumpToPlace(key)}
                      >
                        {name}{" "}
                        <DestinationBadge
                          kind={kind === "CITY" ? "City" : "Region"}
                        />
                      </MenuItem>
                    );
                  })}
                </MenuList>
              </MenuPopover>
            </Menu>
            <Button appearance="subtle" size="small" onClick={toggleAll}>
              {openItems.length ? "Collapse all" : "Expand all"}
            </Button>
          </div>
        </div>
      )}
      <span role="status" className={classes.visuallyHidden}>
        {copyFeedback && (
          <span key={copyFeedback.sequence}>Copied {copyFeedback.name}.</span>
        )}
      </span>
      <div
        ref={list}
        role="group"
        aria-label="Board order"
        className={classes.unscheduledScroll}
      >
        <Accordion
          multiple
          collapsible
          openItems={openItems}
          onToggle={togglePlace}
          className={mergeClasses(
            classes.unscheduledCityList,
            virtualized && classes.unscheduledVirtualList
          )}
        >
          {places.map(({ name, key, badge, cards, mustSee }) => {
            const layout = rows.placeLayout(key);
            return (
              <AccordionItem value={key} key={key} id={placeId(key)}>
                <AccordionHeader
                  as="h3"
                  size="small"
                  className={classes.unscheduledCityHeading}
                  ref={layout && rows.measure}
                  data-index={layout?.headingIndex}
                  button={{
                    id: sections.cityToggleId(key),
                    className: classes.unscheduledToggle
                  }}
                >
                  <Body1Strong
                    className={classes.unscheduledPlaceName}
                    title={name}
                  >
                    {name}
                  </Body1Strong>
                  {badge && <DestinationBadge kind={badge} />}
                  <Tag
                    as="span"
                    size="extra-small"
                    shape="circular"
                    appearance="brand"
                    className={classes.unscheduledPlaceCount}
                  >
                    {category
                      ? `${matches.counts.get(key) ?? 0} of ${cards.length}`
                      : cards.length}
                  </Tag>
                  {mustSee > 0 && (
                    <Caption1Strong
                      className={classes.unscheduledMustSee}
                      title={`${mustSee} Must see`}
                    >
                      <Star16Filled aria-hidden /> {mustSee}{" "}
                      <span
                        className={
                          category ? classes.visuallyHidden : undefined
                        }
                      >
                        Must see
                      </span>
                    </Caption1Strong>
                  )}
                </AccordionHeader>
                {openItems.includes(key) && (
                  <AccordionPanel
                    className={classes.unscheduledPanel}
                    collapseMotion={null}
                  >
                    {/* Fluent List expects grid navigation for focusable children. */}
                    <ul
                      className={mergeClasses(
                        classes.unscheduledCards,
                        layout && classes.unscheduledVirtualCards
                      )}
                      style={layout && { height: layout.height }}
                    >
                      {(
                        layout?.cards ??
                        cards.map((_card, cardIndex) => ({
                          cardIndex,
                          virtualIndex: undefined,
                          top: undefined
                        }))
                      ).map(({ cardIndex, virtualIndex, top }) => {
                        const attraction = cards[cardIndex];
                        const { attractionId, attractionGroup } = attraction;
                        const previous = cards[cardIndex - 1];
                        const next = cards[cardIndex + 1];
                        const canDrop =
                          !scheduleBlocked &&
                          draggedAttraction &&
                          draggedAttraction.attractionId !== attractionId &&
                          draggedAttraction.attractionGroup ===
                            attractionGroup &&
                          poolKey(draggedAttraction) === key;
                        return (
                          <li
                            key={attractionId}
                            ref={layout && rows.measure}
                            data-index={virtualIndex}
                            data-attraction-id={attractionId}
                            aria-posinset={layout && cardIndex + 1}
                            aria-setsize={layout && cards.length}
                            style={layout && { top }}
                            onFocus={
                              layout && (() => setFocusedId(attractionId))
                            }
                            data-pool-insert={
                              canDrop && insertion?.id === attractionId
                                ? insertion.side
                                : undefined
                            }
                            onDragOver={(event) => {
                              if (!canDrop) return;
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                              setInsertion({
                                id: attractionId,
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
                                attractionId,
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
                                previous?.attractionGroup === attractionGroup
                                  ? () =>
                                      onReorder(
                                        attraction,
                                        previous.attractionId,
                                        "before"
                                      )
                                  : undefined
                              }
                              onMoveDown={
                                next?.attractionGroup === attractionGroup
                                  ? () =>
                                      onReorder(
                                        attraction,
                                        next.attractionId,
                                        "after"
                                      )
                                  : undefined
                              }
                              onGrab={onGrab}
                              onRelease={onRelease}
                              onOpenFacts={onOpenFacts}
                              lastLookedUp={lastLookupId === attractionId}
                              match={
                                category &&
                                (selectedId === attractionId
                                  ? "current"
                                  : matches.ids.has(attractionId)
                                    ? "match"
                                    : "other")
                              }
                              onSearch={() => setLastLookupId(attractionId)}
                              copied={copyFeedback?.id === attractionId}
                              onCopyName={(trigger) =>
                                void copyName(attraction, trigger)
                              }
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </AccordionPanel>
                )}
              </AccordionItem>
            );
          })}
        </Accordion>
      </div>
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
