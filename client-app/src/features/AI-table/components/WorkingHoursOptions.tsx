import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type Ref
} from "react";
import {
  Button,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Text
} from "@fluentui/react-components";
import type { WorkingDayDto } from "../../../clients/manager";
import type { TripDates } from "../../my-trip/domain/Trip.types";
import {
  describeDatedRules,
  formatDayRule,
  formatHoursDate,
  isHoursDate,
  prefillReplacementRule,
  ruleStartingOn,
  validConfirmedRange,
  validateWorkingDay,
  weekdayName,
  weekdays,
  type DatedHours,
  type Weekday,
  type WorkingWeek
} from "../utils/WorkingHours";
import { WorkingDayFields } from "./WorkingWeekDetails";

interface DateFieldProps {
  ref?: Ref<HTMLInputElement>;
  label: string;
  value: string;
  disabled?: boolean;
  error?: string;
  onChange: (value: string) => void;
}

function HoursDateField({
  ref,
  label,
  value,
  disabled,
  error,
  onChange
}: DateFieldProps): ReactElement {
  return (
    <Field
      label={label}
      size="small"
      validationState={error ? "error" : undefined}
      validationMessage={error}
    >
      <Input
        ref={ref}
        type="date"
        size="small"
        min="1990-01-01"
        max="2099-12-31"
        value={value}
        disabled={disabled}
        onChange={(_, data) => onChange(data.value)}
      />
    </Field>
  );
}

interface Props {
  week?: WorkingWeek;
  datedHours: DatedHours;
  tripDates?: TripDates;
  disabled?: boolean;
  onChange: (hours: DatedHours) => void;
}

interface DayRuleEditorProps<Key extends string> {
  days: readonly Key[];
  rules: Record<string, WorkingDayDto>;
  labelsFor: (key: Key) => { summary: string; edit: string; remove: string };
  selected?: Key;
  disabled?: boolean;
  onSelect: (key?: Key) => void;
  onChange: (rules: Record<string, WorkingDayDto>) => void;
}

