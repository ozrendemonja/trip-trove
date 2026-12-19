import { useRef, useState, type ReactElement, type Ref } from "react";
import {
  Button,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Text,
  type FieldProps
} from "@fluentui/react-components";
import {
  Dismiss16Regular,
  MoreHorizontal16Regular
} from "@fluentui/react-icons";
import type { OpeningPeriodDto, WorkingDayDto } from "../../../clients/manager";
import {
  formatWeekdays,
  weekdayName,
  weekdays,
  type OpeningPeriodIssue,
  type Weekday,
  type WorkingDayIssue,
  type WorkingWeek,
  type WorkingWeekGroup,
  type WorkingWeekIssue
} from "../utils/WorkingHours";

export const workingHoursIssueCopy = {
  "missing-opening": "Add an opening or mark the day closed or unknown.",
  "opening-clock": "Enter an opening time, for example 09:00.",
  "closing-clock": "Enter a closing time, for example 17:00.",
  "equal-clocks":
    "Opening and closing must differ. Use 00:00 and 24:00 for a whole day.",
  "admission-clock":
    "Enter last admission as a local clock minute, for example 17:00.",
  "admission-range":
    "Last admission must be at or after opening and before closing. Correct or remove it."
} satisfies Record<WorkingWeekIssue["code"], string>;

interface Props {
  week: WorkingWeek;
  groups: WorkingWeekGroup[];
  issues: readonly WorkingWeekIssue[];
  disabled?: boolean;
  onChange: (week: WorkingWeek) => void;
  onUndo?: () => void;
}

interface OpeningProps {
  period: OpeningPeriodDto;
  number: number;
  issue?: OpeningPeriodIssue;
  disabled?: boolean;
  onChange: (period: OpeningPeriodDto) => void;
  onRemove?: () => void;
}

