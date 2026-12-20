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
  ToggleButton,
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

export type WeekView = "all-fields" | readonly Weekday[];

interface Props {
  week: WorkingWeek;
  groups: WorkingWeekGroup[];
  issues: readonly WorkingWeekIssue[];
  disabled?: boolean;
  view: WeekView;
  onSelect: (days: readonly Weekday[]) => void;
  onChange: (week: WorkingWeek) => void;
}

interface WeekRow {
  label: string;
  showAdmission: boolean;
  copyFrom?: { label: string; day: WorkingDayDto };
}

interface OpeningProps {
  period: OpeningPeriodDto;
  number: number;
  row?: WeekRow & { menu: ReactElement };
  issue?: OpeningPeriodIssue;
  disabled?: boolean;
  onChange: (period: OpeningPeriodDto) => void;
  onRemove?: () => void;
}

function OpeningFields({
  period,
  number,
  row,
  issue,
  disabled,
  onChange,
  onRemove
}: OpeningProps): ReactElement {
  const admissionRef = useRef<HTMLInputElement>(null);
  const opens = period.span ? "00:00" : (period.opens ?? "");
  const closes = period.span ? "24:00" : (period.closes ?? "");
  const { lastAdmission } = period;
  const showAdmission = row?.showAdmission ?? lastAdmission !== undefined;
  const validationFor = (
    field: OpeningPeriodIssue["field"]
  ): Pick<FieldProps, "validationState" | "validationMessage"> =>
    issue?.field === field
      ? {
          validationState: "error",
          validationMessage: workingHoursIssueCopy[issue.code]
        }
      : {};

  const removeOpening = onRemove && (
    <Button
      type="button"
      size="small"
      appearance="subtle"
      icon={<Dismiss16Regular />}
      aria-label="Remove opening"
      title="Remove opening"
      disabled={disabled}
      onClick={onRemove}
    >
      {row ? undefined : "Remove opening"}
    </Button>
  );
  const simpleRange = row && !showAdmission;
  return (
    <div
      className="working-week-details working-week-opening"
      role="group"
      aria-label={`Opening ${number}`}
    >
      <div
        className={row ? "working-week-row" : "working-week-clocks"}
        data-range={simpleRange}
      >
        {row && (
          <Text size={200} weight="semibold">
            {number === 1 && row.label}
          </Text>
        )}
        <Field
          label={row ? undefined : "Opens"}
          size="small"
          {...validationFor("opens")}
        >
          <Input
            aria-label="Opens"
            size="small"
            value={opens}
            disabled={disabled}
            placeholder="HH:mm"
            onChange={(_, { value }) =>
              onChange({ opens: value, closes, lastAdmission })
            }
          />
        </Field>
        {simpleRange && <span aria-hidden="true">&rarr;</span>}
        <Field
          label={row ? undefined : "Closes"}
          size="small"
          {...validationFor("closes")}
        >
          <Input
            aria-label="Closes"
            size="small"
            value={closes}
            disabled={disabled}
            placeholder="HH:mm"
            onChange={(_, { value }) =>
              onChange({ opens, closes: value, lastAdmission })
            }
          />
        </Field>
        {showAdmission && (
          <Field
            label={row ? undefined : "Last admission"}
            size="small"
            {...validationFor("lastAdmission")}
          >
            <Input
              ref={admissionRef}
              aria-label="Last admission"
              size="small"
              value={lastAdmission ?? ""}
              disabled={disabled}
              placeholder={row ? "-" : "Optional"}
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
        {row && (number === 1 ? row.menu : removeOpening)}
      </div>
      {!row && (!showAdmission || removeOpening) && (
        <div className="attraction-time-actions">
          {!showAdmission && (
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
          {removeOpening}
        </div>
      )}
    </div>
  );
}

interface DayFieldsProps {
  ref?: Ref<HTMLDivElement>;
  day: WorkingDayDto;
  name: string;
  row?: WeekRow & { onShowAdmission: () => void };
  issue?: WorkingDayIssue;
  disabled?: boolean;
  onChange: (day: WorkingDayDto) => void;
}

export function WorkingDayFields({
  ref,
  day,
  name,
  row,
  issue,
  disabled,
  onChange
}: DayFieldsProps): ReactElement {
  const optionsRef = useRef<HTMLButtonElement>(null);
  const periods = day.periods ?? [];
  const removeOpening = (index: number): void => {
    optionsRef.current?.focus();
    onChange({ periods: periods.filter((_, i) => i !== index) });
  };
  const menu = (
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
          {(!row || periods.length > 0 || row.copyFrom) && (
            <MenuItem onClick={() => onChange({ periods: [...periods, {}] })}>
              {row && !periods.length ? "Set hours" : "Add opening"}
            </MenuItem>
          )}
          {row && !row.showAdmission && periods.length > 0 && (
            <MenuItem onClick={row.onShowAdmission}>Last admission</MenuItem>
          )}
          {row && periods.length > 1 && (
            <MenuItem onClick={() => removeOpening(0)}>
              Remove first opening
            </MenuItem>
          )}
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
  );

  return (
    <div
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className="working-week-details working-week-day"
      role="group"
      aria-label={`Edit ${name}`}
    >
      {(!row || !periods.length) && (
        <div
          className={
            row
              ? "working-week-row working-week-off"
              : "attraction-time-actions"
          }
        >
          <Text size={200} weight="semibold">
            {row?.label ?? name}
          </Text>
          {day.state && (
            <Text size={200}>
              {day.state === "CLOSED" ? "Closed" : "Unknown"}
            </Text>
          )}
          {row && (
            <Button
              type="button"
              className="working-week-fill"
              appearance="subtle"
              size="small"
              disabled={disabled}
              onClick={() => onChange(row.copyFrom?.day ?? { periods: [{}] })}
            >
              {row.copyFrom ? `Same as ${row.copyFrom.label}` : "+ Hours"}
            </Button>
          )}
          {menu}
        </div>
      )}
      {issue?.code === "missing-opening" && (
        <Text size={200} role="status" className="attraction-time-error">
          {workingHoursIssueCopy[issue.code]}
        </Text>
      )}
      {periods.map((period, index) => (
        <OpeningFields
          key={index}
          period={period}
          number={index + 1}
          row={row && { ...row, menu }}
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
          onRemove={periods.length > 1 ? () => removeOpening(index) : undefined}
        />
      ))}
      {!row && periods.length > 1 && (
        <Text size={200}>
          Choose the opening that last admission applies to.
        </Text>
      )}
    </div>
  );
}

export function WorkingWeekDetails({
  week,
  groups,
  issues,
  disabled,
  view,
  onSelect,
  onChange
}: Props): ReactElement {
  const [admissionRequested, setAdmissionRequested] = useState(false);
  const fullWeek = view === "all-fields";
  const selected = fullWeek ? [] : view;
  const periods = selected.length ? week[selected[0]].periods : undefined;
  const showAdmission =
    fullWeek ||
    (!!periods?.length &&
      (admissionRequested ||
        periods.some((period) => period.lastAdmission !== undefined)));
  const editors = fullWeek
    ? weekdays.map((day) => [day])
    : selected.length
      ? [selected]
      : [];
  const select = (days: readonly Weekday[]): void => {
    setAdmissionRequested(false);
    onSelect(days.join() === selected.join() ? [] : days);
  };
  const changeDays = (
    days: readonly Weekday[],
    updated: WorkingDayDto
  ): void => {
    if (updated.state) setAdmissionRequested(false);
    const next = { ...week };
    for (const key of days) next[key] = updated;
    onChange(next);
  };
  const copySource = (target: Weekday): WeekRow["copyFrom"] => {
    const index = weekdays.indexOf(target);
    const source = [
      ...weekdays.slice(0, index).reverse(),
      ...weekdays.slice(index + 1)
    ].find(
      (day) =>
        week[day].periods?.length &&
        !issues.some(({ weekday }) => weekday === day)
    );
    return source && { label: formatWeekdays([source]), day: week[source] };
  };

  return (
    <div className={fullWeek ? "working-week-grid" : "working-week-stamps"}>
      {!fullWeek &&
        groups.map(({ days, hours }) => (
          <div
            className="working-week-group"
            key={days[0]}
            data-state={week[days[0]].state ?? "OPEN"}
          >
            <div className="working-week-days">
              {days.map((key) => (
                <ToggleButton
                  key={key}
                  type="button"
                  size="small"
                  appearance="subtle"
                  aria-label={weekdayName(key)}
                  title={`Edit ${formatWeekdays([key])} only: ${hours}`}
                  checked={selected.includes(key)}
                  disabled={disabled}
                  onClick={() => select([key])}
                >
                  {formatWeekdays([key])}
                </ToggleButton>
              ))}
            </div>
            <div className="working-week-value">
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
          </div>
        ))}
      {showAdmission && (
        <div
          className="working-week-row working-week-header"
          aria-hidden="true"
        >
          <Text size={200}>Day</Text>
          <Text size={200}>Opens</Text>
          <Text size={200}>Closes</Text>
          <Text size={200}>Last admission</Text>
        </div>
      )}
      {editors.map((days) => (
        <WorkingDayFields
          key={days.join()}
          day={week[days[0]]}
          name={days.length === 1 ? weekdayName(days[0]) : formatWeekdays(days)}
          row={{
            label:
              days.length === weekdays.length
                ? "Mon-Sun"
                : formatWeekdays(days),
            showAdmission,
            onShowAdmission: () => setAdmissionRequested(true),
            copyFrom: week[days[0]].state ? copySource(days[0]) : undefined
          }}
          issue={issues.find(({ weekday }) => weekday === days[0])}
          disabled={disabled}
          onChange={(updated) => changeDays(days, updated)}
        />
      ))}
    </div>
  );
}
