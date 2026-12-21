import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
  useLayoutEffect,
  useContext,
  useId,
  useMemo,
  useImperativeHandle
} from "react";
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
  Field,
  MessageBar,
  MessageBarBody,
  Select,
  Spinner,
  Text,
  useEventCallback
} from "@fluentui/react-components";
import {
  ArrowClockwise20Regular,
  Filter20Regular
} from "@fluentui/react-icons";
import { starActionLabel } from "./AttractionItem";
import AttractionList from "./AttractionList";
import type { Attraction, AttractionListProps } from "./AttractionList.types";
import "../styles/Board.css";
import {
  fetchTripBoard,
  type TripAttractionFromServer
} from "../../my-trip/infra/TripApi";
import {
  isBoardRemoval,
  type BoardRemovalChange,
  type ItineraryRemoval,
  type TripPlanningChange
} from "../../my-trip/domain/TripPlanning.types";
import { useTripPlanningSave } from "../../my-trip/useTripPlanningSave";
import {
  TripPlanningWorkspace,
  usePlanningReads
} from "../../my-trip/useTripPlanningWorkspace";
import { MarkedPlanningChange } from "../../my-trip/MarkedPlanningChange";
import {
  destinationKey,
  type TouristDestination,
  type BoardProps
} from "./Board.types";
import {
  mapSavedTripAttractionsToBoard,
  setPermanentClosureInCities
} from "../utils/Mapper";
import { setAttractionPermanentlyClosed } from "../../continent/infra/ManagerApi";
import { BoardColumnHeader } from "./BoardColumnHeader";
import { DestinationBadge, labelDestinations } from "./DestinationBadge";
import { BoardRemovalDialog } from "./BoardRemovalDialog";
import { BoardEditButton, type BoardEditControlMode } from "./BoardEditButton";
import { useBoardReviews } from "./useBoardReviews";
import {
  itineraryRemovalFor,
  remainingItineraryRemoval,
  useBoardRemovalPreview
} from "./useBoardRemovalPreview";
import {
  applyPrepareChanges,
  buildPrepareChanges,
  COLUMN_TO_GROUP,
  indexBoard,
  sameColumn,
  type BoardPlacement
} from "../utils/PrepareDraft";
import {
  formatVisitDuration,
  sameVisitDuration,
  type AttractionTimeEdit
} from "../utils/AttractionTimes";
import {
  formatWeeklyHours,
  rankWorkingHours,
  sameWorkingHours
} from "../utils/WorkingHours";

export type { Column, TouristDestination } from "./Board.types";

type RemoveChange = Extract<TripPlanningChange, { type: "remove" }>;
type MoveChange = Extract<TripPlanningChange, { type: "move" }>;
type CardEdit = Extract<
  TripPlanningChange,
  { type: "note" | "must-visit" | "working-hours" | "visit-time" }
>;

function cardFieldsFor(change: CardEdit): Partial<Attraction> {
  switch (change.type) {
    case "note":
      return { note: change.note ?? "" };
    case "must-visit":
      return { mustVisit: change.mustVisit };
    case "working-hours":
      return { workingHours: change.workingHours ?? undefined };
    case "visit-time":
      return { visitDuration: change.visitDuration ?? undefined };
  }
}

function withoutAttractions(
  cities: TouristDestination[],
  ids: ReadonlySet<number>
): TouristDestination[] {
  return cities
    .map((city) => ({
      ...city,
      columns: city.columns.map((column) => ({
        ...column,
        tasks: column.tasks.filter((task) => !ids.has(task.id))
      }))
    }))
    .filter((city) => city.columns.some((column) => column.tasks.length > 0));
}

function savedBoardIncludes(
  board: TripAttractionFromServer[],
  change: TripPlanningChange
): boolean {
  if (change.type === "dates" || change.type === "arrange") return false;
  const item = board.find(
    ({ attractionId }) => attractionId === change.attractionId
  );
  if (change.type === "remove") return !item;
  if (!item) return false;
  switch (change.type) {
    case "attach":
      return item.attractionGroup === change.attractionGroup;
    case "must-visit":
      return item.mustVisit === change.mustVisit;
    case "note":
      return (item.note ?? "") === (change.note ?? "");
    case "visit-time":
      return sameVisitDuration(item.visitDuration, change.visitDuration);
    case "working-hours":
      return sameWorkingHours(item.workingHours, change.workingHours);
    case "move": {
      const placement = indexBoard(mapSavedTripAttractionsToBoard(board)).get(
        change.attractionId
      );
      if (!placement || item.attractionGroup !== change.targetGroup)
        return false;
      const { tasks } = placement.column;
      const index = tasks.findIndex(({ id }) => id === change.attractionId);
      return (
        (tasks[index - 1]?.id ?? null) === change.previousAttractionId &&
        (tasks[index + 1]?.id ?? null) === change.nextAttractionId
      );
    }
  }
}

function restorationIndex(
  removed: BoardPlacement,
  tasks: Attraction[],
  history: Map<number, BoardPlacement>
): number {
  const present = new Set(tasks.map((task) => task.id));
  const reference =
    Array.from(history.values())
      .reverse()
      .find(
        (placement) =>
          sameColumn(placement, removed) &&
          placement.column.tasks.some((task) => task.id === removed.task.id) &&
          placement.column.tasks.some((task) => present.has(task.id))
      ) ?? removed;
  const index = reference.column.tasks.findIndex(
    (task) => task.id === removed.task.id
  );
  const next = reference.column.tasks
    .slice(index + 1)
    .find((task) => present.has(task.id));
  if (next) return tasks.findIndex((task) => task.id === next.id);
  const previous = reference.column.tasks
    .slice(0, index)
    .reverse()
    .find((task) => present.has(task.id));
  return previous ? tasks.findIndex((task) => task.id === previous.id) + 1 : 0;
}

interface DragState {
  fromColumnId: string;
  attractionId: number;
  height: number; // px height of dragged item
}

interface DragUIState {
  overColumnId: string | null;
  insertionIndex: number; // -1 when none
}

// No local sample; expect data to be passed in via props

