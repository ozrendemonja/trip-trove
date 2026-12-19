import {
  Button,
  Caption1,
  Caption1Strong,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Divider,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Spinner,
  Tab,
  TabList,
  Text,
  makeStyles,
  mergeClasses,
  tokens,
  useId,
  useModalAttributes
} from "@fluentui/react-components";
import {
  ArrowClockwise16Regular,
  Warning16Regular
} from "@fluentui/react-icons";
import { useState, type ReactElement, type ReactNode } from "react";
import type {
  ChangeNotice,
  GetItineraryResponse,
  SourceChange
} from "../../clients/manager";
import { formatVisitDuration } from "../AI-table/utils/AttractionTimes";
import {
  formatVisitPeriod,
  readableFactValue,
  recordedFactValue
} from "./AttractionFactsDialog";
import type { ItineraryTarget } from "./Itinerary";
import { ItineraryCheckSign } from "./ItineraryCheckSign";
import {
  checkSign,
  checkSummary,
  remainingWarningsLabel
} from "./itineraryCheckState";
import {
  formatItineraryDate,
  formatShortItineraryDate
} from "./itineraryDateLabel";
import { useClasses as useItineraryStyles } from "./Itinerary.styles";
import {
  dayWarningRows,
  WarningRows,
  warningCountLabel,
  type WarningRow
} from "./ItineraryWarning";
import type { useItineraryCheck } from "./useItineraryCheck";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

const reasonLabels: Record<ChangeNotice["reasons"][number], string> = {
  ATTRACTION_ADDED: "Added to the itinerary",
  START_CHANGED: "Start clock changed",
  PLANNED_LENGTH_CHANGED: "Planned length changed",
  FIXED_START_CHANGED: "Start lock changed",
  ENTRY_MOVED: "Moved in the itinerary",
  ENTRY_REMOVED: "Removed from the itinerary",
  FOLLOWING_STARTS_PUSHED: "Following entries moved later",
  ATTRACTION_EXCLUDED: "Moved to Excluded Attractions on the board",
  REMOVED_FROM_TRIP: "Removed from the trip",
  TRANSFER_CHANGED: "Transfer changed",
  GROUP_CHANGED: "Grouped attractions changed",
  TYPED_ITEM_ADDED: "Added to the itinerary",
  TYPED_ITEM_CHANGED: "Item details changed",
  TRIP_DATES_CHANGED: "Date range changed",
  DAY_CONTENTS_MOVED: "Day plans moved or swapped"
};
const sourceFieldLabels: Record<SourceChange["field"], string> = {
  WORKING_HOURS: "Working hours",
  VISIT_DURATION: "Visit duration",
  MUST_VISIT: "Must-visit",
  IMPORTANCE: "Importance",
  TRIP_NOTE: "Trip note",
  ADDRESS: "Address",
  LOCATION: "Location",
  GEOGRAPHY: "Geography",
  MAIN_ATTRACTION: "Main attraction",
  CATEGORY: "Category",
  TYPE: "Type",
  CATALOGUE_TIP: "Catalogue tip",
  OPTIMAL_VISIT_PERIOD: "Optimal visit period",
  PERMANENT_CLOSURE: "Permanent closure"
};
const baselineLabels: Record<
  NonNullable<ChangeNotice["sourceBaseline"]>,
  string
> = {
  WHEN_SCHEDULED: "When scheduled",
  AT_LAST_CHECK: "At last check"
};

const sourceValue = (
  change: SourceChange,
  side: "baseline" | "current"
): string => {
  const value = change[side];
  switch (change.field) {
    case "VISIT_DURATION": {
      const duration =
        side === "baseline"
          ? change.baselineVisitDuration
          : change.currentVisitDuration;
      return duration
        ? formatVisitDuration(duration)
        : recordedFactValue(value);
    }
    case "MAIN_ATTRACTION":
      return value ?? "None";
    case "OPTIMAL_VISIT_PERIOD": {
      const [from, to] = value?.split("/") ?? [];
      return formatVisitPeriod(from, to);
    }
    case "CATEGORY":
    case "TYPE":
    case "MUST_VISIT":
    case "IMPORTANCE":
    case "PERMANENT_CLOSURE":
      return value === undefined
        ? recordedFactValue()
        : readableFactValue(value);
    default:
      return recordedFactValue(value);
  }
};

