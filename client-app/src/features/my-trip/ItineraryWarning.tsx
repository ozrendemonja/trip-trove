import {
  Button,
  Caption1,
  Caption1Strong,
  CounterBadge,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  makeStyles,
  mergeClasses,
  tokens
} from "@fluentui/react-components";
import {
  QuestionCircle16Regular,
  Warning16Regular
} from "@fluentui/react-icons";
import { useState, type ReactElement, type ReactNode } from "react";
import type {
  AttractionEntry,
  GetItineraryResponse
} from "../../clients/manager";
import { isFoodOrDrink } from "../continent/domain/Attraction.types";
import type { ItineraryTarget } from "./Itinerary";
import { clockDate } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import { isAttractionEntry, type ItineraryEntry } from "./itineraryEntries";
import {
  checkGroupedHours,
  checkScheduledHours,
  type ScheduledHoursWarning
} from "./itineraryHoursCheck";

type EntryWarning = AttractionEntry["warnings"][number];
type Day = GetItineraryResponse["days"][number];

type WarningSubject = {
  entryId: number;
  attractionId?: number;
  date: string;
  subject: string;
  hostName?: string;
};

type HoursWarningRow = WarningSubject & {
  attractionId: number;
  alternativeId?: number;
  warning: "WORKING_HOURS";
  result: ScheduledHoursWarning;
};

export type WarningRow =
  (WarningSubject & { warning: EntryWarning }) | HoursWarningRow;

// All warning surfaces share the same saved entry objects until a new read.
const noHoursRows: ReadonlyMap<number, HoursWarningRow> = new Map();
const hoursRows = new WeakMap<
  AttractionEntry,
  ReadonlyMap<number, HoursWarningRow>
>();

export function scheduledHoursRows(
  entry: ItineraryEntry
): ReadonlyMap<number, HoursWarningRow> {
  if (!isAttractionEntry(entry)) return noHoursRows;
  const cached = hoursRows.get(entry);
  if (cached) return cached;

  const rows = new Map<number, HoursWarningRow>();
  const owner = {
    entryId: entry.entryId,
    alternativeId: entry.alternativeId,
    date: clockDate(entry.timing.start)
  };
  const hostWarning = isFoodOrDrink(entry.category)
    ? undefined
    : checkScheduledHours(entry.workingHours, entry.timing);
  if (hostWarning)
    rows.set(entry.attractionId, {
      ...owner,
      attractionId: entry.attractionId,
      subject: entry.name,
      warning: "WORKING_HOURS",
      result: hostWarning
    });

  for (const member of entry.groupedAttractions ?? []) {
    if (isFoodOrDrink(member.category)) continue;
    const result = checkGroupedHours(
      member.workingHours,
      entry.timing,
      member.contributionMinutes
    );
    if (result)
      rows.set(member.attractionId, {
        ...owner,
        attractionId: member.attractionId,
        subject: member.name,
        hostName: entry.name,
        warning: "WORKING_HOURS",
        result
      });
  }
  hoursRows.set(entry, rows);
  return rows;
}

export const dayWarningRows = (day: Day): WarningRow[] =>
  day.entries.flatMap((entry, index) => [
    ...entry.warnings.map((warning) => ({
      entryId: entry.entryId,
      attractionId: isAttractionEntry(entry) ? entry.attractionId : undefined,
      date: day.date,
      subject:
        warning === "MISSING_TRANSFER" && day.entries[index + 1]
          ? `${entry.name} to ${day.entries[index + 1].name}`
          : entry.name,
      warning
    })),
    ...(entry.groupedAttractions?.flatMap((member) =>
      member.warnings.map((warning) => ({
        entryId: entry.entryId,
        attractionId: member.attractionId,
        date: day.date,
        subject: member.name,
        hostName: entry.name,
        warning
      }))
    ) ?? []),
    ...scheduledHoursRows(entry).values()
  ]);

export const entryWarningLabels: Record<EntryWarning, string> = {
  PERMANENTLY_CLOSED: "Permanently closed",
  PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE:
    "Planned length is outside the current visit duration range.",
  UNUSABLE_SOURCE_DURATION: "Missing or invalid visit duration.",
  MISSING_TRANSFER: "Missing transfer"
};

export const warningCountLabel = (count: number): string =>
  `${count} ${count === 1 ? "warning" : "warnings"}`;

