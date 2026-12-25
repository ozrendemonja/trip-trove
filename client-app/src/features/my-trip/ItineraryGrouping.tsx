import {
  Button,
  Caption1,
  Caption2,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  SearchBox,
  mergeClasses
} from "@fluentui/react-components";
import { MoreHorizontal16Regular } from "@fluentui/react-icons";
import { useId, useRef, useState, type ReactElement } from "react";
import type {
  AttractionEntry,
  GetItineraryResponse,
  ItineraryBoundaryRemovalResponse,
  ItineraryTransferRemovalResponse,
  UnscheduledAttraction,
  VisitDurationDto
} from "../../clients/manager";
import { attractionTimeCopy } from "../AI-table/components/AttractionTimeEditor";
import { parseVisitDuration } from "../AI-table/utils/AttractionTimes";
import { readableFactValue, TripAttractionNote } from "./AttractionFactsDialog";
import { useClasses } from "./Itinerary.styles";
import {
  attractionFactsTriggerId,
  useItineraryCard,
  type DraggedItineraryItem,
  type GroupMemberItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import type { GroupMemberChoice } from "./ItineraryGroupActions";
import {
  TransfersToRemoveList,
  transfersForEntryRemoval
} from "./ItineraryTransfer";
import {
  entryWarningLabels,
  ItineraryWarning,
  scheduledHoursRows,
  WorkingHoursWarning
} from "./ItineraryWarning";
import { attractionImportance } from "./UnscheduledAttractions";
import { elapsedMinutes, localClock } from "./itineraryClocks";
import {
  boundaryRemovalFor,
  canGroupOn,
  canMoveMemberTo,
  entriesOnPath,
  entriesOnRoute,
  isAttractionEntry,
  isGroupHost,
  isMealEntry,
  sharesEntryTime,
  willShareEntryTime,
  type GroupHost
} from "./itineraryEntries";
import type { ItineraryTimingEditing } from "./useItineraryTimingEdit";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Day = GetItineraryResponse["days"][number];
type Candidate =
  | { attraction: UnscheduledAttraction; sourcePosition?: undefined }
  | {
      attraction: AttractionEntry;
      sourcePosition: {
        days: Day[];
        dayNumber: number;
        boundaryRemoval?: ItineraryBoundaryRemovalResponse;
      };
    };

function contributionPreview({ maxMinutes }: VisitDurationDto): string {
  return `Adds ${maxMinutes} min`;
}

function candidatesFor(
  itinerary: GetItineraryResponse,
  host: GroupHost,
  search: string
): Candidate[] {
  const candidates: Candidate[] = itinerary.unscheduledAttractions.map(
    (attraction) => ({ attraction })
  );
  itinerary.days.forEach((day, dayIndex) => {
    day.entries.forEach((attraction) => {
      if (
        isAttractionEntry(attraction) &&
        attraction.entryId !== host.entryId &&
        attraction.attractionGroup !== "EXCLUDED" &&
        !attraction.groupedAttractions?.length
      ) {
        candidates.push({
          attraction,
          sourcePosition: {
            days: itinerary.days,
            dayNumber: dayIndex + 1,
            boundaryRemoval: boundaryRemovalFor(itinerary, attraction)
          }
        });
      }
    });
  });
  const priority = ({ attraction }: Candidate): number => {
    if (isMealEntry(host)) return 0;
    if (attraction.mainAttractionId === host.attractionId) return 0;
    return host.cityId !== undefined && host.cityId === attraction.cityId
      ? 1
      : 2;
  };
  const query = search.trim().toLocaleLowerCase();
  return candidates
    .filter(
      ({ attraction }) =>
        canGroupOn(host, attraction) &&
        attraction.name.toLocaleLowerCase().includes(query)
    )
    .sort((left, right) => priority(left) - priority(right));
}

export function foodDroppedOnEntry(
  item: DraggedItineraryItem,
  host: GroupHost
): UnscheduledAttraction | AttractionEntry | undefined {
  const attraction =
    item.kind === "pool"
      ? item.attraction
      : item.kind === "entry" &&
          isAttractionEntry(item.entry) &&
          !item.entry.groupedAttractions?.length &&
          item.entry.attractionGroup !== "EXCLUDED"
        ? item.entry
        : undefined;
  return attraction &&
    willShareEntryTime(host, attraction) &&
    canGroupOn(host, attraction)
    ? attraction
    : undefined;
}

export function foodDropCandidate(
  itinerary: GetItineraryResponse,
  item: DraggedItineraryItem,
  host: GroupHost
): Candidate | undefined {
  const attraction = foodDroppedOnEntry(item, host);
  if (!attraction) return;
  return item.kind === "pool"
    ? { attraction: item.attraction }
    : candidatesFor(itinerary, host, "").find(
        ({ attraction: candidate }) =>
          candidate.attractionId === attraction.attractionId
      );
}

interface JoinChoice {
  host: GroupHost;
  candidate: Candidate;
  trigger?: HTMLButtonElement;
  needsDuration: boolean;
  durationInput?: string;
  visitDuration?: VisitDurationDto;
  sourceEntryTransfers: ItineraryTransferRemovalResponse[];
  boundaryRemoval?: ItineraryBoundaryRemovalResponse;
  message?: string;
}

interface ItineraryGrouping {
  choice?: JoinChoice;
  pending?: ItineraryTimingEditing["pending"];
  message?: string;
  choose: (
    host: GroupHost,
    candidate: Candidate,
    trigger?: HTMLButtonElement
  ) => void;
  changeDuration: (value: string) => void;
  submit: () => void;
  cancel: () => void;
  inspect: () => Promise<void>;
}

export function useItineraryGrouping(
  editing: ItineraryTimingEditing,
  onDurationCorrected: (
    attractionId: number,
    duration: VisitDurationDto
  ) => void,
  onSaved: (message: string) => void
): ItineraryGrouping {
  const [choice, setChoice] = useState<JoinChoice>();
  const pending =
    editing.pending?.entryId === choice?.host.entryId &&
    editing.pending &&
    "action" in editing.pending.edit &&
    editing.pending.edit.action === "join"
      ? editing.pending
      : undefined;
  const rejection = editing.rejections.find(
    ({ entryId, edit }) =>
      entryId === choice?.host.entryId &&
      "action" in edit &&
      edit.action === "join"
  );
  const finish = (previous: JoinChoice): void => {
    setChoice(undefined);
    requestAnimationFrame(() => {
      if (previous.trigger?.isConnected) previous.trigger.focus();
      else
        document
          .getElementById(
            attractionFactsTriggerId(previous.candidate.attraction.attractionId)
          )
          ?.focus();
    });
  };
  const cancel = (): void => {
    if (!choice || pending) return;
    editing.discardRejection(choice.host.entryId, "join");
    finish(choice);
  };
  usePlanningDraft(!!choice, cancel);

  const submit = (next: JoinChoice): void => {
    if (pending) return;
    const { host, candidate, visitDuration, sourceEntryTransfers } = next;
    const { attractionId, name } = candidate.attraction;
    setChoice({ ...next, message: undefined });
    void editing
      .save(
        host.entryId,
        {
          action: "join",
          request: {
            attractionId,
            sourceEntryId: candidate.sourcePosition
              ? candidate.attraction.entryId
              : undefined,
            visitDuration,
            transfersToRemoveWithSourceEntry: sourceEntryTransfers.length
              ? sourceEntryTransfers.map(({ transfer }) => transfer)
              : undefined,
            boundaryApproval: next.boundaryRemoval?.approval
          }
        },
        (saved, _recovery, applied) => {
          if (!applied) return;
          if (visitDuration !== undefined) {
            const member = saved.days
              .flatMap((day) => day.entries)
              .filter(isAttractionEntry)
              .find((entry) => entry.entryId === host.entryId)
              ?.groupedAttractions?.find(
                (item) => item.attractionId === attractionId
              );
            if (member?.visitDuration !== undefined) {
              onDurationCorrected(attractionId, member.visitDuration);
            }
          }
          finish(next);
          onSaved(`${name} is now on the entry for ${host.name}.`);
        }
      )
      .then((error) => {
        if (!error) return;
        setChoice({
          ...next,
          needsDuration:
            next.needsDuration ||
            error.schedulingInputs?.requiredInputs?.includes(
              "VISIT_DURATION"
            ) === true,
          sourceEntryTransfers: error.transfersToRemove ?? sourceEntryTransfers,
          boundaryRemoval: error.boundaryRemoval ?? next.boundaryRemoval,
          message: error.message
        });
      });
  };

  return {
    choice,
    pending,
    message: choice?.message ?? rejection?.message,
    choose: (
      host: GroupHost,
      candidate: Candidate,
      trigger?: HTMLButtonElement
    ): void => {
      const { sourcePosition } = candidate;
      const sourceDay = sourcePosition?.days[sourcePosition.dayNumber - 1];
      const route =
        sourcePosition && sourceDay
          ? entriesOnRoute(sourcePosition.days, {
              ...sourceDay,
              alternativeId: candidate.attraction.alternativeId,
              entries: entriesOnPath(
                sourceDay.entries,
                candidate.attraction.alternativeId
              )
            })
          : [];
      const next: JoinChoice = {
        host,
        candidate,
        trigger,
        needsDuration:
          !willShareEntryTime(host, candidate.attraction) &&
          !sourcePosition &&
          candidate.attraction.visitDuration === undefined,
        boundaryRemoval: sourcePosition?.boundaryRemoval,
        sourceEntryTransfers: sourcePosition
          ? transfersForEntryRemoval(route, route.indexOf(candidate.attraction))
          : []
      };
      if (sourcePosition || next.needsDuration) setChoice(next);
      else submit(next);
    },
    changeDuration: (durationInput: string): void => {
      if (!choice || pending) return;
      editing.discardRejection(choice.host.entryId, "join");
      setChoice({
        ...choice,
        durationInput,
        visitDuration: parseVisitDuration(durationInput),
        message: undefined
      });
    },
    submit: (): void => {
      if (choice) submit(choice);
    },
    inspect: editing.inspect,
    cancel
  };
}

interface EntryGroupingProps {
  entry: GroupHost;
  itinerary: GetItineraryResponse;
  blocked: boolean;
  onChoose: ItineraryGrouping["choose"];
  onReorder: (entry: GroupHost, attractionId: number, position: number) => void;
  onChangeMember: (choice: GroupMemberChoice) => void;
  onOpenFacts: OpenAttractionFacts;
  onGrab: (item: DraggedItineraryItem) => void;
  onRelease: () => void;
}

function GroupMemberRow({
  item,
  index,
  last,
  canRegroup,
  blocked,
  onReorder,
  onChangeMember,
  onOpenFacts,
  onGrab,
  onRelease
}: Pick<
  EntryGroupingProps,
  | "blocked"
  | "onReorder"
  | "onChangeMember"
  | "onOpenFacts"
  | "onGrab"
  | "onRelease"
> & {
  item: GroupMemberItem;
  index: number;
  last: boolean;
  canRegroup: boolean;
}): ReactElement {
  const classes = useClasses();
  const menuButton = useRef<HTMLButtonElement>(null);
  const { host, member } = item;
  const sharesTime = sharesEntryTime(host, member);
  const hoursWarning = scheduledHoursRows(host).get(member.attractionId);
  const { Marker, Star, tone, label } = attractionImportance(member);
  const { interaction, nameButton } = useItineraryCard({
    item,
    blocked,
    onGrab,
    onRelease,
    onOpenFacts,
    description: label
  });
  const choose = (action: GroupMemberChoice["action"]): void => {
    onChangeMember({ item, action, trigger: menuButton.current ?? undefined });
  };
  return (
    <li
      className={classes.groupedMember}
      data-itinerary-group-member-index={index}
      {...interaction}
    >
      <span
        title={`Drag ${member.name}`}
        className={mergeClasses(
          classes.groupedMarker,
          tone === "faint" && classes.faint
        )}
      >
        <Marker aria-hidden />
      </span>
      <div>
        <div className={classes.groupedMemberLabel} title={label}>
          {Star && <Star aria-hidden className={classes.star} />}
          <div>
            {nameButton}
            <Caption1 block className={classes.timelineMeta}>
              {readableFactValue(member.category)}
              {!sharesTime && ` \u00b7 ${member.contributionMinutes} min`}
            </Caption1>
          </div>
        </div>
        <TripAttractionNote note={member.tripNote} />
        {member.warnings.map((warning) => (
          <ItineraryWarning key={warning}>
            {entryWarningLabels[warning]}
          </ItineraryWarning>
        ))}
        {hoursWarning && <WorkingHoursWarning warning={hoursWarning.result} />}
      </div>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button
            ref={menuButton}
            appearance="subtle"
            size="small"
            icon={<MoreHorizontal16Regular />}
            aria-label={`Actions for ${member.name}`}
            disabledFocusable={blocked}
          />
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            {!sharesTime && (
              <MenuItem
                disabled={blocked}
                aria-haspopup="dialog"
                onClick={() => choose("edit-group-member-contribution")}
              >
                Edit contribution...
              </MenuItem>
            )}
            <MenuItem
              disabled={blocked || index === 0}
              onClick={() => onReorder(host, member.attractionId, index - 1)}
            >
              Move up
            </MenuItem>
            <MenuItem
              disabled={blocked || last}
              onClick={() => onReorder(host, member.attractionId, index + 1)}
            >
              Move down
            </MenuItem>
            {!sharesTime && (
              <MenuItem
                disabled={blocked}
                onClick={() => choose("extract-group-member")}
              >
                Extract to day...
              </MenuItem>
            )}
            <MenuItem
              disabled={blocked || !canRegroup}
              onClick={() => choose("move-group-member")}
            >
              Move to another entry...
            </MenuItem>
            <MenuItem
              disabled={blocked}
              onClick={() => choose("remove-group-member")}
            >
              Remove from group
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </li>
  );
}

export function EntryGrouping({
  entry,
  itinerary,
  blocked,
  onChoose,
  onReorder,
  onChangeMember,
  onOpenFacts,
  onGrab,
  onRelease
}: EntryGroupingProps): ReactElement {
  const classes = useClasses();
  const searchId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const candidates = open ? candidatesFor(itinerary, entry, search) : [];
  const members = entry.groupedAttractions ?? [];
  const otherHosts = itinerary.days.flatMap(({ entries }) =>
    entries
      .filter(isGroupHost)
      .filter((other) => other.entryId !== entry.entryId)
  );
  const meal = isMealEntry(entry);

  return (
    <div
      className={classes.entryGrouping}
      data-itinerary-group-host={entry.entryId}
    >
      {members.length > 0 && (
        <div className={classes.groupedAttractions}>
          <Caption2 block className={classes.groupedCaption}>
            In this entry
          </Caption2>
          <ul
            className={classes.groupedMembers}
            aria-label={`Grouped attractions on ${entry.name}`}
          >
            {members.map((member, index) => (
              <GroupMemberRow
                key={member.attractionId}
                item={{ kind: "member", host: entry, member }}
                index={index}
                last={index === members.length - 1}
                canRegroup={otherHosts.some((other) =>
                  canMoveMemberTo(entry, other, member)
                )}
                blocked={blocked}
                onReorder={onReorder}
                onChangeMember={onChangeMember}
                onOpenFacts={onOpenFacts}
                onGrab={onGrab}
                onRelease={onRelease}
              />
            ))}
          </ul>
        </div>
      )}
      <Button
        appearance="subtle"
        size="small"
        aria-label={
          meal
            ? `Add food or drink to ${entry.name}`
            : `On the entry for ${entry.name}`
        }
        aria-expanded={open}
        aria-controls={open ? searchId : undefined}
        disabledFocusable={blocked}
        onClick={() => setOpen(!open)}
      >
        {meal ? "Add food or drink" : "On the entry"}
      </Button>
      {open && (
        <div id={searchId} className={classes.groupingPicker}>
          <SearchBox
            aria-label={`Search attractions to group with ${entry.name}`}
            placeholder="Search trip attractions"
            size="small"
            value={search}
            onChange={(_event, { value }) => setSearch(value)}
          />
          {candidates.length ? (
            <ul
              className={classes.groupingCandidates}
              aria-label={`Candidates for ${entry.name}`}
            >
              {candidates.map((candidate) => {
                const { attraction, sourcePosition } = candidate;
                const allocation =
                  !willShareEntryTime(entry, attraction) &&
                  !sourcePosition &&
                  attraction.visitDuration
                    ? contributionPreview(attraction.visitDuration)
                    : undefined;
                return (
                  <li key={attraction.attractionId}>
                    <Button
                      appearance="subtle"
                      size="small"
                      aria-label={`${sourcePosition ? "Move" : "Add"} ${attraction.name}`}
                      aria-description={allocation}
                      aria-haspopup={sourcePosition ? "dialog" : undefined}
                      disabledFocusable={blocked}
                      onClick={({ currentTarget }) =>
                        onChoose(entry, candidate, currentTarget)
                      }
                    >
                      {sourcePosition
                        ? `Move ${attraction.name}`
                        : attraction.name}
                    </Button>
                    {sourcePosition && (
                      <Caption1>
                        Day {sourcePosition.dayNumber} ·{" "}
                        {localClock(candidate.attraction.timing.start)}
                      </Caption1>
                    )}
                    {allocation && <Caption1>{allocation}</Caption1>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Caption1>No eligible attractions match.</Caption1>
          )}
        </div>
      )}
    </div>
  );
}

export function JoinAttractionDialog({
  grouping
}: {
  grouping: ItineraryGrouping;
}): ReactElement | null {
  const { choice, pending, message, submit, cancel, inspect, changeDuration } =
    grouping;
  const formId = useId();
  if (!choice) return null;
  const {
    candidate,
    host,
    needsDuration,
    sourceEntryTransfers,
    boundaryRemoval,
    durationInput,
    visitDuration
  } = choice;
  const { attraction, sourcePosition } = candidate;
  if (!(sourcePosition || needsDuration || pending?.recovery || message))
    return null;
  const valid = !needsDuration || !!visitDuration;

  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && cancel()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {sourcePosition
              ? `Move ${attraction.name} into ${host.name}?`
              : `Add ${attraction.name} to ${host.name}`}
          </DialogTitle>
          <DialogContent>
            {sourcePosition && (
              <>
                <p>
                  {attraction.name} will lose its separate start
                  {candidate.attraction.fixedStart ? " and lock" : ""}
                  {` (Day ${sourcePosition.dayNumber}, ${localClock(candidate.attraction.timing.start)}).`}
                </p>
                {willShareEntryTime(host, attraction) ? (
                  <p>{host.name} keeps its start and planned length.</p>
                ) : (
                  <p>
                    Its saved{" "}
                    {elapsedMinutes(
                      candidate.attraction.timing.start,
                      candidate.attraction.timing.end
                    )}{" "}
                    min will be added to the planned length for {host.name}.
                  </p>
                )}
              </>
            )}
            {(sourceEntryTransfers.length > 0 ||
              !!boundaryRemoval?.transfers.length) && (
              <>
                <p>These transfers will be removed:</p>
                <TransfersToRemoveList
                  transfers={sourceEntryTransfers}
                  boundaryTransfers={boundaryRemoval?.transfers}
                />
              </>
            )}
            {pending?.recovery && (
              <MessageBar intent="warning">
                <MessageBarBody>
                  {pending.recovery === "unconfirmed"
                    ? "The join couldn't be confirmed. Inspect the saved itinerary before trying again."
                    : "The join was saved, but the itinerary couldn't be refreshed."}
                </MessageBarBody>
              </MessageBar>
            )}
            {message && (
              <MessageBar intent="error">
                <MessageBarBody>{message}</MessageBarBody>
              </MessageBar>
            )}
            <form
              id={formId}
              onSubmit={(event) => {
                event.preventDefault();
                if (valid && !pending) submit();
              }}
            >
              {needsDuration && (
                <Field
                  label="Visit duration"
                  required
                  hint={
                    visitDuration
                      ? contributionPreview(visitDuration)
                      : "For example: 5m, 30-45m, or 0m for a brief stop."
                  }
                  validationMessage={
                    durationInput?.trim() && !visitDuration
                      ? attractionTimeCopy["visit-time"].invalid
                      : undefined
                  }
                >
                  <Input
                    value={durationInput ?? ""}
                    disabled={!!pending}
                    onChange={(_event, { value }) => changeDuration(value)}
                  />
                </Field>
              )}
            </form>
          </DialogContent>
          <DialogActions>
            <Button onClick={cancel} disabled={!!pending}>
              Cancel
            </Button>
            {pending?.recovery ? (
              <Button
                appearance="primary"
                disabled={!!pending.activity}
                onClick={() => void inspect()}
              >
                Inspect saved itinerary
              </Button>
            ) : (
              <Button
                type="submit"
                form={formId}
                appearance="primary"
                disabled={!valid || !!pending}
              >
                {pending
                  ? "Saving group..."
                  : sourcePosition
                    ? "Move into group"
                    : "Add to group"}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