// Each quiet action carries its own leading dot. The list is shifted left by
// one dot and clipped there, so a dot that starts a wrapped line never shows.
const DOT = "12px";

const useStyles = makeStyles({
  cluster: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minWidth: 0
  },
  separator: {
    alignSelf: "stretch",
    flexGrow: 0,
    "@container (max-width: 850px)": { display: "none" }
  },
  actions: {
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "center",
    minWidth: 0,
    marginInlineStart: `-${DOT}`,
    clipPath: `inset(-8px -8px -8px ${DOT})`,
    color: tokens.colorNeutralForeground2
  },
  item: {
    display: "inline-flex",
    alignItems: "center",
    minWidth: 0
  },
  dot: {
    display: "inline-block",
    flexShrink: 0,
    width: DOT,
    textAlign: "center",
    color: tokens.colorNeutralForeground3
  },
  action: {
    minWidth: 0,
    minHeight: "20px",
    paddingInline: tokens.spacingHorizontalXXS,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
    "&[aria-disabled='true']": { color: tokens.colorNeutralForegroundDisabled }
  },
  warningAction: {
    "& .fui-Button__icon": { color: tokens.colorStatusWarningForeground3 }
  },
  activity: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXXS
  },
  summary: {
    display: "grid",
    rowGap: tokens.spacingVerticalXXS,
    marginBottom: tokens.spacingVerticalL
  },
  hint: { color: tokens.colorNeutralForeground3 },
  details: { maxWidth: "min(300px, 85vw)" },
  hidden: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap"
  },
  notices: {
    listStyleType: "none",
    padding: 0,
    display: "grid",
    gap: tokens.spacingVerticalM
  },
  notice: {
    display: "grid",
    justifyItems: "start",
    gap: tokens.spacingVerticalXXS,
    overflowWrap: "anywhere"
  },
  reasons: { margin: 0, paddingInlineStart: tokens.spacingHorizontalL },
  sourceChanges: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    listStyleType: "none",
    margin: 0,
    padding: 0,
    width: "100%"
  }
});

type DetailTab = "changes" | "warnings";

const warningRows = (itinerary?: GetItineraryResponse): WarningRow[] =>
  itinerary?.days.flatMap(dayWarningRows) ?? [];

