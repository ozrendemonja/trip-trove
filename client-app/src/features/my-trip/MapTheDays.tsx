import {
  Field,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  Text
} from "@fluentui/react-components";
import type {
  TripRangeImpactResponse,
  TripRangeMovedEntry,
  UpdateTripRangeRequest
} from "../../clients/manager";
import { Flex } from "../../shared/ui/Flex";
import { formatRange, mapEmptyDates } from "./EditTripDetails.utils";
import { clockOffset, localClock } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";

type RangeIntent = NonNullable<UpdateTripRangeRequest["intent"]>;

const formatDateRuns = (dates: string[]): string => {
  let from = dates[0];
  if (!from) return "None";
  let to = from;
  const runs: string[] = [];
  for (const date of dates.slice(1)) {
    if (Date.parse(date) - Date.parse(to) !== 86_400_000) {
      runs.push(formatRange(from, to));
      from = date;
    }
    to = date;
  }
  runs.push(formatRange(from, to));
  return runs.join("; ");
};

const blockerLabels = {
  DAY_NOTE: "Day note",
  ENTRY: "Entry",
  OVERNIGHT_ENTRY: "Overnight entry",
  CLOCK_GAP: "Nonexistent start",
  FIXED_START: "Would push a fixed start",
  START_OFF_DATE: "Would start outside its mapped date",
  END_OUTSIDE_TRIP: "Would end outside the trip",
  OVERLAP: "Would overlap an entry on another date",
  ZONE_POSITION: "Would lose its inherited time zone",
  ALTERNATIVE_BOUNDARY: "Alternative boundary travel",
  ALTERNATIVE_PERIOD_OVERLAP: "Would overlap another alternative period",
  ALTERNATIVE_ZONE: "Would bypass a zone-changing journey"
} satisfies Record<TripRangeImpactResponse["blockers"][number]["kind"], string>;

const dateOf = (clock: string): string => clock.slice(0, 10);
const utcOffset = (offset: string): string =>
  `UTC${offset === "Z" ? "+00:00" : offset}`;

function changedClocks({
  previousStart,
  previousEnd,
  start,
  end,
  startOffsets
}: TripRangeMovedEntry): string | undefined {
  if (!start || !end) return;
  const repeatedStart = startOffsets.length > 0;
  if (
    localClock(previousStart) === localClock(start) &&
    localClock(previousEnd) === localClock(end) &&
    (!repeatedStart || clockOffset(previousStart) === clockOffset(start)) &&
    dateOf(previousStart) === dateOf(previousEnd) &&
    dateOf(start) === dateOf(end)
  )
    return;
  const clockRange = (start: string, end: string): string => {
    const showOffsets =
      repeatedStart || clockOffset(start) !== clockOffset(end);
    const display = (time: string): string =>
      showOffsets
        ? `${localClock(time)} ${utcOffset(clockOffset(time))}`
        : localClock(time);
    const endDate =
      dateOf(start) === dateOf(end)
        ? ""
        : ` (${formatItineraryDate(dateOf(end))})`;
    return `${display(start)}\u2013${display(end)}${endDate}`;
  };
  return `${clockRange(previousStart, previousEnd)} \u2192 ${clockRange(start, end)}`;
}

