import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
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
  formatDayRule,
  formatWeekdays,
  weekdayName,
  weekdays,
  type OpeningPeriodIssue,
  type Weekday,
  type WorkingDayDraft,
  type WorkingDayIssue,
  type WorkingWeekDraft,
  type WorkingWeekResolution,
  type WorkingWeekIssue
} from "../utils/WorkingHours";

export const workingHoursIssueCopy = {
  "day-range":
    "Enter a range such as 09-17, or mark the day closed or unknown.",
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
  week: WorkingWeekDraft;
  resolution: WorkingWeekResolution;
  disabled?: boolean;
  view: WeekView;
  onSelect: (days: readonly Weekday[]) => void;
  onSubmitKey: KeyboardEventHandler<HTMLInputElement>;
  onChange: (week: WorkingWeekDraft) => void;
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

function DayOptions({
  ref,
  name,
  disabled,
  children
}: {
  ref?: Ref<HTMLButtonElement>;
  name: string;
  disabled?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button
          type="button"
          ref={ref}
          size="small"
          appearance="subtle"
          icon={<MoreHorizontal16Regular />}
          aria-label={`Options for ${name}`}
          disabled={disabled}
        />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>{children}</MenuList>
      </MenuPopover>
    </Menu>
  );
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
    <DayOptions ref={optionsRef} name={name} disabled={disabled}>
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
        onClick={() => onChange({ periods: [...periods, { span: "00-24" }] })}
      >
        {periods.length ? "Add all-day opening" : "Open 24 hours"}
      </MenuItem>
      <MenuItem onClick={() => onChange({ state: "CLOSED" })}>Closed</MenuItem>
      <MenuItem onClick={() => onChange({ state: "UNKNOWN" })}>
        Unknown
      </MenuItem>
    </DayOptions>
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

function WeekRangeRow({
  name,
  label,
  value,
  state,
  invalid,
  disabled,
  copyFrom,
  onToggle,
  onDetails,
  onSubmitKey,
  onChange
}: {
  name: string;
  label: string;
  value: string;
  state?: WorkingDayDto["state"];
  invalid: boolean;
  disabled?: boolean;
  copyFrom?: WeekRow["copyFrom"];
  onToggle?: () => void;
  onDetails?: () => void;
  onSubmitKey: KeyboardEventHandler<HTMLInputElement>;
  onChange: (day: WorkingDayDraft) => void;
}): ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = !!onToggle;
  useLayoutEffect(() => {
    if (!selected) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [name, selected]);

  return (
    <div
      className="working-week-group working-week-row working-week-range-row"
      data-state={state ?? "OPEN"}
      role="group"
      aria-label={`Edit ${name}`}
    >
      {onToggle ? (
        <div className="working-week-days">
          <ToggleButton
            type="button"
            size="small"
            appearance="subtle"
            aria-label={name}
            checked
            disabled={disabled}
            onClick={onToggle}
          >
            {label}
          </ToggleButton>
        </div>
      ) : (
        <Text size={200} weight="semibold">
          {label}
        </Text>
      )}
      <Field size="small" validationState={invalid ? "error" : undefined}>
        <Input
          ref={inputRef}
          size="small"
          aria-label={`Hours for ${name}`}
          placeholder="09-17"
          value={value}
          disabled={disabled}
          onKeyDown={onSubmitKey}
          onChange={(_, data) => onChange(data.value)}
        />
      </Field>
      <DayOptions name={name} disabled={disabled}>
        {onDetails && <MenuItem onClick={onDetails}>Opening details</MenuItem>}
        {copyFrom && (
          <MenuItem onClick={() => onChange(copyFrom.day)}>
            Same as {copyFrom.label}
          </MenuItem>
        )}
        <MenuItem onClick={() => onChange({ periods: [{ span: "00-24" }] })}>
          Open 24 hours
        </MenuItem>
        <MenuItem onClick={() => onChange({ state: "CLOSED" })}>
          Closed
        </MenuItem>
        <MenuItem onClick={() => onChange({ state: "UNKNOWN" })}>
          Unknown
        </MenuItem>
      </DayOptions>
    </div>
  );
}

export function WorkingWeekDetails({
  week,
  resolution: { groups, issues, dayRules },
  disabled,
  view,
  onSelect,
  onSubmitKey,
  onChange
}: Props): ReactElement {
  const [admissionRequested, setAdmissionRequested] = useState(false);
  const [openingDetails, setOpeningDetails] = useState(false);
  const stamps = useRef<Partial<Record<Weekday, HTMLElement | null>>>({});
  const detailedDay = useRef<HTMLDivElement>(null);
  const fullWeek = view === "all-fields";
  const selected = fullWeek ? [] : view;
  const selection = selected.length ? dayRules[selected[0]] : undefined;
  const issueFor = (day: Weekday): WorkingWeekIssue | undefined =>
    issues.find(({ weekday }) => weekday === day);
  const compact =
    selected.length > 0 &&
    (!selection ||
      (!openingDetails && selected.length === 1 && !issueFor(selected[0])));
  const periods = compact ? undefined : selection?.periods;
  const showAdmission =
    fullWeek ||
    (!!periods?.length &&
      (admissionRequested ||
        periods.some((period) => period.lastAdmission !== undefined)));
  const editors = fullWeek
    ? weekdays.map((day) => [day])
    : selected.length && !compact
      ? [selected]
      : [];
  const select = (days: readonly Weekday[]): void => {
    setAdmissionRequested(false);
    setOpeningDetails(false);
    onSelect(days.join() === selected.join() ? [] : days);
  };
  const changeDays = (
    days: readonly Weekday[],
    updated: WorkingDayDraft
  ): void => {
    if (typeof updated !== "string" && updated.state)
      setAdmissionRequested(false);
    const next = { ...week };
    for (const key of days) next[key] = updated;
    onChange(next);
  };
  const copySource = (target: Weekday): WeekRow["copyFrom"] => {
    const index = weekdays.indexOf(target);
    for (const day of [
      ...weekdays.slice(0, index).reverse(),
      ...weekdays.slice(index + 1)
    ]) {
      const rule = dayRules[day];
      if (rule?.periods?.length && !issueFor(day))
        return { label: formatWeekdays([day]), day: rule };
    }
  };

  const rangeRow = (
    days: readonly Weekday[],
    active: boolean
  ): ReactElement => {
    const day = days[0];
    const draft = week[day];
    const rule = dayRules[day];
    const name = days.length === 1 ? weekdayName(day) : formatWeekdays(days);
    return (
      <WeekRangeRow
        key={days.join()}
        name={name}
        label={formatWeekdays(days)}
        value={typeof draft === "string" ? draft : formatDayRule(draft)}
        state={rule?.state}
        invalid={!!issueFor(day)}
        disabled={disabled}
        copyFrom={rule?.state ? copySource(day) : undefined}
        onToggle={
          active
            ? () => {
                select(days);
                requestAnimationFrame(() => stamps.current[day]?.focus());
              }
            : undefined
        }
        onDetails={
          active && rule
            ? () => {
                setOpeningDetails(true);
                requestAnimationFrame(() => detailedDay.current?.focus());
              }
            : undefined
        }
        onSubmitKey={onSubmitKey}
        onChange={(updated) => changeDays(days, updated)}
      />
    );
  };

  return (
    <div className={fullWeek ? "working-week-grid" : "working-week-stamps"}>
      {compact && rangeRow(selected, true)}
      {!fullWeek &&
        groups.map(({ days: groupDays, hours }) => {
          const days = compact
            ? groupDays.filter((day) => !selected.includes(day))
            : groupDays;
          if (!days.length) return null;
          return (
            <div
              className="working-week-group"
              key={days[0]}
              data-state={dayRules[days[0]]?.state ?? "OPEN"}
            >
              <div className="working-week-days">
                {days.map((key) => (
                  <ToggleButton
                    key={key}
                    ref={(element) => {
                      stamps.current[key] = element;
                    }}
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
                  title={`Edit ${formatWeekdays(groupDays)} hours`}
                  aria-pressed={groupDays.join() === selected.join()}
                  disabled={disabled}
                  onClick={() => select(groupDays)}
                >
                  {hours}
                </Button>
              </div>
            </div>
          );
        })}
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
      {editors.map((days) => {
        const day = dayRules[days[0]];
        const issue = issueFor(days[0]);
        if (!day) return rangeRow(days, false);
        return (
          <WorkingDayFields
            ref={openingDetails && !fullWeek ? detailedDay : undefined}
            key={days.join()}
            day={day}
            name={
              days.length === 1 ? weekdayName(days[0]) : formatWeekdays(days)
            }
            row={{
              label:
                days.length === weekdays.length
                  ? "Mon-Sun"
                  : formatWeekdays(days),
              showAdmission,
              onShowAdmission: () => setAdmissionRequested(true),
              copyFrom: day.state ? copySource(days[0]) : undefined
            }}
            issue={issue?.code === "day-range" ? undefined : issue}
            disabled={disabled}
            onChange={(updated) => changeDays(days, updated)}
          />
        );
      })}
    </div>
  );
}
