import {
  Button,
  Caption1,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  tokens
} from "@fluentui/react-components";
import {
  BuildingBank16Regular,
  DrinkCoffee16Regular,
  Food16Regular,
  PersonWalking16Regular
} from "@fluentui/react-icons";
import { useState, type ReactElement } from "react";
import type { ItineraryDayStatisticsResponse } from "../../clients/manager";
import { readableFactValue } from "./AttractionFactsDialog";
import { durationLabel, localClock } from "./itineraryClocks";
import { useClasses } from "./ItineraryDayStatistics.styles";

const kilometres = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 3
});
const estimatedKilometres = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});

export function ItineraryDayStatistics({
  statistics: stats
}: {
  statistics: ItineraryDayStatisticsResponse;
}): ReactElement {
  const classes = useClasses();
  const [active, setActive] = useState<
    "sights" | "walking" | "rest" | "meals"
  >();
  const rest = stats.mealMinutes + stats.freeMinutes;
  const distance = stats.walkingDistanceEstimated
    ? `\u2248${estimatedKilometres.format(stats.walkingDistanceKm)} km`
    : `${kilometres.format(stats.walkingDistanceKm)} km`;
  const figures = [
    {
      key: "sights",
      label: "Visiting attractions",
      title: "Visiting attractions",
      Icon: BuildingBank16Regular,
      value: durationLabel(stats.sightseeingMinutes),
      detail: stats.attractionTypes.length ? (
        <ul className={classes.list}>
          {stats.attractionTypes.map(({ category, count }) => (
            <li key={category} className={classes.detailRow}>
              <span>{readableFactValue(category)}</span>
              <span>{count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Caption1 as="p">No attractions yet.</Caption1>
      )
    },
    {
      key: "walking",
      label: "Walking distance",
      title: "Getting around",
      Icon: PersonWalking16Regular,
      value: distance,
      detail: (
        <>
          <dl className={classes.list}>
            <div className={classes.detailRow}>
              <dt>Walking</dt>
              <dd>{`${durationLabel(stats.walkingMinutes)} · ${distance}`}</dd>
            </div>
            <div className={classes.detailRow}>
              <dt>Rides</dt>
              <dd>{durationLabel(stats.rideMinutes)}</dd>
            </div>
          </dl>
          {stats.walkingDistanceEstimated && (
            <Caption1 as="p">
              Walks without a distance are estimated at 4.5 km/h.
            </Caption1>
          )}
        </>
      )
    },
    {
      key: "rest",
      label: "Rest",
      title: "Rest",
      Icon: DrinkCoffee16Regular,
      value: durationLabel(rest),
      detail: (
        <dl className={classes.list}>
          <div className={classes.detailRow}>
            <dt>Meals</dt>
            <dd>{durationLabel(stats.mealMinutes)}</dd>
          </div>
          <div className={classes.detailRow}>
            <dt>Free time</dt>
            <dd>{durationLabel(stats.freeMinutes)}</dd>
          </div>
        </dl>
      )
    },
    {
      key: "meals",
      label: "Meals",
      title: "Meals",
      Icon: Food16Regular,
      value: `${stats.meals.length} ${stats.meals.length === 1 ? "meal" : "meals"}`,
      detail: stats.meals.length ? (
        <ul className={classes.list}>
          {stats.meals.map(({ name, start, hostName }, index) => (
            <li key={`${start}-${name}-${index}`} className={classes.detailRow}>
              <span>
                {name}
                {hostName && (
                  <Caption1 className={classes.mealHost}>
                    In the {hostName} visit
                  </Caption1>
                )}
              </span>
              <time dateTime={start}>{localClock(start)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <Caption1 as="p">No meals yet.</Caption1>
      )
    }
  ] as const;
  const split = [
    {
      label: "Visiting attractions",
      minutes: stats.sightseeingMinutes,
      color: tokens.colorBrandBackground
    },
    {
      label: "Walking",
      minutes: stats.walkingMinutes,
      color: tokens.colorPaletteTealBorderActive
    },
    {
      label: "Rides",
      minutes: stats.rideMinutes,
      color: tokens.colorPalettePurpleBorderActive
    },
    { label: "Rest", minutes: rest, color: tokens.colorNeutralStroke1 }
  ].map((segment) => ({
    ...segment,
    description: `${segment.label}: ${durationLabel(segment.minutes)}`
  }));
  return (
    <div>
      <div className={classes.figures}>
        {figures.map(({ key, label, title, Icon, value, detail }) => (
          <Popover
            key={key}
            open={active === key}
            onOpenChange={(_event, { open }) =>
              setActive((current) =>
                open ? key : current === key ? undefined : current
              )
            }
            positioning="below"
            withArrow
          >
            <PopoverTrigger disableButtonEnhancement>
              <Button
                size="small"
                appearance="subtle"
                className={classes.figure}
                icon={<Icon />}
                title={label}
                aria-label={`${label}: ${value}`}
                aria-haspopup="dialog"
              >
                {value}
              </Button>
            </PopoverTrigger>
            <PopoverSurface
              role="dialog"
              aria-label={title}
              tabIndex={-1}
              className={classes.detail}
            >
              <Text weight="semibold">{title}</Text>
              {detail}
            </PopoverSurface>
          </Popover>
        ))}
      </div>
      <div
        className={classes.split}
        role="img"
        aria-label={`Time split: ${split.map(({ description }) => description).join(", ")}`}
      >
        {split
          .filter(({ minutes }) => minutes > 0)
          .map(({ label, description, minutes, color }) => (
            <span
              key={label}
              style={{ flexGrow: minutes, backgroundColor: color }}
              title={description}
            />
          ))}
      </div>
    </div>
  );
}
