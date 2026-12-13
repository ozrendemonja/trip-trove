import { useState } from "react";
import type {
  GetItineraryResponse,
  ItineraryBoundaryRemovalResponse,
  ItineraryTransferRemovalResponse,
  RemoveItineraryDayContentsRequest
} from "../../clients/manager";
import type { ItineraryTarget } from "./Itinerary";
import { saveDayContentsRemoval } from "./infra/ItinerarySchedulingApi";
import {
  itineraryZoneReviewHeader,
  PlanningSaveError,
  ZoneReviewRequired,
  type ZoneReviewAction
} from "./infra/PlanningApi";
import {
  entryPositionLabel,
  hasDayContents,
  isAttractionEntry,
  isStayEndpoint
} from "./itineraryEntries";
import type { PlanningWorkspace } from "./useTripPlanningWorkspace";

type Removal = { date: string; trigger: HTMLButtonElement };
type ZonePreview = Extract<ZoneReviewAction, { kind: "preview" }>["preview"];
type Choices = Extract<ZoneReviewAction, { kind: "choice" }>["choices"];
export type DayContentsRemovalPreview = {
  approval: RemoveItineraryDayContentsRequest;
  unscheduledAttractions: string[];
  deletedItems: string[];
  transfers: ItineraryTransferRemovalResponse[];
  boundaryTransfers: ItineraryBoundaryRemovalResponse["transfers"];
  keptStayEndpoints: string[];
};
type Review = {
  removal: Removal;
  offsets: Map<number, string>;
  preview?: DayContentsRemovalPreview;
  choices?: Choices;
  zone?: ZonePreview;
  error?: string;
};
type Recovery = {
  removal: Removal;
  committed: boolean;
  saved?: GetItineraryResponse;
  reloadFailed?: boolean;
};

interface ItineraryDayContentsRemovalEditing {
  review?: Review;
  recovery?: Recovery;
  activity: boolean;
  status: string;
  open: (removal: Removal) => void;
  cancel: () => void;
  reload: () => Promise<void>;
  chooseOffset: (offset: string) => void;
  confirm: () => Promise<void>;
  inspect: () => Promise<void>;
  finishInspection: () => void;
}

function previewDayContentsRemoval(
  itinerary: GetItineraryResponse | undefined,
  date: string
): { preview: DayContentsRemovalPreview } | { error: string } {
  const day = itinerary?.days.find((day) => day.date === date);
  if (!itinerary || !day) return { error: "The saved day couldn't be found." };
  const removed = day.entries.filter((entry) => !isStayEndpoint(entry));
  if (!removed.length && !day.note) {
    return { error: "There are no plans to remove from this day." };
  }
  const removedIds = new Set(removed.map(({ entryId }) => entryId));
  const keptStays = day.entries.filter(isStayEndpoint);
  const route = itinerary.days.flatMap(({ entries }) => entries);
  const entriesById = new Map(route.map((entry) => [entry.entryId, entry]));
  const keptAlternatives = new Set(
    route
      .filter(({ entryId }) => !removedIds.has(entryId))
      .map(({ alternativeId }) => alternativeId)
  );
  const endingIds = new Set(
    removed.flatMap(({ alternativeId }) =>
      alternativeId !== undefined && !keptAlternatives.has(alternativeId)
        ? [alternativeId]
        : []
    )
  );
  const endingPaths = (itinerary.alternatives ?? []).filter(
    ({ alternativeId }) => endingIds.has(alternativeId)
  );
  if (endingPaths.length !== endingIds.size) {
    return { error: "The saved alternatives couldn't be reviewed." };
  }
  const transfers: ItineraryTransferRemovalResponse[] = [];
  for (const from of route) {
    const transfer = from.outgoingTransfer;
    if (
      !transfer ||
      (!removedIds.has(from.entryId) && !removedIds.has(transfer.toEntryId))
    )
      continue;
    const to = entriesById.get(transfer.toEntryId);
    if (!to) return { error: "A transfer destination couldn't be found." };
    transfers.push({
      transfer,
      fromName: entryPositionLabel(from),
      toName: entryPositionLabel(to)
    });
  }
  const boundaryTransfers: ItineraryBoundaryRemovalResponse["transfers"] = [];
  for (const {
    alternativeId,
    incomingTransfer,
    outgoingTransfer
  } of endingPaths) {
    if (incomingTransfer) {
      boundaryTransfers.push({
        alternativeId,
        direction: "INCOMING",
        transfer: incomingTransfer
      });
    }
    if (outgoingTransfer) {
      boundaryTransfers.push({
        alternativeId,
        direction: "OUTGOING",
        transfer: outgoingTransfer
      });
    }
  }
  const preview: DayContentsRemovalPreview = {
    approval: {
      dayNote: day.note,
      entriesToRemove: removed.map((entry) => ({
        entryId: entry.entryId,
        name: entry.name,
        note: isAttractionEntry(entry) ? undefined : entry.note,
        groupedAttractionIds: isAttractionEntry(entry)
          ? (entry.groupedAttractions ?? []).map(
              ({ attractionId }) => attractionId
            )
          : []
      })),
      keptStayEndpointIds: keptStays.map(({ entryId }) => entryId),
      transfersToRemove: transfers.map(({ transfer }) => transfer),
      endingAlternatives: endingPaths.map(
        ({ alternativeId, boundaryRemovalApproval }) => ({
          alternativeId,
          boundaryRemovalApproval
        })
      )
    },
    unscheduledAttractions: removed
      .filter(isAttractionEntry)
      .flatMap(({ name, groupedAttractions }) => [
        name,
        ...(groupedAttractions ?? []).map(({ name }) => name)
      ]),
    deletedItems: removed
      .filter((entry) => !isAttractionEntry(entry))
      .map(({ name }) => name),
    transfers,
    boundaryTransfers,
    keptStayEndpoints: keptStays.map(entryPositionLabel)
  };
  return { preview };
}