function SourceChanges({
  baseline,
  changes
}: {
  baseline: NonNullable<ChangeNotice["sourceBaseline"]>;
  changes: SourceChange[];
}): ReactElement {
  const classes = useStyles();
  const { factsList } = useItineraryStyles();
  return (
    <ul className={classes.sourceChanges}>
      {changes.map((change) => (
        <li key={change.field}>
          <Caption1Strong block>
            {sourceFieldLabels[change.field]}
          </Caption1Strong>
          <dl className={factsList}>
            <dt>
              <Caption1Strong>{baselineLabels[baseline]}</Caption1Strong>
            </dt>
            <dd>
              <Caption1>{sourceValue(change, "baseline")}</Caption1>
            </dd>
            <dt>
              <Caption1Strong>Current value</Caption1Strong>
            </dt>
            <dd>
              <Caption1>{sourceValue(change, "current")}</Caption1>
            </dd>
          </dl>
          {change.restored && (
            <Caption1 block>Changed in between and restored.</Caption1>
          )}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  saved?: GetItineraryResponse;
  failed: boolean;
  loading: boolean;
  snapshotStatus?: "previous" | "stale";
  showAction: boolean;
  unavailableReason?: string;
  jumpBlocked: boolean;
  check: ReturnType<typeof useItineraryCheck>;
  onJump: (target: ItineraryTarget) => void;
  onRetry: () => void;
}

export function ItineraryCheckControls({
  saved,
  failed,
  loading,
  snapshotStatus,
  showAction,
  unavailableReason,
  jumpBlocked,
  check,
  onJump,
  onRetry
}: Props): ReactElement {
  const classes = useStyles();
  const { triggerAttributes } = useModalAttributes();
  const reasonId = useId("check-availability");
  const changesId = useId("check-changes");
  const warningsId = useId("check-warnings");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tab, setTab] = useState<DetailTab>("changes");
  const [confirmation, setConfirmation] = useState<GetItineraryResponse>();
  usePlanningDraft(!!confirmation, () => setConfirmation(undefined));
  const notices = saved?.changeNotices ?? [];
  const movedDays =
    saved?.days.flatMap(({ date, move }) =>
      move ? [{ date, fromDate: move.fromDate }] : []
    ) ?? [];
  const hasChanges = notices.length > 0 || movedDays.length > 0;
  const warnings = warningRows(saved);
  const acceptingWarnings = warningRows(confirmation);
  const empty = confirmation?.days.every((day) => day.entries.length === 0);
  const confirmationProblem =
    unavailableReason ??
    (confirmation !== saved
      ? "The saved itinerary was refreshed. Close this dialog and confirm again."
      : undefined);
  const checkInput = { saved, failed, warnings: warnings.length };
  const summary = checkSummary(checkInput);
  const snapshotNotice =
    snapshotStatus === "stale"
      ? "Previous itinerary may be out of date."
      : snapshotStatus === "previous"
        ? "Showing previous itinerary."
        : undefined;
  // Any relevant change makes a checked itinerary "changed" again, so a
  // second check of a checked itinerary would confirm nothing new.
  const canCheck = showAction && saved?.checkState !== "MANUALLY_CHECKED";

  const openDetails = (target?: DetailTab): void => {
    setTab(
      target ?? (!hasChanges && warnings.length > 0 ? "warnings" : "changes")
    );
    setDetailsOpen(true);
  };

  const openConfirmation = (): void => {
    if (!saved || unavailableReason) return;
    setDetailsOpen(false);
    setConfirmation(saved);
  };

  const hasTarget = (notice: ChangeNotice): boolean => {
    if (
      movedDays.length > 0 &&
      notice.entryId === undefined &&
      notice.reasons.includes("DAY_CONTENTS_MOVED")
    ) {
      return false;
    }
    const day = saved?.days.find((candidate) => candidate.date === notice.date);
    return (
      day !== undefined &&
      (notice.entryId === undefined ||
        day.entries.some((entry) => entry.entryId === notice.entryId))
    );
  };

  const actions: { key: string; node: ReactNode }[] = [];
  if (failed)
    actions.push({
      key: "retry",
      node: (
        <Button
          size="small"
          appearance="transparent"
          icon={<ArrowClockwise16Regular />}
          disabledFocusable={loading}
          aria-label={
            saved
              ? "Refresh needed: retry loading check state"
              : "Retry loading check state"
          }
          className={classes.action}
          onClick={onRetry}
        >
          {saved ? "Refresh needed" : "Retry"}
        </Button>
      )
    });
  if (warnings.length > 0)
    actions.push({
      key: "warnings",
      node: (
        <Button
          {...triggerAttributes}
          size="small"
          appearance="transparent"
          aria-haspopup="dialog"
          icon={<Warning16Regular />}
          className={mergeClasses(classes.action, classes.warningAction)}
          onClick={() => openDetails("warnings")}
        >
          {saved?.checkState === "MANUALLY_CHECKED"
            ? remainingWarningsLabel(warnings.length)
            : warningCountLabel(warnings.length)}
        </Button>
      )
    });
  if (snapshotNotice)
    actions.push({
      key: "snapshot",
      node: <Caption1 role="status">{snapshotNotice}</Caption1>
    });
  if (showAction && (check.activity || check.message))
    actions.push({
      key: "activity",
      node: (
        <Caption1 role="status" className={classes.activity}>
          {check.activity && <Spinner size="extra-tiny" />}
          {check.activity === "saving"
            ? "Saving check..."
            : check.activity === "inspecting"
              ? "Loading saved check state..."
              : check.message}
        </Caption1>
      )
    });
  if (showAction && check.unconfirmed)
    actions.push({
      key: "inspect",
      node: (
        <Button
          size="small"
          appearance="transparent"
          icon={<ArrowClockwise16Regular />}
          disabledFocusable={!!check.activity}
          className={classes.action}
          onClick={() => void check.inspect()}
        >
          Inspect saved check state
        </Button>
      )
    });
  if (showAction && check.requiresRefresh)
    actions.push({
      key: "refresh",
      node: (
        <Button
          size="small"
          appearance="transparent"
          icon={<ArrowClockwise16Regular />}
          disabledFocusable={loading}
          className={classes.action}
          onClick={onRetry}
        >
          Refresh before checking
        </Button>
      )
    });
  if (showAction && check.rejected)
    actions.push({
      key: "dismiss",
      node: (
        <Button
          size="small"
          appearance="transparent"
          className={classes.action}
          onClick={check.discardRejection}
        >
          Dismiss check error
        </Button>
      )
    });

  return (
    <>
      <ItineraryCheckSign
        sign={checkSign(checkInput)}
        onOpen={() => openDetails()}
      />
      {actions.length > 0 && (
        <span className={classes.cluster}>
          <Divider vertical className={classes.separator} />
          <span className={classes.actions}>
            {actions.map((action) => (
              <span key={action.key} className={classes.item}>
                <Caption1 aria-hidden="true" className={classes.dot}>
                  &middot;
                </Caption1>
                {action.node}
              </span>
            ))}
          </span>
        </span>
      )}
      <Dialog
        open={detailsOpen}
        onOpenChange={(_event, info) => setDetailsOpen(info.open)}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Itinerary check details</DialogTitle>
            <DialogContent>
              <div className={classes.summary}>
                <Text block size={400} weight="semibold">
                  {summary.heading}
                </Text>
                <Text block>{summary.sentence}</Text>
                {snapshotNotice && (
                  <Caption1 block className={classes.hint}>
                    {snapshotNotice}
                  </Caption1>
                )}
                {summary.lastChecked && (
                  <Caption1 block className={classes.hint}>
                    {summary.lastChecked}
                  </Caption1>
                )}
                {!showAction &&
                  saved &&
                  saved.checkState !== "MANUALLY_CHECKED" && (
                    <Caption1 block className={classes.hint}>
                      Check the itinerary in the Itinerary step.
                    </Caption1>
                  )}
              </div>
              {(hasChanges || warnings.length > 0) && (
                <>
                  <TabList
                    selectedValue={tab}
                    onTabSelect={(_event, { value }) => {
                      if (value !== "changes" && value !== "warnings") {
                        throw new Error("Unknown itinerary check details tab.");
                      }
                      setTab(value);
                    }}
                    aria-label="Check information"
                  >
                    <Tab
                      value="changes"
                      id={changesId}
                      aria-controls={`${changesId}-panel`}
                    >
                      Changes to check ({notices.length})
                    </Tab>
                    <Tab
                      value="warnings"
                      id={warningsId}
                      aria-controls={`${warningsId}-panel`}
                    >
                      Warnings ({warnings.length})
                    </Tab>
                  </TabList>
                  <div
                    role="tabpanel"
                    id={`${changesId}-panel`}
                    aria-labelledby={changesId}
                    hidden={tab !== "changes"}
                  >
                    {!hasChanges && <p>No changes to check.</p>}
                    {movedDays.length > 0 && (
                      <>
                        <Text as="h3" weight="semibold">
                          Moved days
                        </Text>
                        <ul className={classes.notices} aria-label="Moved days">
                          {movedDays.map(({ date, fromDate }) => {
                            const label = formatItineraryDate(date);
                            return (
                              <li key={date} className={classes.notice}>
                                <Text weight="semibold">{label}</Text>
                                <Caption1>
                                  Moved from{" "}
                                  {formatShortItineraryDate(fromDate)}
                                </Caption1>
                                <DialogTrigger
                                  action="close"
                                  disableButtonEnhancement
                                >
                                  <Button
                                    size="small"
                                    aria-label={`Go to day: ${label}`}
                                    disabledFocusable={jumpBlocked}
                                    onClick={() => onJump({ date })}
                                  >
                                    Go to day
                                  </Button>
                                </DialogTrigger>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                    <ul className={classes.notices}>
                      {notices.map((notice, index) => {
                        const sourceBaseline = notice.sourceBaseline;
                        return (
                          <li
                            key={
                              notice.entryId ??
                              `${notice.date}:${notice.subject}:${index}`
                            }
                            className={classes.notice}
                          >
                            <Text weight="semibold">{notice.subject}</Text>
                            <Caption1>
                              {formatItineraryDate(notice.date)}
                            </Caption1>
                            {notice.reasons.length > 0 && (
                              <ul className={classes.reasons}>
                                {notice.reasons.map((reason) => (
                                  <li key={reason}>{reasonLabels[reason]}</li>
                                ))}
                              </ul>
                            )}
                            {sourceBaseline && notice.sourceChanges && (
                              <SourceChanges
                                baseline={sourceBaseline}
                                changes={notice.sourceChanges}
                              />
                            )}
                            {notice.groupedSourceChanges?.map((member) => (
                              <div key={member.attractionId}>
                                <Caption1Strong block>
                                  {member.subject}
                                </Caption1Strong>
                                <SourceChanges
                                  baseline={member.sourceBaseline}
                                  changes={member.sourceChanges}
                                />
                              </div>
                            ))}
                            {hasTarget(notice) && (
                              <DialogTrigger
                                action="close"
                                disableButtonEnhancement
                              >
                                <Button
                                  size="small"
                                  disabledFocusable={jumpBlocked}
                                  onClick={() => onJump(notice)}
                                >
                                  {notice.entryId === undefined
                                    ? "Go to day"
                                    : "Go to entry"}
                                </Button>
                              </DialogTrigger>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div
                    role="tabpanel"
                    id={`${warningsId}-panel`}
                    aria-labelledby={warningsId}
                    hidden={tab !== "warnings"}
                  >
                    {warnings.length > 0 ? (
                      <WarningRows
                        rows={warnings}
                        onJump={(target) => {
                          setDetailsOpen(false);
                          onJump(target);
                        }}
                        jumpBlocked={jumpBlocked}
                      />
                    ) : (
                      <p>No current-condition warnings.</p>
                    )}
                  </div>
                </>
              )}
            </DialogContent>
            <DialogActions>
              <DialogTrigger action="close" disableButtonEnhancement>
                <Button>Close</Button>
              </DialogTrigger>
              {canCheck && (
                <>
                  <Button
                    appearance="primary"
                    aria-haspopup="dialog"
                    disabledFocusable={!!unavailableReason}
                    aria-describedby={unavailableReason ? reasonId : undefined}
                    onClick={openConfirmation}
                  >
                    Check itinerary
                  </Button>
                  {unavailableReason && (
                    <>
                      <span id={reasonId} className={classes.hidden}>
                        {unavailableReason}
                      </span>
                      <Popover>
                        <PopoverTrigger disableButtonEnhancement>
                          <Button appearance="subtle">Check details</Button>
                        </PopoverTrigger>
                        <PopoverSurface
                          aria-label="Check details"
                          className={classes.details}
                        >
                          <Text>{unavailableReason}</Text>
                        </PopoverSurface>
                      </Popover>
                    </>
                  )}
                </>
              )}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      {showAction && (
        <Dialog
          open={!!confirmation}
          onOpenChange={(_event, info) => {
            if (!info.open) setConfirmation(undefined);
          }}
        >
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Check itinerary</DialogTitle>
              <DialogContent>
                <p>
                  This records your assessment of the whole itinerary, not just
                  the visible days. It does not guarantee that the itinerary is
                  feasible.
                </p>
                {empty && (
                  <p>
                    No attractions or other items are scheduled. This marks the
                    empty itinerary as checked.
                  </p>
                )}
                {acceptingWarnings.length > 0 && (
                  <>
                    <p>
                      Accepting these warnings does not repair or retime
                      anything.
                    </p>
                    <WarningRows rows={acceptingWarnings} />
                  </>
                )}
                {confirmationProblem && (
                  <Text role="status">{confirmationProblem}</Text>
                )}
              </DialogContent>
              <DialogActions>
                <DialogTrigger action="close" disableButtonEnhancement>
                  <Button>Cancel</Button>
                </DialogTrigger>
                <Button
                  appearance="primary"
                  disabledFocusable={!!confirmationProblem}
                  onClick={() => {
                    if (!confirmation || confirmationProblem) return;
                    setConfirmation(undefined);
                    void check.submit(confirmation);
                  }}
                >
                  {acceptingWarnings.length > 0
                    ? "Accept warnings and mark checked"
                    : empty
                      ? "Mark empty itinerary checked"
                      : "Mark as checked"}
                </Button>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </>
  );
}
