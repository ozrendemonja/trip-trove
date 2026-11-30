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
  Divider,
  List,
  ListItem,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle2,
  Text,
  mergeClasses,
  type AccordionToggleEventHandler
} from "@fluentui/react-components";
import {
  Add16Regular,
  Circle16Regular,
  Food16Regular,
  Star16Filled,
  Star16Regular
} from "@fluentui/react-icons";
import { useId, useRef, useState, type ReactElement } from "react";
import type { GetItineraryResponse } from "../../clients/manager";
import {
  attractionNameId,
  useItineraryCard,
  type DraggedItineraryItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import { TripAttractionCardFacts } from "./AttractionFactsDialog";
import { useClasses } from "./Itinerary.styles";

type Attraction = GetItineraryResponse["unscheduledAttractions"][number];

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
  onGrab,
  onRelease,
  onOpenFacts
}: {
  attraction: Attraction;
  days: Days;
  scheduleBlocked: boolean;
  formatDate: (date: string) => string;
  onSchedule: ScheduleAttraction;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
  onOpenFacts: OpenAttractionFacts;
}): ReactElement => {
  const classes = useClasses();
  const factsId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const eatery = attraction.category === "EATERY";
  const { Icon, tone, label } = attractionImportance(attraction);
  const { interaction, nameButton } = useItineraryCard({
    item: { kind: "pool", attraction },
    blocked: scheduleBlocked,
    onGrab,
    onRelease,
    onOpenFacts
  });
  return (
    <Card
      role="article"
      size="small"
      appearance="filled-alternative"
      focusMode="off"
      aria-labelledby={attractionNameId(attraction.attractionId)}
      aria-describedby={factsId}
      className={classes.unscheduledCard}
      {...interaction}
    >
      <CardHeader
        className={classes.unscheduledCardHeader}
        header={{
          className: mergeClasses(
            classes.iconLabel,
            classes.unscheduledName,
            attraction.attractionGroup === "SECONDARY" &&
              classes.unscheduledSecondaryName
          ),
          children: (
            <>
              <Icon aria-hidden className={classes[tone]} />
              {nameButton}
            </>
          )
        }}
        description={{
          id: factsId,
          className: classes.unscheduledFacts,
          children: (
            <>
              <Caption1 className={eatery ? undefined : classes.visuallyHidden}>
                {label}
              </Caption1>
              <TripAttractionCardFacts attraction={attraction} showMissing />
            </>
          )
        }}
        action={{
          className: classes.unscheduledAdd,
          children: (
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button
                  ref={addButton}
                  id={`itinerary-add-${attraction.attractionId}`}
                  appearance="subtle"
                  size="small"
                  icon={<Add16Regular />}
                  aria-label={`Add ${attraction.name}`}
                  disabledFocusable={scheduleBlocked}
                />
              </MenuTrigger>
              <MenuPopover>
                <MenuList className={classes.dateList}>
                  {days.map((day) => (
                    <MenuItem
                      key={day.id}
                      disabled={scheduleBlocked}
                      onClick={() =>
                        onSchedule(attraction, day, addButton.current)
                      }
                    >
                      {formatDate(day.date)}
                    </MenuItem>
                  ))}
                </MenuList>
              </MenuPopover>
            </Menu>
          )
        }}
      />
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
  onDropMember
}: {
  attractions: Attraction[];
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
  onDropMember?: () => void;
}): ReactElement => {
  const classes = useClasses();
  return (
    <Card
      role="region"
      aria-label="Unscheduled attractions"
      className={classes.unscheduledAttractions}
      onDragOver={(event) => {
        if (!onDropMember) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        if (!onDropMember) return;
        event.preventDefault();
        onDropMember();
      }}
    >
      <CardHeader
        header={
          <Subtitle2 as="h2" className={classes.unscheduledTitle}>
            Unscheduled <Badge color="informative">{attractions.length}</Badge>
          </Subtitle2>
        }
        description={
          attractions.length > 0 ? (
            <Caption1 className={classes.unscheduledHint}>
              From your board. Drag one onto a day.
            </Caption1>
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
                            {cards.map((attraction) => (
                              <li key={attraction.attractionId}>
                                <AttractionCard
                                  attraction={attraction}
                                  days={days}
                                  formatDate={formatDate}
                                  scheduleBlocked={scheduleBlocked}
                                  onSchedule={onSchedule}
                                  onGrab={onGrab}
                                  onRelease={onRelease}
                                  onOpenFacts={onOpenFacts}
                                />
                              </li>
                            ))}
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
    </Card>
  );
};