const Board: React.FC<BoardProps> = ({
  ref,
  initialCities,
  tripId,
  tripDates,
  initialReviewData,
  initialSavedAttractionIds,
  onPlanningChange,
  onReloadSavedPlanning,
  onRefreshScheduledStatus,
  onItineraryEntriesRemoved,
  onAttractionTimeSaved,
  onCitiesChange,
  onPrepareDraftChange,
  plan,
  revealedAttractionId,
  visitHistory,
  mode: boardMode
}) => {
  const workspace = useContext(TripPlanningWorkspace);
  const { start: startRead } = usePlanningReads(tripId, workspace);
  const [cities, setCities] = useState<TouristDestination[]>(
    initialCities ?? []
  );
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragUI, setDragUI] = useState<DragUIState>({
    overColumnId: null,
    insertionIndex: -1
  });
  const readOnly = boardMode !== "edit";
  const rankedHours = useMemo(
    () =>
      readOnly
        ? []
        : rankWorkingHours(
            cities.flatMap((city) =>
              city.columns.flatMap((column) =>
                column.tasks.map(({ workingHours }) => workingHours)
              )
            )
          ),
    [cities, readOnly]
  );
  const isPlanMode = boardMode === "readOnly";
  const reviewMode = boardMode === "review";
  // "prepare" is a staging mode: you may add, remove and re-group attractions
  // (like edit) but per-attraction detail edits are disabled.
  const isPrepare = boardMode === "prepare";
  const canManageAttractions = boardMode === "edit" || boardMode === "prepare";
  const detailControls: BoardEditControlMode = !readOnly
    ? "active"
    : isPlanMode
      ? "reserved"
      : "hidden";
  const removeControls = canManageAttractions ? "active" : detailControls;
  const persistImmediately = boardMode === "edit";
  const savedAttractionIdsRef = useRef<Set<number>>(
    new Set(initialSavedAttractionIds ?? [])
  );
  const savedCitiesRef = useRef(initialCities ?? []);
  const previousModeRef = useRef(boardMode);
  // Bumped after a prepare-mode commit to re-render the pending count/button,
  // whose source of truth (saved attraction ids) lives in a ref.
  const [, setCommitVersion] = useState(0);
  const [saveNotice, setSaveNotice] = useState<{ count: number }>();
  const savedPrepareCount = saveNotice?.count ?? 0;
  const activePrepareSave = useRef<Promise<boolean> | null>(null);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const inspecting = useRef(false);
  const [inspectionLoading, setInspectionLoading] = useState(false);
  const [inspectionError, setInspectionError] = useState<string>();
  const [refreshingBoard, setRefreshingBoard] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState<"stale" | "newer">();
  const [inspectedCities, setInspectedCities] =
    useState<TouristDestination[]>();
  // Board moves made in prepare mode, ordered by their latest move.
  const pendingBoardMovesRef = useRef<number[]>([]);
  // Later re-adds may need neighbours from an earlier removal snapshot.
  const removedPlacementsRef = useRef(new Map<number, BoardPlacement>());
  const preparedRemovalsRef = useRef(new Map<number, BoardRemovalChange>());
  const prepareOrderRef = useRef((initialCities ?? []).map(destinationKey));
  const boardElementRef = useRef<HTMLDivElement>(null);
  const [highlightedAttractionIds, setHighlightedAttractionIds] = useState(
    new Set<number>()
  );
  const [collapsedByCity, setCollapsedByCity] = useState<
    Record<string, boolean>
  >({});
  const revealedDestination =
    revealedAttractionId === undefined
      ? undefined
      : cities.find((city) =>
          city.columns.some((column) =>
            column.tasks.some((task) => task.id === revealedAttractionId)
          )
        );
  const revealPlace =
    revealedDestination && destinationKey(revealedDestination);
  useLayoutEffect(() => {
    if (revealPlace === undefined) return;
    setCollapsedByCity((current) =>
      current[revealPlace] ? { ...current, [revealPlace]: false } : current
    );
    const frame = requestAnimationFrame(() => {
      const card = boardElementRef.current?.querySelector<HTMLElement>(
        '[data-revealed-attraction="true"]'
      );
      card?.scrollIntoView({ block: "center" });
      card?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [revealedAttractionId, revealPlace]);
  const {
    preview: removalPreview,
    open: openRemovalPreview,
    close: closeRemovalPreview
  } = useBoardRemovalPreview(tripId);
  const { reviewStates, changeReview } = useBoardReviews(
    tripId,
    initialReviewData
  );
  const replaceSavedCities = useCallback((next: TouristDestination[]): void => {
    savedCitiesRef.current = next;
    setCities(next);
  }, []);
  const acceptSavedBoard = useCallback(
    (board: TripAttractionFromServer[], next: TouristDestination[]): void => {
      replaceSavedCities(next);
      prepareOrderRef.current = next.map(destinationKey);
      savedAttractionIdsRef.current = new Set(
        board.map((item) => item.attractionId)
      );
      pendingBoardMovesRef.current = [];
      removedPlacementsRef.current.clear();
      preparedRemovalsRef.current.clear();
      setRefreshStatus(undefined);
    },
    [replaceSavedCities]
  );
  const refreshBoard = useCallback(async (): Promise<void> => {
    if (
      tripId === undefined ||
      reviewMode ||
      inspecting.current ||
      inspectionOpen ||
      workspace?.isWriting()
    )
      return;
    const request = startRead();
    setRefreshingBoard(true);
    try {
      const [board] = await Promise.all([
        fetchTripBoard(tripId, request.signal),
        onRefreshScheduledStatus?.()
      ]);
      if (!request.isCurrent()) return;
      const next = mapSavedTripAttractionsToBoard(board);
      if (workspace?.hasLocalWork()) {
        setRefreshStatus(
          JSON.stringify(next) === JSON.stringify(savedCitiesRef.current)
            ? undefined
            : "newer"
        );
        return;
      }
      acceptSavedBoard(board, next);
    } catch {
      if (request.isCurrent()) setRefreshStatus("stale");
    } finally {
      if (request.isLatest()) setRefreshingBoard(false);
    }
  }, [
    tripId,
    reviewMode,
    onRefreshScheduledStatus,
    inspectionOpen,
    workspace,
    startRead,
    acceptSavedBoard
  ]);
  const inspectPlanning = useCallback(
    async (change: TripPlanningChange): Promise<boolean> => {
      if (tripId === undefined)
        throw new Error("A trip is required to inspect saved planning.");
      inspecting.current = true;
      setRefreshingBoard(false);
      const request = startRead();
      try {
        const board = await fetchTripBoard(tripId, request.signal);
        if (!request.isCurrent())
          throw new Error(
            "The inspection was superseded. Try inspecting again."
          );
        await onReloadSavedPlanning?.();
        if (!request.isCurrent())
          throw new Error(
            "The inspection was superseded. Try inspecting again."
          );
        acceptSavedBoard(board, mapSavedTripAttractionsToBoard(board));
        return savedBoardIncludes(board, change);
      } catch (error) {
        if (request.isCurrent()) setRefreshStatus("stale");
        throw error;
      } finally {
        inspecting.current = false;
      }
    },
    [onReloadSavedPlanning, tripId, startRead, acceptSavedBoard]
  );
  const planning = useTripPlanningSave(tripId, inspectPlanning, workspace);
  const {
    submit: submitPlanning,
    save: savePlanning,
    isBlocked: isPlanningBlocked,
    clearSaveError
  } = planning;
  const rejectedChange =
    planning.feedback?.state === "error" && !planning.feedback.unconfirmed
      ? planning.feedback.failedChange
      : undefined;
  const removalRejection =
    planning.feedback?.needsRemovalReview && isBoardRemoval(rejectedChange)
      ? rejectedChange
      : undefined;
  const reviewRejectedRemoval = useCallback(() => {
    if (!removalRejection || !planning.feedback) return;
    const { attractionId, type } = removalRejection;
    const proposal = planning.feedback.proposal;
    const task = indexBoard(savedCitiesRef.current).get(attractionId)?.task;
    openRemovalPreview({
      operation: type === "move" ? "exclude" : "remove",
      name: task?.name ?? proposal.subjectName,
      attractionIds: [attractionId],
      reviewAgain: true,
      apply: (selection) => {
        const change = {
          ...removalRejection,
          itineraryRemoval: itineraryRemovalFor(selection)
        };
        clearSaveError();
        if (isPrepare) {
          preparedRemovalsRef.current.set(attractionId, change);
        } else {
          submitPlanning({ ...proposal, changes: [change] });
        }
      }
    });
  }, [
    removalRejection,
    planning.feedback,
    openRemovalPreview,
    clearSaveError,
    isPrepare,
    submitPlanning
  ]);
  const correction = useMemo((): AttractionListProps["correction"] => {
    if (
      !rejectedChange ||
      (rejectedChange.type !== "note" &&
        rejectedChange.type !== "working-hours" &&
        rejectedChange.type !== "visit-time")
    )
      return;
    if (rejectedChange.type === "working-hours") {
      return {
        attractionId: rejectedChange.attractionId,
        field: rejectedChange.type,
        workingHours: rejectedChange.workingHours
      };
    }
    return {
      attractionId: rejectedChange.attractionId,
      field: rejectedChange.type,
      value:
        rejectedChange.type === "note"
          ? (rejectedChange.note ?? "")
          : formatVisitDuration(rejectedChange.visitDuration)
    };
  }, [rejectedChange]);
  const commitRemoval = useCallback(
    (change: TripPlanningChange) => {
      if (change.type === "remove") {
        savedAttractionIdsRef.current.delete(change.attractionId);
        replaceSavedCities(
          withoutAttractions(
            savedCitiesRef.current,
            new Set([change.attractionId])
          )
        );
        if (change.itineraryRemoval) onItineraryEntriesRemoved?.();
      }
    },
    [replaceSavedCities, onItineraryEntriesRemoved]
  );

  useLayoutEffect(() => {
    onPlanningChange?.(planning.feedback);
  }, [onPlanningChange, planning.feedback]);
  useEffect(() => {
    onCitiesChange?.(cities);
  }, [cities, onCitiesChange]);
  const categoryOptions = [
    "POINT_OF_INTEREST_AND_LANDMARK",
    "HISTORIC_SITE",
    "RELIGIOUS_SITE",
    "ARENA_AND_STADIUM",
    "OTHER_LANDMARK",
    "SPECIALITY_MUSEUM",
    "ART_MUSEUM",
    "HISTORY_MUSEUM",
    "SCIENCE_MUSEUM",
    "OTHER_MUSEUM",
    "PARK",
    "NATURE_AND_WILDLIFE_AREA",
    "OTHER_NATURE_AND_PARK",
    "LAND_BASED_ACTIVITY",
    "AIR_BASED_ACTIVITY",
    "WATER_BASED_ACTIVITY",
    "OTHER_OUTDOOR_ACTIVITY",
    "SPORTING_EVENT",
    "CULTURAL_EVENT",
    "THEATRE_EVENT",
    "OTHER_EVENT",
    "SHOPPING",
    "ZOO_AND_AQUARIUM",
    "NIGHTLIFE",
    "FOOD",
    "DRINK",
    "WILDLIFE_TOUR",
    "EXTREME_SPORT_TOUR",
    "OTHER_TOUR",
    "WATER_AND_AMUSEMENT_PARK",
    "FILM_AND_TV_TOUR",
    "CLASS_AND_WORKSHOP",
    "OTHER_FUN_AND_GAME",
    "SPA_AND_WELLNESS",
    "EATERY",
    "BEVERAGE_SPOT"
  ] as const;

  interface Filters {
    isCountrywide: "any" | "true" | "false";
    mustVisit: "any" | "true" | "false";
    isTraditional: "any" | "true" | "false";
    stable: "any" | "true" | "false";
    category: "any" | (typeof categoryOptions)[number];
  }
  const [filters, setFilters] = useState<Filters>({
    isCountrywide: "any",
    mustVisit: "any",
    isTraditional: "any",
    stable: "any",
    category: "any"
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();

  const updateFilter =
    (key: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => {
      const value = e.target.value as Filters[typeof key];
      setFilters((prev) => ({ ...prev, [key]: value }));
    };

  const resetFilters = useCallback(
    () =>
      setFilters({
        isCountrywide: "any",
        mustVisit: "any",
        isTraditional: "any",
        stable: "any",
        category: "any"
      }),
    []
  );

  const matchesFilters = (task: Attraction): boolean =>
    (filters.isCountrywide === "any" ||
      (filters.isCountrywide === "true") === task.isCountrywide) &&
    (filters.mustVisit === "any" ||
      (filters.mustVisit === "true") === task.mustVisit) &&
    (filters.isTraditional === "any" ||
      (filters.isTraditional === "true") === task.isTraditional) &&
    (filters.stable === "any" || (filters.stable === "true") === task.stable) &&
    (filters.category === "any" || filters.category === task.category);

  const isShown = (task: Attraction): boolean =>
    task.id === revealedAttractionId || matchesFilters(task);

  const onDragStart = useCallback(
    (colId: string, attractionId: number) => (e: React.DragEvent) => {
      if (isPlanningBlocked()) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", ""); // required for Firefox
      const element = e.currentTarget as HTMLElement;
      const height = element.getBoundingClientRect().height;
      setDragState({ fromColumnId: colId, attractionId, height });
    },
    [isPlanningBlocked]
  );

  const onDragOverColumn = useCallback(
    (colId: string) => (e: React.DragEvent<HTMLDivElement>) => {
      if (!dragState || isPlanningBlocked()) return;
      e.preventDefault();
      const tasksUl = e.currentTarget.querySelector("ul.attractions");
      if (!tasksUl) return;
      const taskEls = Array.from(tasksUl.children).filter((el) =>
        el.classList.contains("attraction")
      ) as HTMLLIElement[];
      let insertionIndex = taskEls.length;
      for (let i = 0; i < taskEls.length; i++) {
        const rect = taskEls[i].getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (e.clientY < mid) {
          insertionIndex = i;
          break;
        }
      }
      setDragUI((prev) => {
        if (
          prev.overColumnId === colId &&
          prev.insertionIndex === insertionIndex
        )
          return prev;
        return { overColumnId: colId, insertionIndex };
      });
    },
    [dragState, isPlanningBlocked]
  );

  const onDragLeaveColumn = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!dragState || isPlanningBlocked()) return;
      if (e.currentTarget.contains(e.relatedTarget as Node)) return;
      setDragUI({ overColumnId: null, insertionIndex: -1 });
    },
    [dragState, isPlanningBlocked]
  );

  const onDrop = useCallback(
    (targetColumnId: string, visibleTargetAttractionIds: number[]) =>
      (e: React.DragEvent) => {
        e.preventDefault();
        if (!dragState || isPlanningBlocked()) return;
        let sourceCityIdx = -1,
          sourceColIdx = -1;
        let targetCityIdx = -1,
          targetColIdx = -1;
        for (let cityIndex = 0; cityIndex < cities.length; cityIndex++) {
          const city = cities[cityIndex];
          const sourceIndex = city.columns.findIndex(
            (column) => column.id === dragState.fromColumnId
          );
          if (sourceIndex !== -1) {
            sourceCityIdx = cityIndex;
            sourceColIdx = sourceIndex;
          }
          const targetIndex = city.columns.findIndex(
            (column) => column.id === targetColumnId
          );
          if (targetIndex !== -1) {
            targetCityIdx = cityIndex;
            targetColIdx = targetIndex;
          }
        }
        if (
          sourceCityIdx === -1 ||
          sourceColIdx === -1 ||
          targetCityIdx === -1 ||
          targetColIdx === -1
        ) {
          return;
        }
        if (sourceCityIdx !== targetCityIdx) {
          setDragState(null);
          setDragUI({ overColumnId: null, insertionIndex: -1 });
          return;
        }

        const nextCities = cities.map((city) => ({
          ...city,
          columns: city.columns.map((column) => ({
            ...column,
            tasks: [...column.tasks]
          }))
        }));
        const sourceColumn = nextCities[sourceCityIdx].columns[sourceColIdx];
        const targetColumn = nextCities[targetCityIdx].columns[targetColIdx];
        const sourceTaskIndex = sourceColumn.tasks.findIndex(
          (task) => task.id === dragState.attractionId
        );
        const attraction = sourceColumn.tasks[sourceTaskIndex];
        if (!attraction) return;

        sourceColumn.tasks.splice(sourceTaskIndex, 1);
        let visibleInsertionIndex =
          dragUI.overColumnId === targetColumnId && dragUI.insertionIndex >= 0
            ? dragUI.insertionIndex
            : visibleTargetAttractionIds.length;
        const draggedVisibleIndex = visibleTargetAttractionIds.indexOf(
          attraction.id
        );
        if (
          sourceColumn === targetColumn &&
          draggedVisibleIndex >= 0 &&
          draggedVisibleIndex < visibleInsertionIndex
        ) {
          visibleInsertionIndex--;
        }
        const visibleIdsAfterRemoval = visibleTargetAttractionIds.filter(
          (attractionId) => attractionId !== attraction.id
        );
        visibleInsertionIndex = Math.max(
          0,
          Math.min(visibleInsertionIndex, visibleIdsAfterRemoval.length)
        );
        const nextVisibleId = visibleIdsAfterRemoval[visibleInsertionIndex];
        const previousVisibleId =
          visibleIdsAfterRemoval[visibleInsertionIndex - 1];
        let insertionIndex = targetColumn.tasks.length;
        if (nextVisibleId !== undefined) {
          insertionIndex = targetColumn.tasks.findIndex(
            (task) => task.id === nextVisibleId
          );
        } else if (previousVisibleId !== undefined) {
          insertionIndex =
            targetColumn.tasks.findIndex(
              (task) => task.id === previousVisibleId
            ) + 1;
        }
        targetColumn.tasks.splice(insertionIndex, 0, attraction);

        const placementChanged =
          sourceColumn !== targetColumn || insertionIndex !== sourceTaskIndex;
        if (placementChanged) {
          const targetGroup = COLUMN_TO_GROUP[targetColumn.title];
          const change: MoveChange = {
            type: "move",
            attractionId: attraction.id,
            targetGroup,
            previousAttractionId:
              targetColumn.tasks[insertionIndex - 1]?.id ?? null,
            nextAttractionId: targetColumn.tasks[insertionIndex + 1]?.id ?? null
          };
          const isExclusion =
            isBoardRemoval(change) && sourceColumn !== targetColumn;
          const apply = (itineraryRemoval?: ItineraryRemoval): void => {
            if (isPlanningBlocked()) return;
            if (
              tripId !== undefined &&
              targetGroup &&
              (persistImmediately || isPlanMode)
            ) {
              submitPlanning({
                subjectIds: [attraction.id],
                subjectName: attraction.name,
                description: `Move to ${targetColumn.title}`,
                changes: [{ ...change, itineraryRemoval }],
                onCommitted: (committed) => {
                  replaceSavedCities(nextCities);
                  if (committed.type === "move" && committed.itineraryRemoval) {
                    onItineraryEntriesRemoved?.();
                  }
                }
              });
            } else if (isPrepare) {
              if (tripId !== undefined && targetGroup) {
                pendingBoardMovesRef.current = [
                  ...pendingBoardMovesRef.current.filter(
                    (id) => id !== attraction.id
                  ),
                  attraction.id
                ];
                if (isExclusion) {
                  preparedRemovalsRef.current.set(attraction.id, {
                    ...change,
                    itineraryRemoval
                  });
                } else if (targetGroup !== "EXCLUDED") {
                  preparedRemovalsRef.current.delete(attraction.id);
                }
                if (
                  removalRejection?.type === "move" &&
                  removalRejection.attractionId === attraction.id &&
                  (isExclusion || targetGroup !== "EXCLUDED")
                ) {
                  clearSaveError();
                }
              }
              setCities(nextCities);
            } else {
              replaceSavedCities(nextCities);
            }
          };
          if (
            tripId !== undefined &&
            isExclusion &&
            (!isPrepare || savedAttractionIdsRef.current.has(attraction.id))
          ) {
            openRemovalPreview({
              operation: "exclude",
              name: attraction.name,
              attractionIds: [attraction.id],
              apply: (selection) => apply(itineraryRemovalFor(selection))
            });
          } else apply();
        }
        setDragState(null);
        setDragUI({ overColumnId: null, insertionIndex: -1 });
      },
    [
      cities,
      dragState,
      dragUI.insertionIndex,
      dragUI.overColumnId,
      tripId,
      persistImmediately,
      isPlanMode,
      isPrepare,
      submitPlanning,
      isPlanningBlocked,
      replaceSavedCities,
      openRemovalPreview,
      onItineraryEntriesRemoved,
      removalRejection,
      clearSaveError
    ]
  );

  const editAttraction = useCallback(
    (task: Attraction, change: CardEdit, description: string) => {
      if (readOnly || workspace?.isWriting()) return false;
      if (
        correction?.attractionId === task.id &&
        (change.type === correction.field || change.type === "note")
      ) {
        // An explicit note append can replace a rejected time correction.
        clearSaveError();
      }
      return submitPlanning({
        subjectIds: [task.id],
        subjectName: task.name,
        description,
        changes: [change],
        onCommitted: () => {
          const partial = cardFieldsFor(change);
          replaceSavedCities(
            savedCitiesRef.current.map((city) => ({
              ...city,
              columns: city.columns.map((column) => ({
                ...column,
                tasks: column.tasks.map((item) =>
                  item.id === task.id ? { ...item, ...partial } : item
                )
              }))
            }))
          );
          if (change.type === "working-hours" || change.type === "visit-time") {
            return onAttractionTimeSaved?.(task.id);
          }
        }
      });
    },
    [
      readOnly,
      workspace,
      submitPlanning,
      correction,
      clearSaveError,
      replaceSavedCities,
      onAttractionTimeSaved
    ]
  );

  const updateAttractionNote = useEventCallback(
    (task: Attraction, note: string) =>
      editAttraction(
        task,
        { type: "note", attractionId: task.id, note: note || null },
        `Trip note: ${note || "(empty)"}`
      )
  );

  const toggleMustVisit = useEventCallback((task: Attraction) =>
    editAttraction(
      task,
      { type: "must-visit", attractionId: task.id, mustVisit: !task.mustVisit },
      starActionLabel(task.mustVisit)
    )
  );

  const editAttractionTime = useEventCallback(
    (task: Attraction, change: AttractionTimeEdit): boolean => {
      if (change.field === "working-hours") {
        const { workingHours } = change;
        return editAttraction(
          task,
          { type: change.field, attractionId: task.id, workingHours },
          `Working hours: ${formatWeeklyHours(workingHours) || "(empty)"}`
        );
      }
      const { visitDuration } = change;
      return editAttraction(
        task,
        { type: change.field, attractionId: task.id, visitDuration },
        `Visit duration: ${formatVisitDuration(visitDuration) || "(empty)"}`
      );
    }
  );

  const toggleAttractionPermanentlyClosed = useCallback(
    (attractionId: number, isClosed: boolean) => {
      if (!isPrepare) return;
      void setAttractionPermanentlyClosed(attractionId, isClosed)
        .then(() => {
          workspace?.invalidateReads();
          pendingBoardMovesRef.current = [
            ...pendingBoardMovesRef.current.filter((id) => id !== attractionId),
            attractionId
          ];
          setCities((prev) =>
            setPermanentClosureInCities(
              prev,
              attractionId,
              isClosed ? new Date().toISOString() : undefined,
              visitHistory?.get(attractionId)
            )
          );
        })
        .catch((error) =>
          console.error(
            "Failed to save attraction closure status",
            attractionId,
            error
          )
        );
    },
    [isPrepare, visitHistory, workspace]
  );

  // Generic update by attraction id (hidden internal id).
  const updateAttractionById = useCallback(
    (attractionId: number, partial: Partial<Attraction>) => {
      if (readOnly) return;
      setCities((prev) =>
        prev.map((city) => ({
          ...city,
          columns: city.columns.map((col) => ({
            ...col,
            tasks: col.tasks.map((t) =>
              t.id === attractionId ? { ...t, ...partial } : t
            )
          }))
        }))
      );
    },
    [readOnly]
  );

  // Upsert a batch of attractions into a column by id, avoiding duplicates.
  const upsertAttractions = useCallback(
    (columnId: string, newAttractions: Attraction[]) => {
      if (readOnly) return;
      setCities((prev) =>
        prev.map((city) => ({
          ...city,
          columns: city.columns.map((col) => {
            if (col.id !== columnId) return col;
            const existingMap = new Map(
              col.tasks.map((t) => [t.id, t] as const)
            );
            for (const incoming of newAttractions) {
              if (existingMap.has(incoming.id)) {
                existingMap.set(incoming.id, {
                  ...existingMap.get(incoming.id)!,
                  ...incoming
                });
              } else {
                existingMap.set(incoming.id, incoming);
              }
            }
            return { ...col, tasks: Array.from(existingMap.values()) };
          })
        }))
      );
    },
    [readOnly]
  );

  // Sync internal state when initialCities prop changes
  useEffect(() => {
    if (isPlanningBlocked()) return;
    // Always sync to prop, even when it's an empty array initially
    const next = initialCities ?? [];
    setCities(next);
    savedCitiesRef.current = next;
    prepareOrderRef.current = next.map(destinationKey);
    setDragState(null);
    setDragUI({ overColumnId: null, insertionIndex: -1 });
  }, [initialCities, isPlanningBlocked]);

  useEffect(() => {
    if (previousModeRef.current !== "prepare" && isPrepare) {
      savedCitiesRef.current = cities;
      prepareOrderRef.current = cities.map(destinationKey);
      pendingBoardMovesRef.current = [];
      removedPlacementsRef.current.clear();
      preparedRemovalsRef.current.clear();
    }
    previousModeRef.current = boardMode;
  }, [boardMode, cities, isPrepare]);

  // Sync saved IDs when prop changes (e.g. after DB load)
  useEffect(() => {
    if (initialSavedAttractionIds) {
      for (const id of initialSavedAttractionIds) {
        savedAttractionIdsRef.current.add(id);
      }
      setCommitVersion((v) => v + 1);
    }
  }, [initialSavedAttractionIds]);

  const prepareChanges = isPrepare
    ? buildPrepareChanges(
        savedCitiesRef.current,
        cities,
        savedAttractionIdsRef.current,
        pendingBoardMovesRef.current
      )
    : [];
  const pendingCommitCount = new Set(
    prepareChanges.map((change) => change.attractionId)
  ).size;
  const commitPreparedChanges = useCallback((): Promise<boolean> => {
    if (activePrepareSave.current) return activePrepareSave.current;
    if (isPlanningBlocked() || removalPreview) return Promise.resolve(false);
    if (pendingCommitCount === 0) return Promise.resolve(true);
    const precedingRemovals: BoardRemovalChange[] = [];
    const changes = buildPrepareChanges(
      savedCitiesRef.current,
      cities,
      savedAttractionIdsRef.current,
      pendingBoardMovesRef.current
    )
      .map((change) => {
        const staged = preparedRemovalsRef.current.get(change.attractionId);
        if (change.type === "remove" && staged?.type === "remove")
          return staged;
        if (
          change.type === "move" &&
          change.targetGroup === "EXCLUDED" &&
          staged?.type === "move"
        ) {
          return { ...change, itineraryRemoval: staged.itineraryRemoval };
        }
        return change;
      })
      .map((change) => {
        if (!isBoardRemoval(change) || !change.itineraryRemoval) return change;
        const itineraryRemoval = precedingRemovals.reduce<
          ItineraryRemoval | undefined
        >(
          (pending, earlier) =>
            remainingItineraryRemoval(change.attractionId, pending, earlier),
          change.itineraryRemoval
        );
        const adjusted = { ...change, itineraryRemoval };
        if (itineraryRemoval) precedingRemovals.push(adjusted);
        return adjusted;
      });
    if (
      removalRejection &&
      changes.some(
        (change) =>
          change.attractionId === removalRejection.attractionId &&
          isBoardRemoval(change)
      )
    ) {
      reviewRejectedRemoval();
      return Promise.resolve(false);
    }
    // An attachment may succeed before its placement, including a lost reply.
    pendingBoardMovesRef.current = Array.from(
      new Set([
        ...pendingBoardMovesRef.current,
        ...changes
          .filter((change) => change.type === "attach")
          .map((change) => change.attractionId)
      ])
    );
    let committedCount = 0;
    let removedItineraryEntries = false;
    const savedIds = new Set<number>();
    const save = savePlanning({
      subjectIds: Array.from(
        new Set(changes.map((change) => change.attractionId))
      ),
      subjectName: "prepared attractions",
      description: "Save prepared attractions",
      changes,
      allowRetryAfterRejection: true,
      onCommitted: () => {
        const change = changes[committedCount];
        if (isBoardRemoval(change) && change.itineraryRemoval) {
          removedItineraryEntries = true;
          for (const [id, staged] of preparedRemovalsRef.current) {
            const itineraryRemoval = remainingItineraryRemoval(
              id,
              staged.itineraryRemoval,
              change
            );
            if (itineraryRemoval !== staged.itineraryRemoval) {
              preparedRemovalsRef.current.set(id, {
                ...staged,
                itineraryRemoval
              });
            }
          }
        }
        if (
          preparedRemovalsRef.current.get(change.attractionId)?.type ===
          change.type
        ) {
          preparedRemovalsRef.current.delete(change.attractionId);
        }
        savedCitiesRef.current = applyPrepareChanges(
          savedCitiesRef.current,
          cities,
          savedAttractionIdsRef.current,
          [change]
        );
        savedAttractionIdsRef.current = new Set(
          indexBoard(savedCitiesRef.current).keys()
        );
        committedCount++;
        savedIds.add(change.attractionId);
        if (committedCount === changes.length) {
          savedCitiesRef.current = cities;
          prepareOrderRef.current = cities.map(destinationKey);
          pendingBoardMovesRef.current = [];
        }
        for (const id of removedPlacementsRef.current.keys()) {
          if (!savedAttractionIdsRef.current.has(id)) {
            removedPlacementsRef.current.delete(id);
          }
        }
      }
    }).finally(() => {
      if (removedItineraryEntries) onItineraryEntriesRemoved?.();
      if (savedIds.size > 0) setSaveNotice({ count: savedIds.size });
      setCommitVersion((version) => version + 1);
      activePrepareSave.current = null;
    });
    activePrepareSave.current = save;
    return save;
  }, [
    cities,
    pendingCommitCount,
    isPlanningBlocked,
    savePlanning,
    removalPreview,
    removalRejection,
    reviewRejectedRemoval,
    onItineraryEntriesRemoved
  ]);

  const addPreparedAttractions = useCallback(
    (incomingCities: TouristDestination[]): void => {
      if (!isPrepare || isPlanningBlocked()) {
        throw new Error(
          "Resolve the pending planning change before adding attractions in Prepare."
        );
      }
      const ids = new Set(indexBoard(cities).keys());
      const addedIds: number[] = [];
      const next = cities.map((city) => ({
        ...city,
        columns: city.columns.map((column) => ({
          ...column,
          tasks: [...column.tasks]
        }))
      }));
      for (const incomingCity of incomingCities) {
        for (const incomingColumn of incomingCity.columns) {
          for (const incomingTask of incomingColumn.tasks) {
            if (ids.has(incomingTask.id)) continue;
            const removed = removedPlacementsRef.current.get(incomingTask.id);
            const sourceCity = removed?.city ?? incomingCity;
            const sourceColumn = removed?.column ?? incomingColumn;
            const task = removed
              ? {
                  ...incomingTask,
                  mustVisit: removed.task.mustVisit,
                  note: removed.task.note,
                  workingHours: removed.task.workingHours,
                  visitDuration: removed.task.visitDuration
                }
              : incomingTask;
            const key = destinationKey(sourceCity);
            let city = next.find((item) => destinationKey(item) === key);
            if (!city) {
              city = {
                ...sourceCity,
                columns: sourceCity.columns.map((column) => ({
                  ...column,
                  tasks: []
                }))
              };
              if (!prepareOrderRef.current.includes(key)) {
                prepareOrderRef.current.push(key);
              }
              const rank = prepareOrderRef.current.indexOf(key);
              const index = next.findIndex(
                (item) =>
                  prepareOrderRef.current.indexOf(destinationKey(item)) > rank
              );
              next.splice(index < 0 ? next.length : index, 0, city);
            }
            const column = city.columns.find(
              (item) => item.title === sourceColumn.title
            );
            if (!column) {
              throw new Error(
                "The attraction's board column could not be found."
              );
            }
            const index = removed
              ? restorationIndex(
                  removed,
                  column.tasks,
                  removedPlacementsRef.current
                )
              : column.tasks.length;
            column.tasks.splice(index, 0, task);
            preparedRemovalsRef.current.delete(task.id);
            ids.add(task.id);
            addedIds.push(task.id);
          }
        }
      }
      setCities(next);
      if (addedIds.length === 0) return;
      const added = new Set(addedIds);
      if (
        removalRejection?.type === "remove" &&
        added.has(removalRejection.attractionId)
      )
        clearSaveError();
      resetFilters();
      setCollapsedByCity((previous) => {
        const expanded = { ...previous };
        for (const city of next) {
          if (
            city.columns.some((column) =>
              column.tasks.some((task) => added.has(task.id))
            )
          ) {
            expanded[destinationKey(city)] = false;
          }
        }
        return expanded;
      });
      setHighlightedAttractionIds(added);
    },
    [
      cities,
      isPrepare,
      isPlanningBlocked,
      resetFilters,
      removalRejection,
      clearSaveError
    ]
  );

  useEffect(() => {
    if (highlightedAttractionIds.size === 0) return;
    boardElementRef.current
      ?.querySelector<HTMLElement>('[data-just-added="true"]')
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
    const timer = window.setTimeout(
      () => setHighlightedAttractionIds(new Set()),
      2500
    );
    return () => window.clearTimeout(timer);
  }, [highlightedAttractionIds]);

  const discardPreparedChanges = useCallback((): void => {
    if (planning.feedback?.state === "saving" || planning.feedback?.unconfirmed)
      return;
    if (!isPrepare) {
      clearSaveError();
      return;
    }
    setCities(
      savedCitiesRef.current
        .map((city) => ({
          ...city,
          columns: city.columns.map((column) => ({
            ...column,
            tasks: column.tasks.filter((task) =>
              savedAttractionIdsRef.current.has(task.id)
            )
          }))
        }))
        .filter((city) =>
          city.columns.some((column) => column.tasks.length > 0)
        )
    );
    pendingBoardMovesRef.current = [];
    removedPlacementsRef.current.clear();
    preparedRemovalsRef.current.clear();
    prepareOrderRef.current = savedCitiesRef.current.map(destinationKey);
    setSaveNotice(undefined);
    clearSaveError();
  }, [
    clearSaveError,
    isPrepare,
    planning.feedback?.state,
    planning.feedback?.unconfirmed
  ]);

  const failedChange = planning.feedback?.failedChange;
  const inspectBoardRemoval =
    isBoardRemoval(failedChange) && !!failedChange.itineraryRemoval;
  const inspectSavedPlanning = useCallback(async (): Promise<void> => {
    if (tripId === undefined || inspecting.current) return;
    inspecting.current = true;
    setRefreshingBoard(false);
    setInspectionOpen(true);
    setInspectionLoading(true);
    setInspectionError(undefined);
    setInspectedCities(undefined);
    const request = startRead();
    try {
      const [saved] = await Promise.all([
        fetchTripBoard(tripId, request.signal),
        inspectBoardRemoval ? onReloadSavedPlanning?.() : undefined
      ]);
      if (request.isCurrent())
        setInspectedCities(mapSavedTripAttractionsToBoard(saved));
    } catch (error) {
      if (!request.isCurrent()) return;
      setInspectionError(
        error instanceof Error
          ? error.message
          : "Saved planning couldn't be loaded. Your draft is still here."
      );
    } finally {
      inspecting.current = false;
      setInspectionLoading(false);
    }
  }, [startRead, tripId, inspectBoardRemoval, onReloadSavedPlanning]);

  const acceptInspectedPlanning = (keepDraft: boolean): void => {
    if (!inspectedCities) return;
    const previouslySaved = savedAttractionIdsRef.current;
    savedCitiesRef.current = inspectedCities;
    savedAttractionIdsRef.current = new Set(
      inspectedCities.flatMap((city) =>
        city.columns.flatMap((column) => column.tasks.map((task) => task.id))
      )
    );
    for (const id of previouslySaved) {
      if (!savedAttractionIdsRef.current.has(id)) {
        removedPlacementsRef.current.delete(id);
        preparedRemovalsRef.current.delete(id);
      }
    }
    if (!keepDraft) {
      setCities(inspectedCities);
      pendingBoardMovesRef.current = [];
      removedPlacementsRef.current.clear();
      preparedRemovalsRef.current.clear();
      prepareOrderRef.current = inspectedCities.map(destinationKey);
    } else {
      const relevantCities = new Set(
        [...inspectedCities, ...cities].map(destinationKey)
      );
      prepareOrderRef.current = prepareOrderRef.current.filter((key) =>
        relevantCities.has(key)
      );
    }
    setCommitVersion((version) => version + 1);
    clearSaveError();
    setRefreshStatus(undefined);
    setInspectionOpen(false);
  };

  useImperativeHandle(
    ref,
    () => ({
      addAttractions: addPreparedAttractions,
      save: commitPreparedChanges,
      discard: discardPreparedChanges,
      inspect: inspectSavedPlanning,
      refresh: refreshBoard,
      reorderWithinColumn: async (attractionId, anchorId, side) => {
        const saved = savedCitiesRef.current;
        const placements = indexBoard(saved);
        const source = placements.get(attractionId);
        const anchor = placements.get(anchorId);
        if (
          !source ||
          !anchor ||
          !sameColumn(source, anchor) ||
          isPlanningBlocked()
        )
          return false;
        const others = source.column.tasks.filter(
          ({ id }) => id !== attractionId
        );
        const slot = others.indexOf(anchor.task) + (side === "after" ? 1 : 0);
        if (
          attractionId === anchorId ||
          source.column.tasks.indexOf(source.task) === slot
        )
          return true;
        const change: MoveChange = {
          type: "move",
          attractionId,
          targetGroup: COLUMN_TO_GROUP[source.column.title],
          previousAttractionId: others[slot - 1]?.id ?? null,
          nextAttractionId: others[slot]?.id ?? null
        };
        return savePlanning({
          subjectIds: [attractionId],
          subjectName: source.task.name,
          description: `Reorder in ${source.column.title}`,
          changes: [change],
          onCommitted: () =>
            replaceSavedCities(
              applyPrepareChanges(saved, saved, savedAttractionIdsRef.current, [
                change
              ])
            )
        });
      },
      reflectSavedVisitDuration: (attractionId, duration) => {
        const apply = (current: TouristDestination[]): TouristDestination[] =>
          current.map((city) => ({
            ...city,
            columns: city.columns.map((column) => ({
              ...column,
              tasks: column.tasks.map((task) =>
                task.id === attractionId
                  ? { ...task, visitDuration: duration ?? undefined }
                  : task
              )
            }))
          }));
        savedCitiesRef.current = apply(savedCitiesRef.current);
        setCities(apply);
      }
    }),
    [
      addPreparedAttractions,
      commitPreparedChanges,
      discardPreparedChanges,
      inspectSavedPlanning,
      refreshBoard,
      isPlanningBlocked,
      savePlanning,
      replaceSavedCities
    ]
  );

  useLayoutEffect(() => {
    onPrepareDraftChange?.({
      count: pendingCommitCount,
      saving: isPrepare && planning.feedback?.state === "saving",
      savedCount: savedPrepareCount,
      unconfirmed:
        isPrepare &&
        planning.feedback?.state === "error" &&
        planning.feedback.unconfirmed,
      error:
        isPrepare && planning.feedback?.state === "error"
          ? planning.feedback.message
          : undefined
    });
  }, [
    onPrepareDraftChange,
    isPrepare,
    pendingCommitCount,
    planning.feedback?.message,
    planning.feedback?.unconfirmed,
    planning.feedback?.state,
    savedPrepareCount
  ]);

  useEffect(() => {
    if (!saveNotice) return;
    const timer = window.setTimeout(() => setSaveNotice(undefined), 6000);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  const toggleCityCollapse = useCallback((key: string) => {
    setCollapsedByCity((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const removeAttractions = (
    changes: RemoveChange[],
    subjectName: string,
    description: string
  ): void => {
    if (!canManageAttractions || isPlanningBlocked()) return;
    const attractionIds = changes.map((change) => change.attractionId);
    if (persistImmediately) {
      submitPlanning({
        subjectIds: attractionIds,
        subjectName,
        description,
        changes,
        onCommitted: commitRemoval
      });
      return;
    }
    const placements = indexBoard(cities);
    for (const change of changes) {
      const id = change.attractionId;
      const placement = placements.get(id);
      if (!placement) continue;
      removedPlacementsRef.current.delete(id);
      removedPlacementsRef.current.set(id, placement);
      preparedRemovalsRef.current.set(id, change);
    }
    if (
      removalRejection?.type === "move" &&
      attractionIds.includes(removalRejection.attractionId)
    ) {
      clearSaveError();
    }
    const ids = new Set(attractionIds);
    setCities((previous) => withoutAttractions(previous, ids));
  };

  const previewAttractionRemoval = useEventCallback(
    (attractionId: number): void => {
      const task = indexBoard(cities).get(attractionId)?.task;
      if (!task || isPlanningBlocked()) return;
      openRemovalPreview({
        operation: "remove",
        name: task.name,
        attractionIds: [attractionId],
        draftOnly:
          isPrepare && !savedAttractionIdsRef.current.has(attractionId),
        apply: (selection) =>
          removeAttractions(
            [
              {
                type: "remove",
                attractionId,
                itineraryRemoval: itineraryRemovalFor(selection)
              }
            ],
            task.name,
            `Remove ${task.name} from trip`
          )
      });
    }
  );

  const previewCityRemoval = (
    city: TouristDestination,
    label: string
  ): void => {
    if (isPlanningBlocked()) return;
    const ids = city.columns.flatMap((column) =>
      column.tasks.map(({ id }) => id)
    );
    openRemovalPreview({
      operation: "city",
      name: label,
      attractionIds: ids,
      draftOnly:
        isPrepare && ids.every((id) => !savedAttractionIdsRef.current.has(id)),
      apply: ({ attractionIds }) =>
        removeAttractions(
          attractionIds.map((attractionId) => ({
            type: "remove",
            attractionId,
            unscheduledOnly: true
          })),
          label,
          `Remove all unscheduled attractions from ${label}`
        )
    });
  };

  const starChange =
    planning.feedback?.proposal.changes[0]?.type === "must-visit";
  const savingStar = starChange && planning.feedback?.state === "saving";
  const editLock = savingStar
    ? "star-save"
    : planning.blocked
      ? "blocked"
      : undefined;
  const hasFeedbackHost = cities.some(
    (city) =>
      !collapsedByCity[destinationKey(city)] &&
      city.columns.some((column) =>
        column.tasks.some(
          (task) =>
            isShown(task) &&
            planning.feedback?.proposal.subjectIds.includes(task.id)
        )
      )
  );
  const showBadge =
    boardMode === "edit" &&
    (savingStar ||
      (planning.feedback?.state === "saved" &&
        (starChange || hasFeedbackHost)));
  const markedChange = planning.feedback ? (
    <MarkedPlanningChange
      feedback={planning.feedback}
      asBadge={showBadge}
      onReload={() =>
        void (isPrepare ? inspectSavedPlanning() : planning.reload())
      }
      onDiscard={isPrepare ? undefined : discardPreparedChanges}
      onReviewRemoval={removalRejection ? reviewRejectedRemoval : undefined}
    />
  ) : null;

  if (boardMode === "itinerary") return markedChange;

  const sections = labelDestinations(cities);
  const inspected = labelDestinations(inspectedCities ?? []);
  return (
    <div
      className={`attraction-board-wrapper${detailControls !== "hidden" ? " board-edit-plan-layout" : ""}`}
      ref={boardElementRef}
    >
      <Dialog
        open={inspectionOpen}
        onOpenChange={(_event, data) => {
          if (!data.open) setInspectionOpen(false);
        }}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Inspect saved trip</DialogTitle>
            <DialogContent>
              <Text>
                Compare the saved board with your Prepare draft before choosing
                what to keep. No save will be repeated automatically.
              </Text>
              {inspectionLoading && <Spinner label="Loading saved trip" />}
              {inspectionError && (
                <MessageBar intent="error">
                  <MessageBarBody>{inspectionError}</MessageBarBody>
                </MessageBar>
              )}
              {inspectedCities?.length === 0 && <p>The saved trip is empty.</p>}
              {inspected.map(({ destination: city, key, label, badge }) => (
                <section key={key} aria-label={label}>
                  <Text as="h3" weight="semibold">
                    {city.name}
                  </Text>
                  {badge && <DestinationBadge kind={badge} />}
                  {city.columns
                    .filter((column) => column.tasks.length > 0)
                    .map((column) => (
                      <div key={column.id}>
                        <Text weight="semibold">{column.title}</Text>
                        <ul>
                          {column.tasks.map((task) => (
                            <li key={task.id}>{task.name}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </section>
              ))}
            </DialogContent>
            <DialogActions>
              {inspectedCities && (
                <>
                  <Button
                    appearance="primary"
                    onClick={() => acceptInspectedPlanning(true)}
                  >
                    Keep draft
                  </Button>
                  <Button onClick={() => acceptInspectedPlanning(false)}>
                    Use saved trip
                  </Button>
                </>
              )}
              {inspectionError && (
                <Button onClick={() => void inspectSavedPlanning()}>
                  Load saved trip again
                </Button>
              )}
              <Button onClick={() => setInspectionOpen(false)}>Close</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      <div className="board-toolbar">
        {workspace && !reviewMode && (
          <Button
            appearance="subtle"
            size="small"
            icon={<ArrowClockwise20Regular />}
            aria-label="Refresh trip board"
            title="Refresh trip board"
            aria-busy={refreshingBoard}
            disabledFocusable={
              planning.feedback?.state === "saving" ||
              !!planning.feedback?.refreshing
            }
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void refreshBoard()}
          />
        )}
        {editLock === "blocked" && (
          <Text size={200}>
            {planning.feedback?.state === "saving"
              ? "Saving a planning change. Further edits wait."
              : "Resolve the marked change before making another edit."}
          </Text>
        )}
        <Button
          appearance="subtle"
          size="small"
          className="board-filters-toggle"
          icon={<Filter20Regular />}
          aria-label="Filters on demand"
          title="Filters on demand"
          aria-expanded={filtersOpen}
          aria-controls={filtersOpen ? filtersId : undefined}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <span className="board-filters-label">Filters on demand</span>
        </Button>
        {!hasFeedbackHost && showBadge && markedChange}
        {isPlanMode && plan && (
          <Caption1 role="status" className="board-plan-summary">
            <Caption1Strong className="board-plan-summary-scheduled">
              {plan.scheduledCount} in itinerary
            </Caption1Strong>
            {" \u00b7 "}
            {plan.unscheduledCount} not in itinerary
          </Caption1>
        )}
        {refreshStatus && (
          <MessageBar intent={refreshStatus === "stale" ? "warning" : "info"}>
            <MessageBarBody>
              {refreshStatus === "stale"
                ? "The trip board couldn't be refreshed. Shown attractions may be out of date."
                : "Newer board data is available. Finish or cancel your change, then refresh to see it."}
            </MessageBarBody>
          </MessageBar>
        )}
        {filtersOpen && (
          <div className="filters-row" id={filtersId}>
            <Field label="Countrywide" size="small">
              <Select
                size="small"
                value={filters.isCountrywide}
                onChange={updateFilter("isCountrywide")}
              >
                <option value="any">Any</option>
                <option value="true">Countrywide</option>
                <option value="false">Local</option>
              </Select>
            </Field>
            <Field label="Star status" size="small">
              <Select
                size="small"
                value={filters.mustVisit}
                onChange={updateFilter("mustVisit")}
              >
                <option value="any">Any</option>
                <option value="true">Starred</option>
                <option value="false">Not starred</option>
              </Select>
            </Field>
            <Field label="Traditional" size="small">
              <Select
                size="small"
                value={filters.isTraditional}
                onChange={updateFilter("isTraditional")}
              >
                <option value="any">Any</option>
                <option value="true">Traditional</option>
                <option value="false">Modern</option>
              </Select>
            </Field>
            <Field label="Stability" size="small">
              <Select
                size="small"
                value={filters.stable}
                onChange={updateFilter("stable")}
              >
                <option value="any">Any</option>
                <option value="true">Stable</option>
                <option value="false">Potential Change</option>
              </Select>
            </Field>
            <Field label="Category" size="small">
              <Select
                size="small"
                value={filters.category}
                onChange={updateFilter("category")}
              >
                <option value="any">Any</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </Field>
            <Button size="small" onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        )}
      </div>
      {!hasFeedbackHost && !showBadge && markedChange}
      {sections.map(({ destination: city, key, label, badge }) => {
        // Check if all attractions are in the excluded column (last column)
        const excludedColumn = city.columns.find(
          (col) => col.title === "Excluded Attractions"
        );
        const nonExcludedColumns = city.columns.filter(
          (col) => col.title !== "Excluded Attractions"
        );
        const allInExcluded =
          nonExcludedColumns.every((col) => col.tasks.length === 0) &&
          excludedColumn &&
          excludedColumn.tasks.length > 0;
        const isCollapsed = collapsedByCity[key];
        const showGray = isCollapsed && allInExcluded;

        return (
          <div
            key={key}
            role="group"
            aria-label={label}
            className={`city-group${showGray ? " all-excluded" : ""}`}
          >
            <div className="city-header">
              <button
                type="button"
                className="city-collapse-btn"
                onClick={() => toggleCityCollapse(key)}
                aria-expanded={!isCollapsed}
                aria-label={
                  isCollapsed ? `Expand ${label}` : `Collapse ${label}`
                }
                title={isCollapsed ? "Expand" : "Collapse"}
              >
                {isCollapsed ? "▶" : "▼"}
              </button>
              <h1 className="city-title">{city.name}</h1>
              {badge && <DestinationBadge kind={badge} />}
              <BoardEditButton
                className="city-remove-all-btn"
                mode={removeControls}
                disabled={planning.blocked}
                onClick={() => previewCityRemoval(city, label)}
                title="Remove all unscheduled attractions from this location"
                aria-label={`Remove all attractions from ${label}`}
              >
                🗑 Remove all
              </BoardEditButton>
            </div>
            {!isCollapsed && (
              <div className="attraction-board">
                {city.columns.map((col) => {
                  const showPlaceholder =
                    dragState && dragUI.overColumnId === col.id;
                  const filteredTasks = col.tasks.filter(isShown);
                  return (
                    <div
                      key={col.id}
                      className="attraction-board-column"
                      role="region"
                      aria-label={`${col.title} in ${label}`}
                      onDragOver={onDragOverColumn(col.id)}
                      onDragLeave={onDragLeaveColumn}
                      onDrop={onDrop(
                        col.id,
                        filteredTasks.map((task) => task.id)
                      )}
                    >
                      <BoardColumnHeader title={col.title} location={label} />
                      <AttractionList
                        attractions={filteredTasks}
                        highlightedAttractionIds={highlightedAttractionIds}
                        revealedAttractionId={revealedAttractionId}
                        showPlaceholder={!!showPlaceholder}
                        insertionIndex={dragUI.insertionIndex}
                        placeholderHeight={dragState?.height}
                        onDragStart={(attractionId) =>
                          onDragStart(col.id, attractionId)
                        }
                        columnId={col.id}
                        locationHint={city.name}
                        onUpdateNote={updateAttractionNote}
                        rankedHours={rankedHours}
                        tripDates={tripDates}
                        onUpdateTime={editAttractionTime}
                        onToggleMustVisit={toggleMustVisit}
                        onTogglePermanentlyClosed={
                          isPrepare
                            ? toggleAttractionPermanentlyClosed
                            : undefined
                        }
                        onDeleteTask={previewAttractionRemoval}
                        updateById={updateAttractionById}
                        upsertAttractions={upsertAttractions}
                        detailControls={detailControls}
                        removeControls={removeControls}
                        editLock={editLock}
                        correction={correction}
                        planStatusFor={
                          isPlanMode ? plan?.forAttraction : undefined
                        }
                        renderPlanningFeedback={(attractionId) =>
                          planning.feedback?.proposal.subjectIds.includes(
                            attractionId
                          )
                            ? markedChange
                            : null
                        }
                        reviewMode={reviewMode}
                        reviewStates={reviewStates}
                        onReviewChange={reviewMode ? changeReview : undefined}
                        visitHistory={visitHistory}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {removalPreview && (
        <BoardRemovalDialog
          preview={removalPreview}
          prepare={isPrepare}
          onClose={closeRemovalPreview}
          onRetry={() => openRemovalPreview(removalPreview.proposal)}
        />
      )}
    </div>
  );
};

export default Board;