export function useItineraryDayContentsRemoval(
  tripId: number | undefined,
  itinerary: GetItineraryResponse | undefined,
  refresh: () => Promise<GetItineraryResponse | undefined>,
  focus: (target: ItineraryTarget) => void,
  workspace: PlanningWorkspace
): ItineraryDayContentsRemovalEditing {
  const [review, setReview] = useState<Review>();
  const [recovery, setRecovery] = useState<Recovery>();
  const [activity, setActivity] = useState(false);
  const [status, setStatus] = useState("");

  const restoreFocus = ({ date, trigger }: Removal): void => {
    requestAnimationFrame(() => {
      if (trigger.isConnected) trigger.focus();
      else focus({ date });
    });
  };

  const showReview = (
    saved: GetItineraryResponse | undefined,
    removal: Removal
  ): void => {
    setStatus("");
    setReview({
      removal,
      offsets: new Map(),
      ...previewDayContentsRemoval(saved, removal.date)
    });
  };

  const focusSavedDay = (
    removal: Removal,
    saved: GetItineraryResponse
  ): void => {
    const day = saved.days.find(({ date }) => date === removal.date);
    if (day && hasDayContents(day)) restoreFocus(removal);
    else focus({ date: removal.date });
  };

  const complete = (removal: Removal, saved: GetItineraryResponse): void => {
    setRecovery(undefined);
    setStatus("Day plans removed.");
    focusSavedDay(removal, saved);
  };

  const submit = async (offsetChoice?: string): Promise<void> => {
    if (tripId === undefined || !review?.preview || review.error || activity)
      return;
    if (!!review.choices !== (offsetChoice !== undefined)) return;
    const finish = workspace.beginWrite();
    if (!finish) return;
    const { removal, preview, choices, zone } = review;
    const offsets = new Map(review.offsets);
    if (choices && offsetChoice !== undefined) {
      offsets.set(choices.entryId ?? 0, offsetChoice);
    }
    setActivity(true);
    try {
      await saveDayContentsRemoval(
        tripId,
        removal.date,
        preview.approval,
        itineraryZoneReviewHeader(
          choices ? "" : (zone?.approval ?? ""),
          offsets
        )
      );
      setReview(undefined);
      const saved = await refresh();
      if (saved) complete(removal, saved);
      else setRecovery({ removal, committed: true });
    } catch (failure) {
      if (
        failure instanceof ZoneReviewRequired &&
        failure.action.kind === "choice"
      ) {
        setReview({
          removal,
          offsets,
          preview,
          choices: failure.action.choices
        });
      } else if (
        failure instanceof ZoneReviewRequired &&
        failure.action.kind === "preview"
      ) {
        setReview({ removal, offsets, preview, zone: failure.action.preview });
      } else if (
        !choices &&
        (!(failure instanceof PlanningSaveError) || failure.unconfirmed)
      ) {
        setReview(undefined);
        setRecovery({ removal, committed: false });
      } else {
        setReview({
          ...review,
          error:
            failure instanceof Error
              ? failure.message
              : "The day plans couldn't be reviewed."
        });
      }
    } finally {
      finish();
      setActivity(false);
    }
  };

  return {
    review,
    recovery,
    activity,
    status,
    open: (removal: Removal) => showReview(itinerary, removal),
    cancel: () => {
      if (!review || activity) return;
      setReview(undefined);
      restoreFocus(review.removal);
    },
    reload: async () => {
      if (!review || activity) return;
      setActivity(true);
      try {
        const saved = await refresh();
        if (saved) showReview(saved, review.removal);
        else
          setReview({
            ...review,
            error: "The saved itinerary couldn't be reloaded."
          });
      } finally {
        setActivity(false);
      }
    },
    chooseOffset: (offset: string) => void submit(offset),
    confirm: () => submit(),
    inspect: async () => {
      if (!recovery || activity) return;
      setActivity(true);
      try {
        const saved = await refresh();
        if (!saved) setRecovery({ ...recovery, reloadFailed: true });
        else if (recovery.committed) complete(recovery.removal, saved);
        else setRecovery({ ...recovery, saved, reloadFailed: false });
      } finally {
        setActivity(false);
      }
    },
    finishInspection: () => {
      if (!recovery?.saved) return;
      setRecovery(undefined);
      setStatus("Saved day plans inspected. No removal was repeated.");
      focusSavedDay(recovery.removal, recovery.saved);
    }
  };
}