const useStyles = makeStyles({
  warning: {
    display: "inline-flex",
    alignItems: "flex-start",
    columnGap: tokens.spacingHorizontalXS,
    color: tokens.colorStatusWarningForeground3,
    "& svg": { flexShrink: 0 }
  },
  uncertain: {
    color: tokens.colorNeutralForeground2
  },
  badge: {
    position: "absolute",
    top: "-4px",
    insetInlineEnd: "-8px"
  },
  details: {
    maxWidth: "min(320px, 85vw)",
    maxHeight: "50dvh",
    overflowY: "auto",
    overflowWrap: "anywhere"
  },
  list: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    listStyleType: "none",
    padding: 0,
    margin: `${tokens.spacingVerticalS} 0 0`
  },
  listItem: {
    display: "grid",
    justifyItems: "start",
    gap: tokens.spacingVerticalXXS,
    overflowWrap: "anywhere"
  }
});

export function WarningRows({
  rows,
  showDate = true,
  onJump,
  jumpBlocked
}: {
  rows: WarningRow[];
  showDate?: boolean;
  onJump?: (target: ItineraryTarget) => void;
  jumpBlocked?: boolean;
}): ReactElement {
  const classes = useStyles();
  return (
    <ul className={classes.list}>
      {rows.map((row) => (
        <li
          className={classes.listItem}
          key={`${row.entryId}:${row.attractionId}:${row.warning}`}
        >
          <Text weight="semibold">{row.subject}</Text>
          {row.hostName && <Caption1>In {row.hostName}</Caption1>}
          {showDate && <Caption1>{formatItineraryDate(row.date)}</Caption1>}
          {row.warning === "WORKING_HOURS" ? (
            <WorkingHoursWarning warning={row.result} />
          ) : (
            <ItineraryWarning>
              {entryWarningLabels[row.warning]}
            </ItineraryWarning>
          )}
          {onJump && (
            <Button
              size="small"
              aria-label={`Go to entry: ${row.subject}`}
              disabledFocusable={jumpBlocked}
              onClick={() =>
                onJump({
                  date: row.date,
                  entryId: row.entryId,
                  focusAttractionId:
                    row.hostName !== undefined ? row.attractionId : undefined
                })
              }
            >
              Go to entry
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

type DayWarningProps = {
  day: Day;
  className: string;
  onJump: (target: ItineraryTarget) => void;
  jumpBlocked: boolean;
};

export function DayDateWithWarnings(props: DayWarningProps): ReactElement {
  const { day, className } = props;
  const number = new Date(day.date).getUTCDate();
  const rows = dayWarningRows(day);
  if (!rows.length)
    return (
      <Text weight="semibold" className={className}>
        {number}
      </Text>
    );

  return <DayWarningPopover {...props} number={number} rows={rows} />;
}

function DayWarningPopover({
  day,
  className,
  onJump,
  jumpBlocked,
  number,
  rows
}: DayWarningProps & { number: number; rows: WarningRow[] }): ReactElement {
  const classes = useStyles();
  const [open, setOpen] = useState(false);
  const count = warningCountLabel(rows.length);
  const label = `${formatItineraryDate(day.date)}: ${count}`;
  return (
    <Popover
      withArrow
      positioning="below"
      open={open}
      onOpenChange={(_event, data) => setOpen(data.open)}
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          size="small"
          appearance="subtle"
          shape="circular"
          className={className}
          aria-label={label}
          aria-haspopup="dialog"
          title={count}
        >
          {number}
          <CounterBadge
            aria-hidden
            color="danger"
            size="small"
            className={classes.badge}
            count={rows.length}
          />
        </Button>
      </PopoverTrigger>
      <PopoverSurface
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        className={classes.details}
      >
        <Text weight="semibold">{count}</Text>
        <WarningRows
          rows={rows}
          showDate={false}
          jumpBlocked={jumpBlocked}
          onJump={(target) => {
            setOpen(false);
            onJump(target);
          }}
        />
      </PopoverSurface>
    </Popover>
  );
}

export function ItineraryWarning({
  children,
  uncertain = false
}: {
  children: ReactNode;
  uncertain?: boolean;
}): ReactElement {
  const classes = useStyles();
  const Icon = uncertain ? QuestionCircle16Regular : Warning16Regular;
  return (
    <Caption1
      className={mergeClasses(classes.warning, uncertain && classes.uncertain)}
    >
      <Icon aria-hidden />
      <span>{children}</span>
    </Caption1>
  );
}

export function WorkingHoursWarning({
  warning
}: {
  warning: ScheduledHoursWarning;
}): ReactElement {
  const classes = useStyles();
  const conflict = warning.kind === "conflict";
  return (
    <ItineraryWarning uncertain={!conflict}>
      <Caption1Strong>
        {conflict ? "Definite conflict:" : "Cannot verify:"}
      </Caption1Strong>{" "}
      {(conflict ? warning.reasons : warning.limits).join(" ")}
      {conflict && warning.limits.length > 0 && (
        <Caption1 block className={classes.uncertain}>
          Cannot verify: {warning.limits.join(" ")}
        </Caption1>
      )}
    </ItineraryWarning>
  );
}
