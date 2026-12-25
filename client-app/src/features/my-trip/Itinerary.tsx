import {
  Button,
  Caption1,
  Card,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  Text,
  mergeClasses
} from "@fluentui/react-components";
import {
  ArrowClockwise20Regular,
  ChevronLeft20Regular,
  ChevronRight20Regular
} from "@fluentui/react-icons";
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactElement,
  type RefCallback
} from "react";
import type {
  GetItineraryResponse,
  ItineraryBoundaryRemovalResponse,
  ItineraryTransferDto,
  ItineraryTransferRemovalResponse,
  LocationResponse,
  MoveItineraryEntryRequest,
  RemoveItineraryEntryRequest,
  VisitDurationDto
} from "../../clients/manager";
import {
  attractionImportance,
  UnscheduledAttractions,
  usePoolSections
} from "./UnscheduledAttractions";
import { AttractionFactsDialog } from "./AttractionFactsDialog";
import { ItineraryEntryDraft } from "./ItineraryEntryDraft";
import { ItineraryAlternativeRails } from "./ItineraryAlternativeRails";
import { InitialZoneEditor } from "./ItineraryZoneDialogs";
import { DayNoteEditor, ItineraryDayActions } from "./ItineraryDayNote";
import { ItineraryDayStatistics } from "./ItineraryDayStatistics";
import {
  ItineraryItemDialog,
  ItineraryItemMenu,
  type ItineraryItemMenuChoice,
  type ItemChoice
} from "./ItineraryItemDialog";
import { ItineraryStayDialog, type StayChoice } from "./ItineraryStayDialog";
import { DayDateWithWarnings } from "./ItineraryWarning";
import {
  EntryGrouping,
  JoinAttractionDialog,
  foodDroppedOnEntry,
  foodDropCandidate,
  useItineraryGrouping
} from "./ItineraryGrouping";
import {
  GroupMemberDialog,
  type GroupMemberChoice
} from "./ItineraryGroupActions";
import {
  BoundaryTransferLine,
  TransferEditor,
  TransferLine,
  TransfersToRemoveDialog,
  transferEditKind,
  transferEndpoint,
  type BoundaryTarget,
  type TransferTarget
} from "./ItineraryTransfer";
import {
  ItineraryEntryActions,
  MoveStartChoice
} from "./ItineraryEntryActions";
import {
  attractionFactsTriggerId,
  canDropMember,
  dropSlot,
  gapSuggestion,
  groupedDropTarget,
  ItineraryDragArea,
  type DraggedItineraryItem,
  type OpenAttractionFacts
} from "./ItineraryDrag";
import {
  useItineraryScheduling,
  type ItineraryScheduling
} from "./useItineraryScheduling";
import { useItineraryDayNotes } from "./useItineraryDayNotes";
import {
  editKind,
  useItineraryTimingEdit,
  visitDurationKey,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";
import { entryTargetId, TimelineEntry } from "./TimelineEntry";
import { elapsedMinutes, freeTimeLabel, localClock } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import {
  DayMoveFeedback,
  ItineraryDayMenu,
  dayMoveDestinations
} from "./ItineraryDayMove";
import { DayContentsRemovalFeedback } from "./ItineraryDayContentsRemoval";
import { ItineraryMovedDay } from "./ItineraryMovedDay";
import { useItineraryDayMove } from "./useItineraryDayMove";
import { useItineraryDayContentsRemoval } from "./useItineraryDayContentsRemoval";
import {
  alternativeOccupiesDay,
  canJoinAlternative,
  entriesOnPath,
  entriesOnRoute,
  hasDayContents,
  isAttractionEntry,
  isGroupHost,
  isIfPassingBy,
  isStayEndpoint,
  locateAttraction,
  pathsOnDay,
  scheduledAttractionIds,
  stayEndpoints,
  transferMinutes,
  type DayPath,
  type GroupHost
} from "./itineraryEntries";
import { fetchTripItinerary } from "./infra/TripApi";
import type { PrepareBoardHandle } from "../AI-table/components/Board.types";
import {
  usePlanningDraft,
  usePlanningReads,
  type PlanningWorkspace
} from "./useTripPlanningWorkspace";
import {
  DAY_COLUMN_GAP,
  DAY_COLUMN_MIN_WIDTH,
  useClasses
} from "./Itinerary.styles";

type LoadState = {
  tripId: number;
  data?: GetItineraryResponse;
  loading: boolean;
  reconciling?: boolean;
  failed: boolean;
  newer?: boolean;
};

export interface ItineraryTarget {
  date: string;
  entryId?: number;
  focusAttractionId?: number;
}

type ScheduledEntryTarget = ItineraryTarget & {
  entryId: number;
  dayNumber: number;
  startClock: string;
  hostName?: string;
  onAlternativePath: boolean;
};

type Day = GetItineraryResponse["days"][number];
type Entry = Day["entries"][number];
type TransferRemovalChoice = {
  entry: Entry;
  day: Day;
  transfers: ItineraryTransferRemovalResponse[];
  boundaryRemoval?: ItineraryBoundaryRemovalResponse;
} & (
  | { action: "move"; position: MoveItineraryEntryRequest }
  | { action: "remove"; removal?: RemoveItineraryEntryRequest }
  | { action: "start"; confirm: (transfers: ItineraryTransferDto[]) => void }
);

const dayTargetId = (date: string): string => `itinerary-day-${date}`;

interface ItineraryView {
  saved?: GetItineraryResponse;
  days: GetItineraryResponse["days"];
  unscheduledAttractions: GetItineraryResponse["unscheduledAttractions"];
  loading: boolean;
  reconciling: boolean;
  failed: boolean;
  newer: boolean;
  scheduledEntries: ReadonlyMap<number, ScheduledEntryTarget>;
  refresh: (options?: {
    protectDrafts?: boolean;
  }) => Promise<GetItineraryResponse | undefined>;
  checkForUpdates: () => Promise<GetItineraryResponse | undefined>;
  refreshFromControls: () => void;
  measureDayRow: RefCallback<HTMLElement>;
  start: number;
  lastStart: number;
  visibleDays: GetItineraryResponse["days"];
  showDate: (date: string) => void;
  focusItineraryTarget: (target: ItineraryTarget) => void;
  focusAttractionId?: number;
  dragged?: DraggedItineraryItem;
  setDragged: (item?: DraggedItineraryItem) => void;
  scheduling: ItineraryScheduling;
  timingEditing: ItineraryTimingEditing;
  dayNotes: ReturnType<typeof useItineraryDayNotes>;
  dayMove: ReturnType<typeof useItineraryDayMove>;
  dayContentsRemoval: ReturnType<typeof useItineraryDayContentsRemoval>;
  onDurationCorrected: (
    attractionId: number,
    duration: VisitDurationDto | null
  ) => void;
}

const weekday = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC"
});
const month = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC"
});
export const useItinerary = (
  tripId: number | undefined,
  open: boolean,
  workspace: PlanningWorkspace,
  onDurationCorrected: (
    attractionId: number,
    duration: VisitDurationDto | null
  ) => void,
  returnAttractionId?: number
): ItineraryView => {
  const [load, setLoad] = useState<LoadState>();
  const accepted = useRef<GetItineraryResponse>(undefined);
  const reconciling =
    useRef<Promise<GetItineraryResponse | undefined>>(undefined);
  const { start: startRead, hasRequested } = usePlanningReads(
    tripId,
    workspace
  );
  const read = useCallback(
    async (protectDrafts: boolean) => {
      if (
        tripId === undefined ||
        (protectDrafts && (workspace.isWriting() || reconciling.current))
      )
        return;
      const request = startRead();
      const previousData =
        accepted.current?.tripId === tripId ? accepted.current : undefined;
      setLoad((previous) => ({
        tripId,
        data: previousData,
        loading: true,
        reconciling: !protectDrafts,
        failed: previous?.tripId === tripId && previous.failed,
        newer: previous?.tripId === tripId && previous.newer
      }));
      try {
        const data = await fetchTripItinerary(tripId, request.signal);
        if (!request.isCurrent()) return;
        const unchanged =
          previousData && JSON.stringify(previousData) === JSON.stringify(data);
        if (previousData && protectDrafts && workspace.hasLocalWork()) {
          setLoad({
            tripId,
            data: previousData,
            loading: false,
            failed: false,
            newer: !unchanged
          });
          return;
        }
        const next = unchanged ? previousData : data;
        accepted.current = next;
        setLoad({ tripId, data: next, loading: false, failed: false });
        return next;
      } catch {
        if (request.isCurrent()) {
          setLoad((previous) => ({
            tripId,
            data: previousData,
            loading: false,
            failed: true,
            newer: previous?.newer
          }));
        }
      } finally {
        if (request.isLatest() && !request.isCurrent()) {
          setLoad((previous) =>
            previous?.tripId === tripId
              ? {
                  ...previous,
                  loading: false,
                  failed: !previous.data || previous.failed
                }
              : previous
          );
        }
      }
    },
    [startRead, tripId, workspace]
  );

  const refresh = useCallback<ItineraryView["refresh"]>(
    ({ protectDrafts = false } = {}) => {
      const result = read(protectDrafts);
      reconciling.current = result;
      return result.finally(() => {
        if (reconciling.current === result) reconciling.current = undefined;
      });
    },
    [read]
  );
  const checkForUpdates = useCallback(() => read(true), [read]);

  const current = load?.tripId === tripId ? load : undefined;
  const savedDays = current?.data?.days;
  const days = savedDays ?? [];
  const scheduledEntries = useMemo(() => {
    const byAttraction = new Map<number, ScheduledEntryTarget>();
    savedDays?.forEach(({ date, entries }, index) => {
      for (const entry of entries) {
        const target = {
          date,
          entryId: entry.entryId,
          dayNumber: index + 1,
          startClock: localClock(entry.timing.start),
          onAlternativePath: entry.alternativeId !== undefined
        };
        const hostId = isAttractionEntry(entry)
          ? entry.attractionId
          : undefined;
        for (const id of scheduledAttractionIds(entry))
          byAttraction.set(id, {
            ...target,
            hostName: id === hostId ? undefined : entry.name
          });
      }
    });
    return byAttraction;
  }, [savedDays]);
  const [anchor, setAnchor] = useState<{ tripId: number; date: string }>();
  const [columns, setColumns] = useState(1);
  const measureDayRow = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setColumns(
        Math.max(
          1,
          Math.floor(
            (entry.contentRect.width + DAY_COLUMN_GAP) /
              (DAY_COLUMN_MIN_WIDTH + DAY_COLUMN_GAP)
          )
        )
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const lastStart = Math.max(0, days.length - columns);
  const anchorIndex =
    anchor && anchor.tripId === tripId
      ? days.findIndex((day) => day.date >= anchor.date)
      : 0;
  const start =
    anchorIndex === -1 ? lastStart : Math.min(anchorIndex, lastStart);
  const visibleDays = days.slice(start, start + columns);
  const showDate = (date: string): void => {
    if (tripId !== undefined) setAnchor({ tripId, date });
  };
  const [focusTarget, setFocusTarget] = useState<
    { tripId: number } & (
      | { id: string; attractionId?: never }
      | { attractionId: number; id?: never }
    )
  >();
  const focusItineraryTarget = ({
    date,
    entryId,
    focusAttractionId
  }: ItineraryTarget): void => {
    if (tripId === undefined) return;
    if (!open || !visibleDays.some((day) => day.date === date)) showDate(date);
    setFocusTarget(
      focusAttractionId !== undefined
        ? { tripId, attractionId: focusAttractionId }
        : {
            tripId,
            id:
              entryId === undefined ? dayTargetId(date) : entryTargetId(entryId)
          }
    );
  };
  const focusReturnedAttraction = useEffectEvent(
    (attractionId: number, saved: GetItineraryResponse | undefined): void => {
      if (tripId === undefined) return;
      const target = locateAttraction(saved, attractionId);
      if (target) {
        const { date } = target;
        if (date && !visibleDays.some((day) => day.date === date)) {
          showDate(date);
        }
        setFocusTarget({ tripId, attractionId });
      } else if (visibleDays[0]) {
        setFocusTarget({ tripId, id: dayTargetId(visibleDays[0].date) });
      }
    }
  );
  useEffect(() => {
    if (!open && hasRequested()) return;
    if (!open || returnAttractionId === undefined) {
      void checkForUpdates();
      return;
    }
    const read = reconciling.current ?? checkForUpdates();
    let returning = true;
    void read.then((saved) => {
      if (returning) focusReturnedAttraction(returnAttractionId, saved);
    });
    return () => {
      returning = false;
    };
  }, [open, returnAttractionId, hasRequested, checkForUpdates]);
  useEffect(() => {
    if (!open || !focusTarget || focusTarget.tripId !== tripId) return;
    // Let the dialog restore focus before moving it to the revealed target.
    const frame = requestAnimationFrame(() => {
      const { id, attractionId } = focusTarget;
      document
        .getElementById(
          attractionId === undefined
            ? id
            : attractionFactsTriggerId(attractionId)
        )
        ?.focus();
      setFocusTarget(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focusTarget, tripId]);

  const scheduling = useItineraryScheduling({
    tripId,
    timeZone: current?.data?.timeZone,
    loadSaved: refresh,
    showDate,
    onDurationCorrected,
    workspace
  });
  const timingEditing = useItineraryTimingEdit(tripId, refresh, workspace);
  const dayNotes = useItineraryDayNotes(tripId, refresh, workspace);
  const dayMove = useItineraryDayMove(
    tripId,
    refresh,
    (target) => {
      showDate(target.date);
      focusItineraryTarget(target);
    },
    workspace
  );
  const dayContentsRemoval = useItineraryDayContentsRemoval(
    tripId,
    current?.data,
    refresh,
    focusItineraryTarget,
    workspace
  );
  const refreshFromControls = (): void => {
    if (timingEditing.pending?.recovery === "refresh") {
      void timingEditing.inspect();
    } else {
      void checkForUpdates();
    }
  };
  const [dragged, setDragged] = useState<DraggedItineraryItem>();
  return {
    saved: current?.data,
    days,
    unscheduledAttractions: current?.data?.unscheduledAttractions ?? [],
    loading: current?.loading ?? true,
    reconciling: current?.loading === true && current.reconciling === true,
    failed: current?.failed ?? false,
    newer: current?.newer ?? false,
    scheduledEntries,
    refresh,
    checkForUpdates,
    refreshFromControls,
    measureDayRow,
    start,
    lastStart,
    visibleDays,
    showDate,
    focusItineraryTarget,
    focusAttractionId:
      open && focusTarget?.tripId === tripId
        ? focusTarget?.attractionId
        : undefined,
    dragged,
    setDragged,
    scheduling,
    timingEditing,
    dayNotes,
    dayMove,
    dayContentsRemoval,
    onDurationCorrected
  };
};

export const ItineraryRefreshNotice = ({
  failed,
  newer,
  staleMessage
}: {
  failed: boolean;
  newer: boolean;
  staleMessage: string;
}): ReactElement | null => {
  if (!failed && !newer) return null;
  return (
    <MessageBar intent={failed ? "warning" : "info"}>
      <MessageBarBody>
        {failed
          ? `The itinerary couldn't be refreshed. ${staleMessage}`
          : "Newer itinerary data is available. Finish or resolve your change, then refresh to see it."}
      </MessageBarBody>
    </MessageBar>
  );
};

export const ItineraryDayPager = ({
  itinerary,
  refreshBlocked
}: {
  itinerary: ItineraryView;
  refreshBlocked: boolean;
}): ReactElement | null => {
  const classes = useClasses();
  const { days, start, lastStart, visibleDays, showDate, dragged } = itinerary;
  const hoverTimer = useRef<number | undefined>(undefined);
  const stopHover = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = undefined;
  }, []);
  useEffect(() => {
    window.addEventListener("dragend", stopHover);
    return () => {
      window.removeEventListener("dragend", stopHover);
      stopHover();
    };
  }, [stopHover]);
  const pageDuringDrag = (event: DragEvent, date?: string): void => {
    if (!date || !dragged) return;
    event.preventDefault();
    hoverTimer.current ??= window.setTimeout(() => showDate(date), 350);
  };

  if (!days.length) return null;

  return (
    <nav aria-label="Itinerary day navigation" className={classes.pager}>
      <span
        onDragOver={(event) => pageDuringDrag(event, days[start - 1]?.date)}
        onDragLeave={stopHover}
        onDrop={stopHover}
      >
        <Button
          appearance="subtle"
          size="small"
          icon={<ChevronLeft20Regular />}
          aria-label="Previous day"
          title="Previous day"
          disabled={start === 0}
          onClick={() => showDate(days[start - 1].date)}
        />
      </span>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button appearance="subtle" size="small">
            {visibleDays.length === 1
              ? `Day ${start + 1} of ${days.length}`
              : `Days ${start + 1}\u2013${start + visibleDays.length} of ${days.length}`}
          </Button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList className={classes.dateList}>
            {days.map((day) => (
              <MenuItem key={day.id} onClick={() => showDate(day.date)}>
                {formatItineraryDate(day.date)}
              </MenuItem>
            ))}
          </MenuList>
        </MenuPopover>
      </Menu>
      <span
        onDragOver={(event) =>
          pageDuringDrag(
            event,
            start < lastStart ? days[start + 1]?.date : undefined
          )
        }
        onDragLeave={stopHover}
        onDrop={stopHover}
      >
        <Button
          appearance="subtle"
          size="small"
          icon={<ChevronRight20Regular />}
          aria-label="Next day"
          title="Next day"
          disabled={start >= lastStart}
          onClick={() => showDate(days[start + 1].date)}
        />
      </span>
      <Button
        appearance="subtle"
        size="small"
        icon={<ArrowClockwise20Regular />}
        aria-label="Refresh itinerary"
        title="Refresh itinerary"
        disabledFocusable={refreshBlocked}
        onPointerDown={(event) => event.preventDefault()}
        onClick={itinerary.refreshFromControls}
      />
    </nav>
  );
};

export const ItineraryContent = ({
  itinerary,
  boardPlaceOrder,
  attractionLocations,
  onReorderPool,
  prepareBlocked,
  warningJumpBlocked,
  onPrepare,
  onEditTripData,
  onEditTripDates
}: {
  itinerary: ItineraryView;
  boardPlaceOrder: readonly string[];
  attractionLocations: ReadonlyMap<number, LocationResponse>;
  onReorderPool: PrepareBoardHandle["reorderWithinColumn"];
  prepareBlocked: boolean;
  warningJumpBlocked: boolean;
  onPrepare: () => void;
  onEditTripData: (attractionId: number) => void;
  onEditTripDates: (trigger: HTMLButtonElement) => void;
}): ReactElement => {
  const classes = useClasses();
  const {
    days,
    unscheduledAttractions,
    failed,
    newer,
    loading,
    checkForUpdates,
    visibleDays,
    measureDayRow,
    scheduling,
    timingEditing,
    dayNotes,
    dayMove,
    dayContentsRemoval,
    focusItineraryTarget,
    focusAttractionId,
    dragged,
    setDragged
  } = itinerary;
  const { draft, feedback } = scheduling;
  const { pending, rejections } = timingEditing;
  const writeBlocked =
    prepareBlocked ||
    (loading && !days.length) ||
    failed ||
    !!draft ||
    !!dayNotes.draft ||
    !!pending ||
    dayMove.activity ||
    !!dayMove.review ||
    !!dayMove.recovery ||
    dayContentsRemoval.activity ||
    !!dayContentsRemoval.review ||
    !!dayContentsRemoval.recovery;
  const moveDestinations = useMemo(() => dayMoveDestinations(days), [days]);
  const [hovered, setHovered] = useState<{
    date: string;
    slot: number;
    alternativeId?: number;
  }>();
  const [hoveredGroup, setHoveredGroup] = useState<number>();
  const [actionStatus, setActionStatus] = useState("");
  const poolSections = usePoolSections();
  const scheduleFromPool: typeof scheduling.choose = (
    attraction,
    day,
    origin,
    suggestion
  ) => {
    scheduling.choose(
      attraction,
      day,
      origin && {
        button: origin.button,
        onScheduled: () => poolSections.focusCity(attraction)
      },
      suggestion
    );
  };
  const [removingEntryId, setRemovingEntryId] = useState<number>();
  const [memberChoice, setMemberChoice] = useState<GroupMemberChoice>();
  const [itemChoice, setItemChoice] = useState<ItemChoice>();
  const [stayChoice, setStayChoice] = useState<StayChoice>();
  const [initialZoneTrigger, setInitialZoneTrigger] =
    useState<HTMLButtonElement>();
  const closeInitialZone = (): void => {
    setInitialZoneTrigger(undefined);
    requestAnimationFrame(() => {
      if (initialZoneTrigger?.isConnected) initialZoneTrigger.focus();
    });
  };
  const closeItem = (): void => {
    const trigger = itemChoice?.trigger;
    setItemChoice(undefined);
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus();
    });
  };
  const closeStay = (): void => {
    const trigger = stayChoice?.trigger;
    setStayChoice(undefined);
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus();
    });
  };
  const grouping = useItineraryGrouping(
    timingEditing,
    itinerary.onDurationCorrected,
    setActionStatus
  );
  const [factsTarget, setFactsTarget] = useState<{
    attractionId: number;
    trigger: HTMLButtonElement;
  }>();
  const factsLocation =
    factsTarget && locateAttraction(itinerary.saved, factsTarget.attractionId);
  const factsAttraction = factsLocation?.attraction;
  const durationEditKey =
    factsAttraction && visitDurationKey(factsAttraction.attractionId);
  const openFacts: OpenAttractionFacts = (attractionId, trigger) => {
    trigger.focus({ preventScroll: true });
    setFactsTarget({ attractionId, trigger });
  };
  const closeFacts = (): void => {
    setFactsTarget(undefined);
    requestAnimationFrame(() => {
      if (factsTarget?.trigger.isConnected) factsTarget.trigger.focus();
    });
  };
  const [moveChoice, setMoveChoice] = useState<{
    entry: Entry;
    sourceDate: string;
    position: MoveItineraryEntryRequest;
    offsets: string[];
  }>();
  const [transferRemoval, setTransferRemoval] =
    useState<TransferRemovalChoice>();
  const [transferEdit, setTransferEdit] = useState<{
    target: TransferTarget;
    trigger: HTMLButtonElement;
  }>();
  const editBoundaryTransfer = (
    target: BoundaryTarget,
    trigger: HTMLButtonElement
  ): void => {
    const { alternative, direction } = target;
    const connectedId =
      direction === "INCOMING"
        ? alternative.split?.entryId
        : alternative.reunionEntryId;
    const connectedEntry =
      connectedId === undefined
        ? undefined
        : days
            .flatMap(({ entries }) => entries)
            .find(({ entryId }) => entryId === connectedId);
    setTransferEdit({ target: { ...target, connectedEntry }, trigger });
  };
  const cancelMoveChoice = (): void => {
    if (!moveChoice) return;
    focusItineraryTarget({
      date: moveChoice.sourceDate,
      entryId: moveChoice.entry.entryId
    });
    setMoveChoice(undefined);
    timingEditing.discardRejection(moveChoice.entry.entryId, "move");
  };
  usePlanningDraft(!!moveChoice, cancelMoveChoice);
  const cancelTransferRemoval = (): void => {
    if (!transferRemoval) return;
    const { entry, day, action } = transferRemoval;
    timingEditing.discardRejection(entry.entryId, action);
    focusItineraryTarget({ date: day.date, entryId: entry.entryId });
    setTransferRemoval(undefined);
  };
  usePlanningDraft(!!transferRemoval, cancelTransferRemoval);
  const closeTransferEdit = (): void => {
    if (
      !transferEdit ||
      pending?.activity ||
      pending?.recovery === "unconfirmed"
    )
      return;
    const { target, trigger } = transferEdit;
    timingEditing.discardRejection(
      transferEndpoint(target).entryId,
      transferEditKind(target)
    );
    setTransferEdit(undefined);
    requestAnimationFrame(() => {
      if (trigger.isConnected) trigger.focus();
    });
  };
  usePlanningDraft(!!transferEdit, closeTransferEdit);
  const interactionBlocked =
    writeBlocked ||
    !!moveChoice ||
    !!transferRemoval ||
    !!transferEdit ||
    !!grouping.choice ||
    !!memberChoice ||
    !!itemChoice ||
    !!stayChoice;

  const closeMemberChoice = (): void => {
    if (!memberChoice) return;
    const { trigger } = memberChoice;
    const { host, member } = memberChoice.item;
    setMemberChoice(undefined);
    if (trigger?.isConnected) requestAnimationFrame(() => trigger.focus());
    else
      focusItineraryTarget({
        date: host.timing.start.slice(0, 10),
        focusAttractionId: member.attractionId
      });
  };
  const finishMemberChoice = (saved: GetItineraryResponse): void => {
    if (!memberChoice) return;
    const {
      item: { host, member },
      action
    } = memberChoice;
    const target = locateAttraction(saved, member.attractionId);
    setMemberChoice(undefined);
    if (target && !target.date && "place" in target.attraction) {
      poolSections.reveal(target.attraction);
    }
    focusItineraryTarget({
      date: target?.date ?? host.timing.start.slice(0, 10),
      entryId: host.entryId,
      focusAttractionId: target?.attraction.attractionId
    });
    setActionStatus(
      action === "edit-group-member-contribution"
        ? `${member.name}'s duration contribution updated.`
        : action === "remove-group-member"
          ? `${member.name} removed from the group.`
          : action === "extract-group-member"
            ? `${member.name} is now a separate entry.`
            : `${member.name} moved to another entry.`
    );
  };
  const reorderGroup = (
    host: GroupHost,
    attractionId: number,
    position: number
  ): void => {
    if (interactionBlocked || !host.groupedAttractions) return;
    const attractionIds = host.groupedAttractions.map(
      (member) => member.attractionId
    );
    const previousPosition = attractionIds.indexOf(attractionId);
    if (previousPosition < 0 || previousPosition === position) return;
    attractionIds.splice(previousPosition, 1);
    attractionIds.splice(position, 0, attractionId);
    void timingEditing.save(host.entryId, {
      action: "reorder-group",
      request: { attractionIds }
    });
  };

  const move = (entry: Entry, position: MoveItineraryEntryRequest): void => {
    if (writeBlocked || (moveChoice && position.startOffset === undefined))
      return;
    const { entryId, name } = entry;
    const source = days.find((day) =>
      day.entries.some((item) => item.entryId === entryId)
    );
    if (!source) return;
    if (isStayEndpoint(entry) && source.date !== position.date) {
      setActionStatus(
        "Use Edit stay to move its check-in or check-out to another date."
      );
      return;
    }
    const sourcePath = entriesOnPath(source.entries, entry.alternativeId);
    const index = sourcePath.findIndex((item) => item.entryId === entryId);
    const next = sourcePath[index + 1];
    if (
      source.date === position.date &&
      entry.alternativeId === position.alternativeId &&
      next?.entryId === position.beforeEntryId
    ) {
      focusItineraryTarget({ date: source.date, entryId });
      setActionStatus(`${name} is already in that position.`);
      return;
    }

    setActionStatus("");
    void timingEditing
      .save(entryId, { action: "move", position }, (saved, outcome) => {
        const destination = saved.days.find((day) =>
          day.entries.some((item) => item.entryId === entryId)
        );
        if (!destination) {
          focusItineraryTarget({ date: source.date });
          setActionStatus(
            `Saved itinerary reloaded. ${name} is no longer in the itinerary.`
          );
          return;
        }
        focusItineraryTarget({ date: destination.date, entryId });
        setActionStatus(
          outcome === "unconfirmed"
            ? `Saved itinerary reloaded. ${name} is on ${formatItineraryDate(destination.date)}.`
            : `${name} moved to ${formatItineraryDate(destination.date)}.`
        );
      })
      .then((error) => {
        if (!error) return;
        if (error.moveOffsets?.length === 2) {
          setMoveChoice({
            entry,
            position,
            sourceDate: source.date,
            offsets: error.moveOffsets
          });
          return;
        }
        if (error.transfersToRemove || error.boundaryRemoval) {
          setTransferRemoval({
            action: "move",
            entry,
            day: source,
            position,
            transfers: error.transfersToRemove ?? [],
            boundaryRemoval: error.boundaryRemoval
          });
          return;
        }
        focusItineraryTarget({ date: source.date, entryId });
      });
  };
  const remove = (
    entry: Entry,
    day: Day,
    removal?: RemoveItineraryEntryRequest
  ): void => {
    if (writeBlocked) return;
    setActionStatus("");
    void timingEditing
      .save(entry.entryId, { action: "remove", removal }, (saved) => {
        const present = saved.days.find((candidate) =>
          candidate.entries.some((item) => item.entryId === entry.entryId)
        );
        if (present) {
          focusItineraryTarget({
            date: present.date,
            entryId: entry.entryId
          });
          setActionStatus(
            `Saved itinerary reloaded. ${entry.name} is still in the itinerary.`
          );
          return;
        }
        const returned = isAttractionEntry(entry)
          ? saved.unscheduledAttractions.find(
              (item) => item.attractionId === entry.attractionId
            )
          : undefined;
        if (returned) poolSections.reveal(returned);
        focusItineraryTarget({
          date: day.date,
          focusAttractionId: returned?.attractionId
        });
        setActionStatus(
          isStayEndpoint(entry)
            ? `The stay at ${entry.name} was removed from the itinerary.`
            : `${entry.name} removed from the itinerary.`
        );
      })
      .then((error) => {
        if (!error) return;
        if (error.transfersToRemove || error.boundaryRemoval) {
          setTransferRemoval({
            action: "remove",
            entry,
            day,
            removal,
            transfers: error.transfersToRemove ?? [],
            boundaryRemoval: error.boundaryRemoval
          });
          return;
        }
        focusItineraryTarget({ date: day.date, entryId: entry.entryId });
      });
  };
  const endDrag = useCallback((): void => {
    setDragged(undefined);
    setHovered(undefined);
    setHoveredGroup(undefined);
  }, [setDragged]);
  useEffect(() => {
    window.addEventListener("dragend", endDrag);
    return () => window.removeEventListener("dragend", endDrag);
  }, [endDrag]);
  const dragSourceDate =
    dragged?.kind === "entry"
      ? dragged.entry.timing.start.slice(0, 10)
      : dragged?.kind === "member"
        ? dragged.host.timing.start.slice(0, 10)
        : undefined;
  // Keep the source mounted when hovering the pager reveals a different day.
  const renderedDays = days.filter(
    (day) => day.date === dragSourceDate || visibleDays.includes(day)
  );
  const returnToPool = (): void => {
    if (dragged?.kind === "member") {
      setMemberChoice({ item: dragged, action: "remove-group-member" });
    } else if (dragged?.kind === "entry") {
      itinerary.showDate(dragged.entry.timing.start.slice(0, 10));
      setRemovingEntryId(dragged.entry.entryId);
    }
    endDrag();
  };
  const canReturnToPool =
    dragged?.kind === "member" ||
    (dragged?.kind === "entry" &&
      isAttractionEntry(dragged.entry) &&
      dragged.entry.attractionGroup !== "EXCLUDED" &&
      !dragged.entry.warnings.includes("PERMANENTLY_CLOSED"));
  const pathAt = (event: DragEvent<HTMLElement>, day: Day): DayPath => {
    const key =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-itinerary-path]")?.dataset
            .itineraryPath
        : undefined;
    const alternativeId = key && key !== "main" ? Number(key) : undefined;
    return {
      ...day,
      alternativeId,
      entries: entriesOnPath(day.entries, alternativeId)
    };
  };
  const canDropOn = (item: DraggedItineraryItem, path: DayPath): boolean => {
    if (path.alternativeId === undefined) return true;
    switch (item.kind) {
      case "pool":
        return isIfPassingBy(item.attraction);
      case "entry":
        return canJoinAlternative(item.entry);
      case "member":
        return isIfPassingBy(item.member);
    }
  };
  const dragOver = (event: DragEvent<HTMLElement>, day: Day): void => {
    if (interactionBlocked || !dragged) return;
    const path = pathAt(event, day);
    if (
      !canDropOn(dragged, path) ||
      (dragged.kind === "entry" &&
        isStayEndpoint(dragged.entry) &&
        day.date !== dragSourceDate)
    ) {
      event.dataTransfer.dropEffect = "none";
      setHovered(undefined);
      setHoveredGroup(undefined);
      return;
    }
    const target = groupedDropTarget(event, path);
    if (dragged.kind === "member" && !canDropMember(dragged, target?.host)) {
      event.dataTransfer.dropEffect = "none";
      setHovered(undefined);
      setHoveredGroup(undefined);
      return;
    }
    const group =
      target &&
      (dragged.kind === "member" || foodDroppedOnEntry(dragged, target.host));
    event.preventDefault();
    event.dataTransfer.dropEffect = dragged.kind === "pool" ? "copy" : "move";
    setHoveredGroup(group ? target.host.entryId : undefined);
    if (group) {
      setHovered(undefined);
      return;
    }
    const slot = dropSlot(event, path);
    if (
      hovered?.date !== day.date ||
      hovered.slot !== slot ||
      hovered.alternativeId !== path.alternativeId
    ) {
      setHovered({ date: day.date, slot, alternativeId: path.alternativeId });
    }
  };
  const drop = (event: DragEvent<HTMLElement>, day: Day): void => {
    if (interactionBlocked || !dragged) return;
    const path = pathAt(event, day);
    if (!canDropOn(dragged, path)) return;
    event.preventDefault();
    const slot = dropSlot(event, path);
    const target = groupedDropTarget(event, path);
    const joined =
      target &&
      itinerary.saved &&
      foodDropCandidate(itinerary.saved, dragged, target.host);
    if (joined && target) {
      grouping.choose(target.host, joined);
    } else if (dragged.kind === "pool") {
      const button = event.currentTarget.ownerDocument.getElementById(
        `itinerary-add-${dragged.attraction.attractionId}`
      );
      scheduleFromPool(
        dragged.attraction,
        path,
        button instanceof HTMLButtonElement ? { button } : null,
        gapSuggestion(days, path, slot)
      );
    } else if (dragged.kind === "entry") {
      const before = path.entries
        .slice(slot)
        .find((entry) => entry.entryId !== dragged.entry.entryId);
      move(dragged.entry, {
        date: day.date,
        alternativeId: path.alternativeId,
        beforeEntryId: before?.entryId
      });
    } else {
      if (!canDropMember(dragged, target?.host)) {
        endDrag();
        return;
      } else if (!target) {
        setMemberChoice({
          item: dragged,
          action: "extract-group-member",
          date: day.date,
          alternativeId: path.alternativeId,
          beforeEntryId: path.entries[slot]?.entryId
        });
      } else if (target.host.entryId !== dragged.host.entryId) {
        setMemberChoice({
          item: dragged,
          action: "move-group-member",
          destinationEntryId: target.host.entryId
        });
      } else {
        reorderGroup(
          dragged.host,
          dragged.member.attractionId,
          target.memberIndex ??
            (dragged.host.groupedAttractions?.length ?? 1) - 1
        );
      }
    }
    endDrag();
  };
  const activeDraft = draft && (
    <ItineraryEntryDraft
      draft={draft}
      scheduling={scheduling}
      blocked={prepareBlocked}
    />
  );

  if (!days.length) {
    return failed ? (
      <MessageBar intent="error">
        <MessageBarBody>The itinerary couldn&apos;t be loaded.</MessageBarBody>
        <MessageBarActions>
          <Button
            size="small"
            disabledFocusable={loading}
            onClick={() => void checkForUpdates()}
          >
            Retry
          </Button>
        </MessageBarActions>
      </MessageBar>
    ) : (
      <Spinner label="Loading itinerary" />
    );
  }

  return (
    <div className={classes.itinerary}>
      <Button
        appearance="subtle"
        size="small"
        aria-haspopup="dialog"
        disabledFocusable={interactionBlocked}
        onClick={({ currentTarget }) => setInitialZoneTrigger(currentTarget)}
      >
        {itinerary.saved?.timeZone
          ? `Initial time zone: ${itinerary.saved.timeZone}`
          : "Set initial time zone"}
      </Button>
      {initialZoneTrigger && (
        <InitialZoneEditor
          editing={timingEditing}
          savedZone={itinerary.saved?.timeZone}
          onClose={closeInitialZone}
        />
      )}
      <DayNoteEditor editing={dayNotes} />
      <JoinAttractionDialog grouping={grouping} />
      {itemChoice && (
        <ItineraryItemDialog
          choice={itemChoice}
          days={days}
          timeZone={itinerary.saved?.timeZone}
          editing={timingEditing}
          blocked={prepareBlocked || failed}
          onClose={closeItem}
          onSaved={(message) => {
            setActionStatus(message);
            closeItem();
          }}
        />
      )}
      {stayChoice && (
        <ItineraryStayDialog
          choice={stayChoice}
          days={days}
          timeZone={itinerary.saved?.timeZone}
          editing={timingEditing}
          blocked={prepareBlocked || failed}
          onClose={closeStay}
          onSaved={(message) => {
            setActionStatus(message);
            closeStay();
          }}
        />
      )}
      {memberChoice && (
        <GroupMemberDialog
          choice={memberChoice}
          days={days}
          formatDate={formatItineraryDate}
          editing={timingEditing}
          blocked={writeBlocked}
          onClose={closeMemberChoice}
          onSaved={finishMemberChoice}
        />
      )}
      {factsAttraction && (
        <AttractionFactsDialog
          key={factsAttraction.attractionId}
          attraction={factsAttraction}
          timing={factsLocation.timing}
          sharesTime={factsLocation.sharesTime}
          importance={attractionImportance(factsAttraction).label}
          editing={timingEditing}
          blocked={interactionBlocked}
          onDurationSaved={(duration) => {
            itinerary.onDurationCorrected(
              factsAttraction.attractionId,
              duration
            );
            setActionStatus(
              `Visit duration updated for ${factsAttraction.name}.`
            );
            closeFacts();
          }}
          onClose={closeFacts}
          onEditTripData={() => {
            setFactsTarget(undefined);
            onEditTripData(factsAttraction.attractionId);
          }}
        />
      )}
      {moveChoice && (
        <MoveStartChoice
          entry={moveChoice.entry}
          offsets={moveChoice.offsets}
          onCancel={cancelMoveChoice}
          onChoose={(startOffset) => {
            setMoveChoice(undefined);
            move(moveChoice.entry, { ...moveChoice.position, startOffset });
          }}
        />
      )}
      {transferEdit && (
        <TransferEditor
          target={transferEdit.target}
          attractionLocations={attractionLocations}
          editing={timingEditing}
          onClose={closeTransferEdit}
          onSaved={setActionStatus}
        />
      )}
      {draft?.transfersToRemove && (
        <TransfersToRemoveDialog
          transfers={draft.transfersToRemove}
          scheduling
          blocked={prepareBlocked || !!draft.activity}
          onCancel={scheduling.cancel}
          onConfirm={() => void scheduling.submitWithTransfersToRemove()}
        />
      )}
      {transferRemoval && (
        <TransfersToRemoveDialog
          transfers={transferRemoval.transfers}
          boundaryTransfers={transferRemoval.boundaryRemoval?.transfers}
          blocked={writeBlocked}
          onCancel={cancelTransferRemoval}
          onConfirm={() => {
            const { entry, day, transfers, boundaryRemoval } = transferRemoval;
            const approvals = {
              transfersToRemove: transfers.map(({ transfer }) => transfer),
              ...(boundaryRemoval && {
                boundaryApproval: boundaryRemoval.approval
              })
            };
            setTransferRemoval(undefined);
            if (transferRemoval.action === "start") {
              transferRemoval.confirm(approvals.transfersToRemove);
            } else if (transferRemoval.action === "move") {
              move(entry, {
                ...transferRemoval.position,
                ...approvals
              });
            } else {
              remove(entry, day, {
                ...transferRemoval.removal,
                ...approvals
              });
            }
          }}
        />
      )}
      {feedback && <Text role="status">{feedback}</Text>}
      <Text
        role="status"
        className={actionStatus ? undefined : classes.visuallyHidden}
      >
        {actionStatus}
      </Text>
      {rejections.map(({ entryId, edit, message, inspected }) => {
        const kind = editKind(edit);
        if (
          (kind === "initial-zone" && initialZoneTrigger) ||
          kind === durationEditKey ||
          kind === itemChoice?.action ||
          kind === stayChoice?.action ||
          (kind === "move" && moveChoice?.entry.entryId === entryId) ||
          (kind === transferRemoval?.action &&
            transferRemoval.entry.entryId === entryId) ||
          (transferEdit &&
            kind === transferEditKind(transferEdit.target) &&
            transferEndpoint(transferEdit.target).entryId === entryId) ||
          (kind === "join" && grouping.choice?.host.entryId === entryId) ||
          (kind === memberChoice?.action &&
            memberChoice.item.host.entryId === entryId)
        )
          return null;
        const composition =
          "action" in edit &&
          edit.action !== "transfer" &&
          edit.action !== "alternative-transfer";
        const visible = visibleDays.some((day) =>
          day.entries.some((entry) => entry.entryId === entryId)
        );
        return (
          <MessageBar intent="error" key={`${entryId}:${kind}`}>
            <MessageBarBody>
              {composition || inspected || !visible
                ? message
                : "An entry change is still unsaved."}
            </MessageBarBody>
            <MessageBarActions>
              <Button
                size="small"
                onClick={() => timingEditing.discardRejection(entryId, kind)}
              >
                {composition ? "Dismiss" : "Discard entry change"}
              </Button>
            </MessageBarActions>
          </MessageBar>
        );
      })}
      {pending?.recovery &&
        editKind(pending.edit) !== durationEditKey &&
        !transferEdit &&
        !grouping.pending &&
        !memberChoice &&
        !itemChoice &&
        !stayChoice && (
          <MessageBar intent="warning">
            <MessageBarBody>
              {pending.recovery === "unconfirmed"
                ? "The entry save couldn't be confirmed. Inspect the saved itinerary before editing again."
                : "The entry change was saved, but the itinerary couldn't be refreshed."}
            </MessageBarBody>
            <MessageBarActions>
              <Button
                size="small"
                disabledFocusable={!!pending.activity}
                onClick={() => void timingEditing.inspect()}
              >
                {pending.recovery === "refresh"
                  ? "Refresh"
                  : "Inspect saved itinerary"}
              </Button>
            </MessageBarActions>
          </MessageBar>
        )}
      {draft && !visibleDays.some((day) => day.date === draft.intent.date) && (
        <Card size="small">
          <Caption1>{formatItineraryDate(draft.intent.date)}</Caption1>
          {activeDraft}
        </Card>
      )}
      <ItineraryRefreshNotice
        failed={
          failed &&
          !pending?.recovery &&
          !dayMove.recovery &&
          !dayContentsRemoval.recovery
        }
        newer={newer && !failed}
        staleMessage="Days and unscheduled attractions may be out of date."
      />
      <DayMoveFeedback editing={dayMove} />
      <DayContentsRemovalFeedback editing={dayContentsRemoval} />
      <ItineraryDragArea
        className={classes.itineraryColumns}
        aria-busy={loading}
        dragged={dragged}
      >
        <UnscheduledAttractions
          attractions={unscheduledAttractions}
          sections={poolSections}
          focusAttractionId={focusAttractionId}
          boardPlaceOrder={boardPlaceOrder}
          draggedAttraction={
            dragged?.kind === "pool" ? dragged.attraction : undefined
          }
          onReorder={async (attraction, anchorId, side) => {
            endDrag();
            if (await onReorderPool(attraction.attractionId, anchorId, side)) {
              if (await itinerary.refresh())
                setActionStatus(`${attraction.name} reordered on the board.`);
            } else {
              setActionStatus(
                "The order change wasn't confirmed. Check the saved board before reordering again."
              );
            }
          }}
          prepareBlocked={
            prepareBlocked ||
            !!draft ||
            !!pending ||
            !!dayNotes.draft ||
            !!moveChoice ||
            !!transferRemoval ||
            !!transferEdit ||
            !!grouping.choice ||
            !!memberChoice ||
            !!itemChoice ||
            !!stayChoice
          }
          onPrepare={onPrepare}
          days={days}
          formatDate={formatItineraryDate}
          scheduleBlocked={interactionBlocked}
          onSchedule={scheduleFromPool}
          onGrab={setDragged}
          onRelease={endDrag}
          onOpenFacts={openFacts}
          onReturnToPool={
            canReturnToPool && !interactionBlocked ? returnToPool : undefined
          }
        />
        <section
          ref={measureDayRow}
          aria-label="Itinerary days"
          className={classes.dayRow}
          style={{
            gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`
          }}
        >
          {renderedDays.map((day) => {
            const date = new Date(day.date);
            const label = formatItineraryDate(day.date);
            const hidden = !visibleDays.includes(day);
            const paths = pathsOnDay(day);
            const alternatives = itinerary.saved?.alternatives ?? [];
            const continuations = alternatives.flatMap((alternative) => {
              const { alternativeId } = alternative;
              if (paths.some((path) => path.alternativeId === alternativeId))
                return [];
              const path: DayPath = { ...day, alternativeId, entries: [] };
              const route = entriesOnRoute(days, path);
              const first = route[0];
              if (
                !first ||
                !alternativeOccupiesDay(
                  alternative,
                  day.date,
                  first.timing.zone
                )
              )
                return [];
              return [
                {
                  path,
                  name: first.name,
                  previous: route.findLast(
                    (entry) => entry.timing.start.slice(0, 10) < day.date
                  )
                }
              ];
            });
            const main = paths[0];
            const active = hovered?.date === day.date ? hovered : undefined;
            const timelineEntries =
              paths.length === 1
                ? day.entries
                : day.entries.toSorted(
                    (a, b) =>
                      Date.parse(a.timing.start) - Date.parse(b.timing.start)
                  );
            const entryOrder = (index: number): number => index * 4 + 2;
            const rowOrder = new Map(
              timelineEntries.map((entry, index) => [entry, entryOrder(index)])
            );
            const startTimes = timelineEntries.map((entry) =>
              Date.parse(entry.timing.start)
            );
            const timelineStyle: CSSProperties & {
              "--alternative-lanes": string;
            } = {
              "--alternative-lanes": `${(paths.length - 1) * 14}px`
            };
            const addItemAt =
              (
                path: DayPath,
                { after, before }: { after?: Entry; before?: Entry }
              ): ItineraryItemMenuChoice =>
              (kind, trigger) => {
                if (kind === "STAY") {
                  const index = before
                    ? path.entries.indexOf(before)
                    : after
                      ? path.entries.indexOf(after) + 1
                      : path.entries.length;
                  setStayChoice({
                    action: "add-stay",
                    date: day.date,
                    alternativeId: path.alternativeId,
                    beforeEntryId: path.entries[index]?.entryId,
                    trigger
                  });
                  return;
                }
                setItemChoice({
                  action: "add-item",
                  kind,
                  trigger,
                  date: day.date,
                  dayLabel: label,
                  afterEntryId: after?.entryId,
                  beforeEntryId: before?.entryId
                });
              };
            const addItemMenu = (path: DayPath, after: Entry): ReactElement => (
              <ItineraryItemMenu
                label={`Add item after ${after.name}`}
                blocked={interactionBlocked}
                onChoose={addItemAt(path, { after })}
              />
            );
            return (
              <Card
                key={day.id}
                role="article"
                aria-label={label}
                inert={hidden}
                className={mergeClasses(
                  classes.day,
                  hidden && classes.hiddenDragSource,
                  active && classes.activeDropTarget
                )}
                onDragOver={(event) => dragOver(event, day)}
                onDragLeave={(event) => {
                  if (
                    !(event.relatedTarget instanceof Node) ||
                    !event.currentTarget.contains(event.relatedTarget)
                  ) {
                    setHovered((target) =>
                      target?.date === day.date ? undefined : target
                    );
                    setHoveredGroup((target) =>
                      day.entries.some(({ entryId }) => entryId === target)
                        ? undefined
                        : target
                    );
                  }
                }}
                onDrop={(event) => drop(event, day)}
              >
                <div className={classes.dayHeader}>
                  <Text
                    as="h2"
                    className={classes.dayHeading}
                    aria-label={label}
                    id={dayTargetId(day.date)}
                    tabIndex={-1}
                  >
                    <time dateTime={day.date} className={classes.dayLabel}>
                      <Caption1>{weekday.format(date)}</Caption1>
                      <DayDateWithWarnings
                        day={day}
                        onJump={focusItineraryTarget}
                        jumpBlocked={warningJumpBlocked}
                        className={mergeClasses(
                          classes.dateNumber,
                          active && classes.activeDropDate
                        )}
                      />
                      <Caption1>{month.format(date)}</Caption1>
                    </time>
                  </Text>
                  {hasDayContents(day) && (
                    <ItineraryDayMenu
                      day={day}
                      destinations={moveDestinations}
                      blocked={
                        interactionBlocked ||
                        newer ||
                        timingEditing.hasClockInputs ||
                        rejections.length > 0
                      }
                      onMove={dayMove.move}
                      onRemove={dayContentsRemoval.open}
                      onEditTripDates={onEditTripDates}
                    />
                  )}
                </div>
                <ItineraryMovedDay
                  day={day}
                  days={days}
                  alternatives={alternatives}
                  jumpBlocked={
                    interactionBlocked ||
                    timingEditing.hasClockInputs ||
                    rejections.length > 0
                  }
                  onJump={(date) => focusItineraryTarget({ date })}
                />
                <ItineraryDayStatistics statistics={day.statistics} />
                <ItineraryDayActions
                  subject={label}
                  value={day.note}
                  blocked={interactionBlocked}
                  saved={dayNotes.savedDate === day.date}
                  onChooseItem={addItemAt(main, { after: main.entries.at(-1) })}
                  onEditNote={(restoreFocus) =>
                    dayNotes.open(day.date, label, day.note, restoreFocus)
                  }
                />
                {main.entries.length === 0 && (
                  <Caption1
                    data-itinerary-slot={0}
                    className={mergeClasses(
                      classes.emptyDropSlot,
                      active?.alternativeId === undefined &&
                        active?.slot === 0 &&
                        classes.activeEmptyDropSlot
                    )}
                  >
                    Drag attractions here
                  </Caption1>
                )}
                {continuations.map(({ path, name, previous }) => (
                  <div
                    key={path.alternativeId}
                    data-itinerary-path={path.alternativeId}
                    data-itinerary-slot={0}
                    className={mergeClasses(
                      classes.emptyDropSlot,
                      active?.alternativeId === path.alternativeId &&
                        classes.activeEmptyDropSlot
                    )}
                  >
                    <Caption1>
                      {`Alternative with ${name} ${previous ? "continues" : "starts here"}`}
                    </Caption1>
                    {previous && addItemMenu(path, previous)}
                  </div>
                ))}
                {day.entries.length > 0 && (
                  <div className={classes.timeline} style={timelineStyle}>
                    {paths.length > 1 && (
                      <ItineraryAlternativeRails
                        paths={paths}
                        alternatives={alternatives}
                      />
                    )}
                    {paths.map((path, lane) => {
                      const tail = path.entries.at(-1);
                      if (!tail) return null;
                      const tailOrder = rowOrder.get(tail) ?? 0;
                      const first = path.entries[0];
                      const route = entriesOnRoute(days, path);
                      const previousDateEntry = route[route.indexOf(first) - 1];
                      const alternative = alternatives.find(
                        ({ alternativeId }) =>
                          alternativeId === path.alternativeId
                      );
                      const start = Date.parse(
                        alternative?.periodStart ?? first.timing.start
                      );
                      const end = Date.parse(
                        alternative?.periodEnd ?? tail.timing.end
                      );
                      const incoming = alternative &&
                        route[0] === first && {
                          alternative,
                          direction: "INCOMING" as const,
                          endpoint: first
                        };
                      const outgoing = alternative &&
                        route.at(-1) === tail && {
                          alternative,
                          direction: "OUTGOING" as const,
                          endpoint: tail
                        };
                      // The fork precedes all stops at its start clock. Its return
                      // follows every stop covered by the alternative, on either rail.
                      const boundaryOrders = lane > 0 && {
                        start:
                          entryOrder(
                            startTimes.findIndex((time) => time >= start)
                          ) - 2,
                        end:
                          Math.max(
                            tailOrder,
                            entryOrder(
                              startTimes.findLastIndex((time) => time < end)
                            )
                          ) + 1
                      };
                      const activeSlot =
                        active?.alternativeId === path.alternativeId
                          ? active?.slot
                          : undefined;
                      const slotClass = (slot: number): string =>
                        mergeClasses(
                          classes.dropSlot,
                          classes.timelineConnector,
                          slot === activeSlot && classes.activeDropSlot
                        );
                      const pathStyle: CSSProperties & {
                        "--alternative-offset": string;
                      } = {
                        "--alternative-offset": `${lane * 14}px`
                      };
                      return (
                        <ol
                          key={path.alternativeId ?? "main"}
                          className={mergeClasses(
                            classes.pathList,
                            lane > 0 && classes.alternativePath
                          )}
                          data-itinerary-path={path.alternativeId ?? "main"}
                          aria-label={
                            path.alternativeId === undefined
                              ? "Main path"
                              : "Alternative path"
                          }
                          style={pathStyle}
                        >
                          {path.entries.map((entry, index) => {
                            const previousOnDay = path.entries[index - 1];
                            const previous = previousOnDay ?? previousDateEntry;
                            const order = rowOrder.get(entry) ?? 0;
                            const gap = previousOnDay
                              ? elapsedMinutes(
                                  previousOnDay.timing.end,
                                  entry.timing.start
                                ) -
                                transferMinutes(previousOnDay.outgoingTransfer)
                              : 0;
                            return (
                              <Fragment key={entry.entryId}>
                                <li
                                  data-itinerary-slot={index}
                                  style={{
                                    order:
                                      boundaryOrders && incoming && index === 0
                                        ? boundaryOrders.start
                                        : order - 1
                                  }}
                                  aria-hidden={
                                    (!previous &&
                                      !incoming &&
                                      activeSlot !== index) ||
                                    undefined
                                  }
                                  aria-label={
                                    activeSlot === index
                                      ? `Drop before ${entry.name}`
                                      : undefined
                                  }
                                  className={slotClass(index)}
                                >
                                  {previous && (
                                    <TransferLine
                                      from={previous}
                                      to={entry}
                                      blocked={interactionBlocked}
                                      onEdit={(trigger) =>
                                        setTransferEdit({
                                          target: { from: previous, to: entry },
                                          trigger
                                        })
                                      }
                                    />
                                  )}
                                  {!previous && incoming && (
                                    <>
                                      <BoundaryTransferLine
                                        target={incoming}
                                        blocked={interactionBlocked}
                                        onEdit={(trigger) =>
                                          editBoundaryTransfer(
                                            incoming,
                                            trigger
                                          )
                                        }
                                      />
                                      <div className={classes.gapItemActions}>
                                        <ItineraryItemMenu
                                          label={`Add item before ${entry.name} on the alternative`}
                                          blocked={interactionBlocked}
                                          onChoose={addItemAt(path, {
                                            before: entry
                                          })}
                                        />
                                      </div>
                                    </>
                                  )}
                                  {previous && (
                                    <div className={classes.gapItemActions}>
                                      {addItemMenu(path, previous)}
                                      {gap > 0 && (
                                        <Caption1>
                                          {freeTimeLabel(gap)}
                                        </Caption1>
                                      )}
                                    </div>
                                  )}
                                </li>
                                <TimelineEntry
                                  entry={entry}
                                  index={index}
                                  order={order}
                                  editing={timingEditing}
                                  blocked={interactionBlocked}
                                  groupDropActive={
                                    hoveredGroup === entry.entryId
                                  }
                                  onGrab={setDragged}
                                  onRelease={endDrag}
                                  onOpenFacts={openFacts}
                                  onReviewStartTransfers={(
                                    transfers,
                                    confirm
                                  ) =>
                                    setTransferRemoval({
                                      action: "start",
                                      entry,
                                      day,
                                      transfers,
                                      confirm
                                    })
                                  }
                                  onOpenItem={(item, trigger) => {
                                    if (isStayEndpoint(item)) {
                                      const endpoints = stayEndpoints(
                                        days,
                                        item.stay.stayId
                                      );
                                      if (!endpoints) {
                                        setActionStatus(
                                          "Both stay endpoints couldn't be loaded. Refresh the itinerary before editing the stay."
                                        );
                                        return;
                                      }
                                      setStayChoice({
                                        action: "edit-stay",
                                        ...endpoints,
                                        trigger
                                      });
                                      return;
                                    }
                                    if (
                                      item.kind === "CHECK_IN" ||
                                      item.kind === "CHECK_OUT"
                                    ) {
                                      setActionStatus(
                                        "Stay details couldn't be loaded. Refresh the itinerary before editing the stay."
                                      );
                                      return;
                                    }
                                    setItemChoice({
                                      action: "edit-item",
                                      item: { ...item, kind: item.kind },
                                      trigger
                                    });
                                  }}
                                  grouping={
                                    isGroupHost(entry) && itinerary.saved ? (
                                      <EntryGrouping
                                        entry={entry}
                                        itinerary={itinerary.saved}
                                        blocked={interactionBlocked}
                                        onChoose={grouping.choose}
                                        onReorder={reorderGroup}
                                        onChangeMember={setMemberChoice}
                                        onOpenFacts={openFacts}
                                        onGrab={setDragged}
                                        onRelease={endDrag}
                                      />
                                    ) : undefined
                                  }
                                  renderActions={(openTiming) => (
                                    <ItineraryEntryActions
                                      entry={entry}
                                      day={path}
                                      index={index}
                                      days={days}
                                      blocked={interactionBlocked}
                                      removing={
                                        removingEntryId === entry.entryId
                                      }
                                      onRemovingChange={(open) =>
                                        setRemovingEntryId(
                                          open ? entry.entryId : undefined
                                        )
                                      }
                                      onEditTiming={openTiming}
                                      formatDate={formatItineraryDate}
                                      onMove={(position) =>
                                        move(entry, position)
                                      }
                                      onRemove={(removal) =>
                                        remove(entry, path, removal)
                                      }
                                    />
                                  )}
                                />
                              </Fragment>
                            );
                          })}
                          <li
                            data-itinerary-slot={path.entries.length}
                            style={{
                              order:
                                boundaryOrders && outgoing
                                  ? boundaryOrders.end
                                  : tailOrder + 1
                            }}
                            aria-label={
                              activeSlot === path.entries.length
                                ? path.alternativeId === undefined
                                  ? "Drop at the end of the day"
                                  : "Drop last on this alternative day"
                                : undefined
                            }
                            className={slotClass(path.entries.length)}
                          >
                            {outgoing && (
                              <BoundaryTransferLine
                                target={outgoing}
                                blocked={interactionBlocked}
                                onEdit={(trigger) =>
                                  editBoundaryTransfer(outgoing, trigger)
                                }
                              />
                            )}
                            {(path.alternativeId === undefined ||
                              tail.timing.end.startsWith(`${day.date}T`)) && (
                              <div className={classes.gapItemActions}>
                                {addItemMenu(path, tail)}
                              </div>
                            )}
                          </li>
                        </ol>
                      );
                    })}
                  </div>
                )}
                {draft?.intent.date === day.date && activeDraft}
              </Card>
            );
          })}
        </section>
      </ItineraryDragArea>
    </div>
  );
};