export function MapTheDays({
  impact,
  proposed,
  pending,
  reviewError,
  onIntentChange,
  onOccurrenceChange
}: {
  impact: TripRangeImpactResponse;
  proposed: UpdateTripRangeRequest;
  pending: boolean;
  reviewError?: string;
  onIntentChange: (intent: RangeIntent) => void;
  onOccurrenceChange: (entryId: number, occurrence: "first" | "second") => void;
}): React.ReactElement {
  const emptyDates =
    impact.intent && !reviewError && mapEmptyDates(impact, proposed);
  return (
    <Flex gap={8}>
      <Text as="h3" weight="semibold">
        Map the days
      </Text>
      <Text>
        <Text weight="semibold">Current:</Text>{" "}
        {formatRange(impact.currentFromDate, impact.currentToDate)}
      </Text>
      <Text>
        <Text weight="semibold">Proposed:</Text>{" "}
        {formatRange(proposed.fromDate, proposed.toDate)}
      </Text>
      {impact.intentRequired ? (
        <Field label="How should these dates change?">
          <RadioGroup
            value={proposed.intent ?? ""}
            disabled={pending}
            onChange={(_event, { value }) => {
              if (value === "SHIFT" || value === "KEEP_DATES")
                onIntentChange(value);
            }}
          >
            <Radio value="SHIFT" label="Shift the itinerary" />
            <Radio value="KEEP_DATES" label="Keep calendar dates" />
          </RadioGroup>
        </Field>
      ) : (
        impact.intent === "SHIFT" && (
          <Text weight="semibold">Shift the itinerary</Text>
        )
      )}
      {emptyDates && (
        <>
          <Text>
            <Text weight="semibold">Added empty dates:</Text>{" "}
            {formatDateRuns(emptyDates.added)}
          </Text>
          <Text>
            <Text weight="semibold">Removed empty dates:</Text>{" "}
            {formatDateRuns(emptyDates.removed)}
          </Text>
        </>
      )}
      {!reviewError &&
        impact.movedDays.map((day) => (
          <Flex gap={4} key={day.fromDate}>
            <Text weight="semibold">
              {formatItineraryDate(day.fromDate)} {"\u2192"}{" "}
              {formatItineraryDate(day.toDate)}
            </Text>
            {day.note && <Text>Day note: {day.note}</Text>}
            {day.entries.map((entry) => {
              const clocks = changedClocks(entry);
              const occurrence = proposed.firstOccurrences?.includes(
                entry.entryId
              )
                ? "first"
                : proposed.secondOccurrences?.includes(entry.entryId)
                  ? "second"
                  : "";
              return (
                <Flex gap={4} key={entry.entryId}>
                  <Text>
                    {entry.name}
                    {clocks && `: ${clocks}`}
                  </Text>
                  {entry.startOffsets.length === 2 && (
                    <Field
                      label={`Choose an occurrence for ${entry.name} at ${localClock(entry.previousStart)} (${entry.timeZone})`}
                    >
                      <RadioGroup
                        value={occurrence}
                        disabled={pending}
                        onChange={(_event, { value }) => {
                          if (value === "first" || value === "second")
                            onOccurrenceChange(entry.entryId, value);
                        }}
                      >
                        <Radio
                          value="first"
                          label={`First occurrence (${utcOffset(entry.startOffsets[0])})`}
                        />
                        <Radio
                          value="second"
                          label={`Second occurrence (${utcOffset(entry.startOffsets[1])})`}
                        />
                      </RadioGroup>
                    </Field>
                  )}
                </Flex>
              );
            })}
          </Flex>
        ))}
      {!reviewError && impact.blockers.length > 0 && (
        <MessageBar intent="warning">
          <MessageBarBody>
            {impact.intent === "SHIFT"
              ? "Edit the itinerary first, or choose different dates."
              : "Keep these dates or move or remove their content first."}
            <ul>
              {impact.blockers.map(
                ({ date, kind, content, clock, timeZone }) => (
                  <li key={`${date}:${kind}:${content}:${clock ?? ""}`}>
                    {formatItineraryDate(date)}:{" "}
                    {kind === "CLOCK_GAP"
                      ? `${content} at ${clock} does not occur in ${timeZone}`
                      : `${blockerLabels[kind]}: ${content}`}
                  </li>
                )
              )}
            </ul>
          </MessageBarBody>
        </MessageBar>
      )}
      {reviewError && (
        <MessageBar intent="error">
          <MessageBarBody>{reviewError}</MessageBarBody>
        </MessageBar>
      )}
      <Text>
        {
          "Bookings won't change. Check the itinerary again manually after changing the dates."
        }
      </Text>
    </Flex>
  );
}
