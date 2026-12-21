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
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle2,
  Tag,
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
  destinationKey,
  type BoardPlace
} from "../AI-table/components/Board.types";
import {
  DestinationBadge,
  labelDestinations
} from "../AI-table/components/DestinationBadge";
import { formatVisitDuration } from "../AI-table/utils/AttractionTimes";
import {
  attractionFactsTriggerId,
  useItineraryCardDrag,
  type DraggedItineraryItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import { useClasses } from "./Itinerary.styles";
import type { ItineraryScheduling } from "./useItineraryScheduling";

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
          {visitDuration && (
            <Caption1>Visit duration: {formatVisitDuration(visitDuration)}</Caption1>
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

interface PoolSections {
  headingId: string;
  cityToggleId: (place: string) => string;
  focusCity: (attraction: Attraction) => void;
  openItems: (sections: string[]) => string[];
  onToggle: AccordionToggleEventHandler<string>;
  reveal: (attraction: Attraction) => void;
}

export function usePoolSections(): PoolSections {
  const headingId = useId();
  const cityToggleId = (place: string): string =>
    `${headingId}-${encodeURIComponent(place)}`;
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return {
    headingId,
    cityToggleId,
    focusCity: (attraction) => {
      const heading =
        document.getElementById(cityToggleId(poolKey(attraction))) ??
        document.getElementById(headingId);
      heading?.focus();
    },
    openItems: (sections) => sections.filter((key) => !collapsed.includes(key)),
    onToggle: (_event, { value, openItems }) =>
      setCollapsed((current) =>
        openItems.includes(value)
          ? current.filter((key) => key !== value)
          : [...current, value]
      ),
    reveal: (attraction) =>
      setCollapsed((current) =>
        current.filter((key) => key !== poolKey(attraction))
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
  const places = labelDestinations(groupByPlace(attractions, boardPlaceOrder));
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
        openItems={sections.openItems(places.map(({ key }) => key))}
        onToggle={sections.onToggle}
        className={classes.unscheduledCityList}
      >
        {places.map(({ destination, key, badge }) => {
          const { name, primary, secondary } = destination;
          const cards = [...primary, ...secondary];
          const mustSee = primary.filter(({ mustVisit }) => mustVisit).length;
          return (
            <AccordionItem value={key} key={key}>
              <AccordionHeader
                as="h3"
                size="small"
                className={classes.unscheduledCityHeading}
                button={{
                  id: sections.cityToggleId(key),
                  className: classes.unscheduledToggle
                }}
              >
                <Body1Strong>{name}</Body1Strong>
                {badge && <DestinationBadge kind={badge} />}
                <Tag
                  as="span"
                  size="extra-small"
                  shape="circular"
                  appearance="brand"
                >
                  {cards.length}
                </Tag>
                {mustSee > 0 && (
                  <Caption1Strong className={classes.unscheduledMustSee}>
                    <Star16Filled aria-hidden /> {mustSee} Must see
                  </Caption1Strong>
                )}
              </AccordionHeader>
              <AccordionPanel className={classes.unscheduledPanel}>
                {/* Fluent List expects grid navigation for focusable children. */}
                <ul className={classes.unscheduledCards}>
                  {cards.map((attraction, index) => {
                    const { attractionId, attractionGroup } = attraction;
                    const previous = cards[index - 1];
                    const next = cards[index + 1];
                    const canDrop =
                      !scheduleBlocked &&
                      draggedAttraction &&
                      draggedAttraction.attractionId !== attractionId &&
                      draggedAttraction.attractionGroup === attractionGroup &&
                      poolKey(draggedAttraction) === key;
                    return (
                      <li
                        key={attractionId}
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
                            event.currentTarget.contains(event.relatedTarget)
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