function DatedDayEditor<Key extends string>({
  days,
  rules,
  labelsFor,
  selected,
  disabled,
  onSelect,
  onChange
}: DayRuleEditorProps<Key>): ReactElement {
  const editor = useRef<HTMLDivElement>(null);
  const selection = selected && rules[selected];
  const hasSelection = !!selection;
  useEffect(() => {
    if (!hasSelection) return;
    const frame = requestAnimationFrame(() => editor.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [selected, hasSelection]);

  const issue = selection && validateWorkingDay(selection);
  const labels = selected && labelsFor(selected);
  return (
    <>
      {days.length > 0 && (
        <div className="attraction-time-actions">
          {days.map((day) => {
            const result = validateWorkingDay(rules[day]);
            return (
              <Button
                key={day}
                type="button"
                size="small"
                appearance="subtle"
                className="working-week-hours"
                disabled={disabled}
                aria-pressed={selected === day}
                onClick={() => onSelect(selected === day ? undefined : day)}
              >
                {labelsFor(day).summary}:{" "}
                {"day" in result ? formatDayRule(result.day) : "Check hours"}
              </Button>
            );
          })}
        </div>
      )}
      {selected && selection && labels && (
        <>
          <WorkingDayFields
            ref={editor}
            key={selected}
            name={labels.edit}
            day={selection}
            issue={issue && "code" in issue ? issue : undefined}
            disabled={disabled}
            onChange={(updated) => onChange({ ...rules, [selected]: updated })}
          />
          <div className="attraction-time-actions">
            <Button
              type="button"
              size="small"
              appearance="subtle"
              disabled={disabled}
              onClick={() => {
                const next = { ...rules };
                delete next[selected];
                onSelect(undefined);
                onChange(next);
              }}
            >
              {labels.remove}
            </Button>
          </div>
        </>
      )}
    </>
  );
}

function SeasonalHours({
  week,
  datedHours,
  tripDates,
  disabled,
  onChange
}: Props): ReactElement {
  const [selected, setSelected] = useState<Weekday>();
  const [editingRange, setEditingRange] = useState(false);
  const effectiveDate = useRef<HTMLInputElement>(null);
  const coverageStart = useRef<HTMLInputElement>(null);
  const { season } = datedHours;
  const setSeason = (next: DatedHours["season"]): void =>
    onChange({ ...datedHours, season: next });

  if (!season) {
    return (
      <div className="attraction-time-actions">
        <Button
          type="button"
          size="small"
          disabled={disabled}
          onClick={() => {
            setSeason({
              coveredFrom: tripDates?.startDate ?? "",
              coveredThrough: tripDates?.endDate ?? "",
              effectiveFrom: "",
              weekdays: {}
            });
            setSelected(undefined);
            setEditingRange(false);
            requestAnimationFrame(() => effectiveDate.current?.focus());
          }}
        >
          Add seasonal change
        </Button>
      </div>
    );
  }

  const availableDays = weekdays.filter((day) => !season.weekdays[day]);
  const confirmedRange = validConfirmedRange(season);
  const tripFrom = tripDates?.startDate;
  const tripThrough = tripDates?.endDate;
  return (
    <div
      className="working-week-details"
      role="group"
      aria-label="Seasonal change"
    >
      <Text size={200} weight="semibold">
        Seasonal change
      </Text>
      {confirmedRange && (
        <Text size={200}>
          Confirmed dates: {formatHoursDate(season.coveredFrom)} to{" "}
          {formatHoursDate(season.coveredThrough)}
        </Text>
      )}
      {confirmedRange &&
        tripFrom &&
        tripThrough &&
        isHoursDate(tripFrom) &&
        isHoursDate(tripThrough) &&
        (tripFrom < season.coveredFrom ||
          tripThrough > season.coveredThrough) && (
          <Text size={200}>
            Current trip: {formatHoursDate(tripFrom)} to{" "}
            {formatHoursDate(tripThrough)}. Dates outside the confirmed range
            are unconfirmed unless a date exception applies.
          </Text>
        )}
      <div className="working-hours-dates">
        <HoursDateField
          ref={effectiveDate}
          label="Effective from"
          value={season.effectiveFrom}
          disabled={disabled}
          error={
            isHoursDate(season.effectiveFrom)
              ? undefined
              : "Choose the date the change starts."
          }
          onChange={(effectiveFrom) => setSeason({ ...season, effectiveFrom })}
        />
        {(editingRange || !confirmedRange) && (
          <>
            <HoursDateField
              ref={coverageStart}
              label="Confirmed from"
              value={season.coveredFrom}
              disabled={disabled}
              error={
                isHoursDate(season.coveredFrom)
                  ? undefined
                  : "Choose the first confirmed date."
              }
              onChange={(coveredFrom) => setSeason({ ...season, coveredFrom })}
            />
            <HoursDateField
              label="Confirmed through"
              value={season.coveredThrough}
              disabled={disabled}
              error={
                !isHoursDate(season.coveredThrough)
                  ? "Choose the last confirmed date."
                  : season.coveredThrough < season.coveredFrom
                    ? "This date must be on or after the first confirmed date."
                    : undefined
              }
              onChange={(coveredThrough) =>
                setSeason({ ...season, coveredThrough })
              }
            />
          </>
        )}
      </div>
      <Text size={200}>Add only the weekdays whose hours change.</Text>
      <DatedDayEditor
        days={weekdays.filter((day) => season.weekdays[day])}
        rules={season.weekdays}
        labelsFor={(day) => {
          const name = weekdayName(day);
          return {
            summary: name,
            edit: `Seasonal ${name}`,
            remove: `Remove seasonal ${name}`
          };
        }}
        selected={selected}
        disabled={disabled}
        onSelect={setSelected}
        onChange={(weekdays) => setSeason({ ...season, weekdays })}
      />
      <div className="attraction-time-actions">
        {availableDays.length > 0 && (
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button type="button" size="small" disabled={disabled}>
                Add weekday
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {availableDays.map((day) => (
                  <MenuItem
                    key={day}
                    onClick={() => {
                      setSeason({
                        ...season,
                        weekdays: {
                          ...season.weekdays,
                          [day]: prefillReplacementRule(week?.[day])
                        }
                      });
                      setSelected(day);
                    }}
                  >
                    {weekdayName(day)}
                  </MenuItem>
                ))}
              </MenuList>
            </MenuPopover>
          </Menu>
        )}
        {confirmedRange && !editingRange && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onClick={() => {
              setEditingRange(true);
              requestAnimationFrame(() => coverageStart.current?.focus());
            }}
          >
            Edit confirmed date range
          </Button>
        )}
        <Button
          type="button"
          size="small"
          appearance="subtle"
          disabled={disabled}
          onClick={() => setSeason(null)}
        >
          Remove seasonal change
        </Button>
      </div>
    </div>
  );
}

function DateExceptions({
  week,
  datedHours,
  disabled,
  onChange
}: Props): ReactElement {
  const [pickedDate, setPickedDate] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>();
  const { exceptions } = datedHours;
  const setExceptions = (next: DatedHours["exceptions"]): void =>
    onChange({ ...datedHours, exceptions: next });
  const addException = (): void => {
    if (!exceptions[pickedDate]) {
      setExceptions({
        ...exceptions,
        [pickedDate]: prefillReplacementRule(
          ruleStartingOn({ week, ...datedHours }, pickedDate)
        )
      });
    }
    setSelectedDate(pickedDate);
    setPickedDate("");
  };
  return (
    <div
      className="working-week-details"
      role="group"
      aria-label="Date exceptions"
    >
      <Text size={200} weight="semibold">
        Date exceptions
      </Text>
      <Text size={200}>
        An exception replaces all hours and last admissions for that date.
      </Text>
      <DatedDayEditor
        days={Object.keys(exceptions).sort()}
        rules={exceptions}
        labelsFor={(date) => {
          const name = formatHoursDate(date);
          return {
            summary: name,
            edit: name,
            remove: `Remove exception for ${name}`
          };
        }}
        selected={selectedDate}
        disabled={disabled}
        onSelect={setSelectedDate}
        onChange={setExceptions}
      />
      <div className="working-hours-dates">
        <HoursDateField
          label="Exception date"
          value={pickedDate}
          disabled={disabled}
          error={
            pickedDate && !isHoursDate(pickedDate)
              ? "Choose a valid date from 1990 through 2099."
              : undefined
          }
          onChange={setPickedDate}
        />
      </div>
      <div className="attraction-time-actions">
        <Button
          type="button"
          size="small"
          disabled={disabled || !isHoursDate(pickedDate)}
          onClick={addException}
        >
          {exceptions[pickedDate]
            ? "Edit date exception"
            : "Add date exception"}
        </Button>
      </div>
    </div>
  );
}

export function WorkingHoursOptions(props: Props): ReactElement {
  const [reviewingReplacement, setReviewingReplacement] = useState(false);
  const replaceId = useId();
  const replaceButton = useRef<HTMLButtonElement>(null);
  const ruleNames = describeDatedRules(props.datedHours);
  return (
    <div className="working-week-details">
      <SeasonalHours {...props} />
      <DateExceptions {...props} />
      {ruleNames && (
        <>
          <div className="attraction-time-actions">
            <Button
              ref={replaceButton}
              type="button"
              size="small"
              appearance="subtle"
              aria-expanded={reviewingReplacement}
              aria-controls={replaceId}
              disabled={props.disabled}
              onClick={() => setReviewingReplacement(!reviewingReplacement)}
            >
              Replace all hours
            </Button>
          </div>
          <div
            id={replaceId}
            hidden={!reviewingReplacement}
            role="group"
            aria-label="Replace all hours"
          >
            <div className="working-week-details">
              <Text size={200}>
                Saving this replacement removes {ruleNames}. Only the usual week
                remains.
              </Text>
              <div className="attraction-time-actions">
                <Button
                  type="button"
                  size="small"
                  disabled={props.disabled}
                  onClick={() => {
                    props.onChange({ season: null, exceptions: {} });
                    setReviewingReplacement(false);
                  }}
                >
                  Replace with usual week
                </Button>
                <Button
                  type="button"
                  size="small"
                  appearance="subtle"
                  onClick={() => {
                    setReviewingReplacement(false);
                    replaceButton.current?.focus();
                  }}
                >
                  Keep dated rules
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