function OpeningFields({
  period,
  number,
  issue,
  disabled,
  onChange,
  onRemove
}: OpeningProps): ReactElement {
  const admissionRef = useRef<HTMLInputElement>(null);
  const opens = period.span ? "00:00" : (period.opens ?? "");
  const closes = period.span ? "24:00" : (period.closes ?? "");
  const { lastAdmission } = period;
  const validationFor = (
    field: OpeningPeriodIssue["field"]
  ): Pick<FieldProps, "validationState" | "validationMessage"> =>
    issue?.field === field
      ? {
          validationState: "error",
          validationMessage: workingHoursIssueCopy[issue.code]
        }
      : {};

  return (
    <div
      className="working-week-details working-week-opening"
      role="group"
      aria-label={`Opening ${number}`}
    >
      <div className="working-week-clocks">
        <Field label="Opens" size="small" {...validationFor("opens")}>
          <Input
            size="small"
            value={opens}
            disabled={disabled}
            placeholder="HH:mm"
            onChange={(_, { value }) =>
              onChange({ opens: value, closes, lastAdmission })
            }
          />
        </Field>
        <Field label="Closes" size="small" {...validationFor("closes")}>
          <Input
            size="small"
            value={closes}
            disabled={disabled}
            placeholder="HH:mm"
            onChange={(_, { value }) =>
              onChange({ opens, closes: value, lastAdmission })
            }
          />
        </Field>
        {lastAdmission !== undefined && (
          <Field
            label="Last admission"
            size="small"
            {...validationFor("lastAdmission")}
          >
            <Input
              ref={admissionRef}
              size="small"
              value={lastAdmission}
              disabled={disabled}
              placeholder="Optional"
              contentAfter={
                lastAdmission && (
                  <Button
                    type="button"
                    size="small"
                    appearance="subtle"
                    icon={<Dismiss16Regular />}
                    aria-label="Remove last admission"
                    disabled={disabled}
                    onClick={() => {
                      onChange({ ...period, lastAdmission: "" });
                      admissionRef.current?.focus();
                    }}
                  />
                )
              }
              onChange={(_, { value }) =>
                onChange({ ...period, lastAdmission: value })
              }
            />
          </Field>
        )}
      </div>
      {(lastAdmission === undefined || onRemove) && (
        <div className="attraction-time-actions">
          {lastAdmission === undefined && (
            <Button
              type="button"
              size="small"
              appearance="subtle"
              disabled={disabled}
              onClick={() => {
                onChange({ ...period, lastAdmission: "" });
                requestAnimationFrame(() => admissionRef.current?.focus());
              }}
            >
              Add last admission
            </Button>
          )}
          {onRemove && (
            <Button
              type="button"
              size="small"
              appearance="subtle"
              icon={<Dismiss16Regular />}
              disabled={disabled}
              onClick={onRemove}
            >
              Remove opening
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

interface DayFieldsProps {
  ref?: Ref<HTMLDivElement>;
  day: WorkingDayDto;
  name: string;
  issue?: WorkingDayIssue;
  disabled?: boolean;
  onChange: (day: WorkingDayDto) => void;
}

export function WorkingDayFields({
  ref,
  day,
  name,
  issue,
  disabled,
  onChange
}: DayFieldsProps): ReactElement {
  const optionsRef = useRef<HTMLButtonElement>(null);
  const periods = day.periods ?? [];

  return (
    <div
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className="working-week-details working-week-day"
      role="group"
      aria-label={`Edit ${name}`}
    >
      <div className="attraction-time-actions">
        <Text size={200} weight="semibold">
          {name}
        </Text>
        {day.state && (
          <Text size={200}>
            {day.state === "CLOSED" ? "Closed" : "Unknown"}
          </Text>
        )}
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button
              type="button"
              ref={optionsRef}
              size="small"
              appearance="subtle"
              icon={<MoreHorizontal16Regular />}
              aria-label={`Options for ${name}`}
              disabled={disabled}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => onChange({ periods: [...periods, {}] })}>
                Add opening
              </MenuItem>
              <MenuItem
                onClick={() =>
                  onChange({ periods: [...periods, { span: "00-24" }] })
                }
              >
                {periods.length ? "Add all-day opening" : "Open 24 hours"}
              </MenuItem>
              <MenuItem onClick={() => onChange({ state: "CLOSED" })}>
                Closed
              </MenuItem>
              <MenuItem onClick={() => onChange({ state: "UNKNOWN" })}>
                Unknown
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      {issue?.code === "missing-opening" && (
        <Text size={200} role="status" className="attraction-time-error">
          {workingHoursIssueCopy[issue.code]}
        </Text>
      )}
      {periods.length > 1 && (
        <Text size={200}>
          Choose the opening that last admission applies to.
        </Text>
      )}
      {periods.map((period, index) => (
        <OpeningFields
          key={index}
          period={period}
          number={index + 1}
          issue={
            issue && "opening" in issue && issue.opening === index
              ? issue
              : undefined
          }
          disabled={disabled}
          onChange={(updated) =>
            onChange({
              periods: periods.map((item, i) => (i === index ? updated : item))
            })
          }
          onRemove={
            periods.length > 1
              ? () => {
                  optionsRef.current?.focus();
                  onChange({ periods: periods.filter((_, i) => i !== index) });
                }
              : undefined
          }
        />
      ))}
    </div>
  );
}

export function WorkingWeekDetails({
  week,
  groups,
  issues,
  disabled,
  onChange,
  onUndo
}: Props): ReactElement {
  const [selected, setSelected] = useState<readonly Weekday[]>([]);
  const [fullWeek, setFullWeek] = useState(false);
  const viewRef = useRef<HTMLButtonElement>(null);
  const editors = fullWeek
    ? weekdays.map((day) => [day])
    : selected.length
      ? [selected]
      : [];
  const select = (days: readonly Weekday[]): void => {
    setSelected(days.join() === selected.join() ? [] : days);
  };
  const changeDays = (
    days: readonly Weekday[],
    updated: WorkingDayDto
  ): void => {
    const next = { ...week };
    for (const key of days) next[key] = updated;
    onChange(next);
  };

  return (
    <div className="working-week-details">
      <div className="attraction-time-actions">
        <Button
          ref={viewRef}
          type="button"
          size="small"
          appearance="subtle"
          onClick={() => {
            setFullWeek(!fullWeek);
            setSelected([]);
          }}
        >
          {fullWeek ? "Group matching days" : "Show all fields"}
        </Button>
        {onUndo && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onClick={() => {
              viewRef.current?.focus();
              setSelected([]);
              onUndo();
            }}
          >
            Undo day edits
          </Button>
        )}
      </div>
      {!fullWeek &&
        groups.map(({ days, hours }) => (
          <div className="working-week-group" key={days[0]}>
            <div className="working-week-days">
              {days.map((key) => (
                <Button
                  key={key}
                  type="button"
                  size="small"
                  appearance={selected.includes(key) ? "secondary" : "subtle"}
                  aria-label={weekdayName(key)}
                  aria-pressed={selected.includes(key)}
                  disabled={disabled}
                  onClick={() => select([key])}
                >
                  {weekdayName(key).slice(0, 3)}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              className="working-week-hours"
              size="small"
              appearance="subtle"
              title={`Edit ${formatWeekdays(days)} hours`}
              aria-pressed={days.join() === selected.join()}
              disabled={disabled}
              onClick={() => select(days)}
            >
              {hours}
            </Button>
          </div>
        ))}
      {editors.map((days) => (
        <WorkingDayFields
          key={days.join()}
          day={week[days[0]]}
          name={days.length === 1 ? weekdayName(days[0]) : formatWeekdays(days)}
          issue={issues.find(({ weekday }) => weekday === days[0])}
          disabled={disabled}
          onChange={(updated) => changeDays(days, updated)}
        />
      ))}
    </div>
  );
}
