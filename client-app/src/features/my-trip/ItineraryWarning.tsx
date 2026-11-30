import {
  Button,
  Caption1,
  CounterBadge,
  DialogTrigger,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  makeStyles,
  tokens
} from "@fluentui/react-components";
import { Warning16Regular } from "@fluentui/react-icons";
import type { ReactElement } from "react";
import type {
  AttractionEntry,
  GetItineraryResponse
} from "../../clients/manager";
import { formatItineraryDate } from "./itineraryDateLabel";
import { isAttractionEntry } from "./itineraryEntries";

type EntryWarning = AttractionEntry["warnings"][number];
type Day = GetItineraryResponse["days"][number];

export type WarningRow = {
  entryId: number;
  attractionId?: number;
  date: string;
  subject: string;
  warning: EntryWarning;
};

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
    ...(isAttractionEntry(entry)
      ? (entry.groupedAttractions?.flatMap((member) =>
          member.warnings.map((warning) => ({
            entryId: entry.entryId,
            attractionId: member.attractionId,
            date: day.date,
            subject: member.name,
            warning
          }))
        ) ?? [])
      : [])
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
  onJump?: (row: WarningRow) => void;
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
          {showDate && <Caption1>{formatItineraryDate(row.date)}</Caption1>}
          <ItineraryWarning>{entryWarningLabels[row.warning]}</ItineraryWarning>
          {onJump && (
            <DialogTrigger action="close" disableButtonEnhancement>
              <Button
                size="small"
                disabledFocusable={jumpBlocked}
                onClick={() => onJump(row)}
              >
                Go to entry
              </Button>
            </DialogTrigger>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DayDateWithWarnings({
  day,
  className
}: {
  day: Day;
  className: string;
}): ReactElement {
  const classes = useStyles();
  const number = new Date(day.date).getUTCDate();
  const rows = dayWarningRows(day);
  if (!rows.length)
    return (
      <Text weight="semibold" className={className}>
        {number}
      </Text>
    );

  const count = warningCountLabel(rows.length);
  const label = `${formatItineraryDate(day.date)}: ${count}`;
  return (
    <Popover withArrow positioning="below">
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
        <WarningRows rows={rows} showDate={false} />
      </PopoverSurface>
    </Popover>
  );
}

export function ItineraryWarning({
  children
}: {
  children: string;
}): ReactElement {
  const classes = useStyles();
  return (
    <Caption1 className={classes.warning}>
      <Warning16Regular aria-hidden />
      <span>{children}</span>
    </Caption1>
  );
}
