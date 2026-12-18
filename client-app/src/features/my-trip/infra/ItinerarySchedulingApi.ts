import {
  addItineraryItem,
  addItineraryStay,
  extractGroupedAttraction,
  joinItineraryAttraction,
  moveGroupedAttraction,
  moveItineraryDay,
  moveItineraryEntry,
  removeGroupedAttraction,
  removeItineraryDayContents,
  removeItineraryEntry,
  removeItineraryTransfer,
  removeItineraryBoundaryTransfer,
  reorderGroupedAttractions,
  scheduleAttraction,
  updateGroupedAttractionContribution,
  updateItineraryDayNote,
  updateItineraryEntryEnd,
  updateItineraryEntryFixedStart,
  updateItineraryEntryPlannedLength,
  updateItineraryEntryStart,
  updateItineraryBoundaryTransfer,
  updateItineraryItem,
  updateItineraryStay,
  updateItineraryTimeZone,
  updateItineraryTransfer,
  updateItineraryTransport,
  type AddItineraryItemRequest,
  type CreateItineraryStayRequest,
  type ErrorResponse,
  type ExtractGroupedAttractionRequest,
  type ItineraryItemFields,
  type JoinItineraryAttractionRequest,
  type MoveItineraryDayRequest,
  type MoveItineraryEntryRequest,
  type RemoveItineraryDayContentsRequest,
  type RemoveItineraryEntryRequest,
  type ReorderGroupedAttractionsRequest,
  type ScheduleAttractionRequest,
  type TransportItemFields,
  type UpdateGroupedAttractionContributionRequest,
  type UpdateItineraryEntryEndRequest,
  type UpdateItineraryEntryFixedStartRequest,
  type UpdateItineraryEntryPlannedLengthRequest,
  type UpdateItineraryEntryStartRequest,
  type UpdateItineraryBoundaryTransferRequest,
  type UpdateItineraryStayRequest,
  type UpdateItineraryTransferRequest
} from "../../../clients/manager";
import { formatVisitDuration } from "../../AI-table/utils/AttractionTimes";
import type { BoundaryDirection } from "../itineraryEntries";
import {
  isUnconfirmedSave,
  PLANNING_REQUEST_TIMEOUT_MS,
  PlanningSaveError,
  requireZoneReview
} from "./PlanningApi";

const itineraryHeaders = { "x-api-version": "1" } as const;
const reviewedHeaders = (review?: string): Record<string, string> => ({
  ...itineraryHeaders,
  ...(review ? { "x-itinerary-zone-review": review } : {})
});

export async function saveDayMove(
  tripId: number,
  date: string,
  request: MoveItineraryDayRequest
): Promise<
  | { preview: NonNullable<ErrorResponse["dayMovePreview"]>; message: string }
  | undefined
> {
  const { response, error } = await moveItineraryDay({
    path: { tripId, date },
    body: request,
    headers: itineraryHeaders,
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  if (!request.reviewOnly && response?.status === 204) return;
  const message = error?.errorMessage ?? "The day move couldn't be saved.";
  if (
    error?.dayMovePreview &&
    (response?.status === 400 || response?.status === 409)
  ) {
    return { preview: error.dayMovePreview, message };
  }
  throw new PlanningSaveError(
    message,
    response?.ok === true || isUnconfirmedSave(response)
  );
}

export async function saveDayContentsRemoval(
  tripId: number,
  date: string,
  approval: RemoveItineraryDayContentsRequest,
  review?: string
): Promise<void> {
  const { response, error } = await removeItineraryDayContents({
    path: { tripId, date },
    body: approval,
    headers: reviewedHeaders(review),
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  requireZoneReview(response, error);
  if (response?.status !== 204) {
    throw new PlanningSaveError(
      error?.errorMessage ?? "The day plans couldn't be removed.",
      response?.ok === true || isUnconfirmedSave(response)
    );
  }
}

export async function saveDayNote(
  tripId: number,
  date: string,
  note: string
): Promise<void> {
  const { response, error } = await updateItineraryDayNote({
    path: { id: tripId, date },
    body: { note },
    headers: itineraryHeaders,
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  if (!response?.ok) {
    throw new PlanningSaveError(
      error?.errorMessage ?? "The day note couldn't be saved.",
      isUnconfirmedSave(response)
    );
  }
}

export class EntrySaveError extends PlanningSaveError {
  constructor(
    message: string,
    unconfirmed: boolean,
    readonly schedulingInputs: ErrorResponse["schedulingInputs"],
    readonly transfersToRemove: ErrorResponse["transfersToRemove"]
  ) {
    super(message, unconfirmed);
  }
}

export type TimingEdit =
  | UpdateItineraryEntryStartRequest
  | UpdateItineraryEntryEndRequest
  | UpdateItineraryEntryPlannedLengthRequest
  | UpdateItineraryEntryFixedStartRequest;

export type GroupMemberEdit =
  | {
      action: "edit-group-member-contribution";
      attractionId: number;
      request: UpdateGroupedAttractionContributionRequest;
    }
  | {
      action: "extract-group-member";
      attractionId: number;
      request: ExtractGroupedAttractionRequest;
    }
  | {
      action: "move-group-member";
      attractionId: number;
      destinationEntryId: number;
    }
  | { action: "remove-group-member"; attractionId: number };

export type AddItemEdit = {
  action: "add-item";
  request: AddItineraryItemRequest;
  previousEntryIds: ReadonlySet<number>;
};

export type StayEdit =
  | {
      action: "add-stay";
      request: CreateItineraryStayRequest;
      previousStayIds: ReadonlySet<number>;
    }
  | {
      action: "edit-stay";
      stayId: number;
      request: UpdateItineraryStayRequest;
    };

export type EntryEdit =
  | TimingEdit
  | GroupMemberEdit
  | { action: "join"; request: JoinItineraryAttractionRequest }
  | { action: "reorder-group"; request: ReorderGroupedAttractionsRequest }
  | { action: "move"; position: MoveItineraryEntryRequest }
  | { action: "remove"; removal?: RemoveItineraryEntryRequest }
  | { action: "edit-item"; request: ItineraryItemFields | TransportItemFields }
  | {
      action: "alternative-transfer";
      alternativeId: number;
      direction: BoundaryDirection;
      transfer?: UpdateItineraryBoundaryTransferRequest;
    }
  | {
      action: "transfer";
      toEntryId: number;
      transfer?: UpdateItineraryTransferRequest;
    };

export class EntryEditError extends PlanningSaveError {
  constructor(
    message: string,
    unconfirmed: boolean,
    readonly moveOffsets?: string[],
    readonly transfersToRemove?: ErrorResponse["transfersToRemove"],
    readonly schedulingInputs?: ErrorResponse["schedulingInputs"],
    readonly maximumPlannedMinutes?: number,
    readonly boundaryRemoval?: ErrorResponse["boundaryRemoval"]
  ) {
    super(message, unconfirmed);
  }
}

function requireEntryEditSuccess(
  response: Response | undefined,
  error: ErrorResponse | undefined
): void {
  if (!response?.ok) {
    requireZoneReview(response, error);
    const message =
      error?.errorMessage ?? "The itinerary entry change couldn't be saved.";
    throw new EntryEditError(
      error?.visitDuration
        ? `${message} Allowed: ${formatVisitDuration(error.visitDuration)}.`
        : message,
      isUnconfirmedSave(response),
      error?.moveStartChoices?.offsets,
      error?.transfersToRemove,
      error?.schedulingInputs,
      error?.maximumPlannedMinutes,
      error?.boundaryRemoval
    );
  }
}

export async function saveItemAddition(
  tripId: number,
  request: AddItineraryItemRequest,
  review?: string
): Promise<void> {
  const { response, error } = await addItineraryItem({
    path: { tripId },
    headers: reviewedHeaders(review),
    body: request,
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  requireEntryEditSuccess(response, error);
}

export async function saveStay(
  tripId: number,
  edit: StayEdit,
  review?: string
): Promise<void> {
  const options = {
    headers: reviewedHeaders(review),
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  };
  const { response, error } =
    edit.action === "add-stay"
      ? await addItineraryStay({
          ...options,
          path: { tripId },
          body: edit.request
        })
      : await updateItineraryStay({
          ...options,
          path: { tripId, stayId: edit.stayId },
          body: edit.request
        });
  requireEntryEditSuccess(response, error);
}

export async function saveEntryEdit(
  tripId: number,
  entryId: number,
  edit: EntryEdit,
  review?: string
): Promise<void> {
  const options = {
    path: { tripId, entryId },
    headers: reviewedHeaders(review),
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  };
  const result = (() => {
    if ("action" in edit) {
      switch (edit.action) {
        case "join":
          return joinItineraryAttraction({
            ...options,
            path: { tripId, hostEntryId: entryId },
            body: edit.request
          });
        case "reorder-group":
          return reorderGroupedAttractions({
            ...options,
            path: { tripId, hostEntryId: entryId },
            body: edit.request
          });
        case "edit-group-member-contribution":
        case "extract-group-member":
        case "move-group-member":
        case "remove-group-member": {
          const memberOptions = {
            ...options,
            path: {
              tripId,
              hostEntryId: entryId,
              attractionId: edit.attractionId
            }
          };
          if (edit.action === "edit-group-member-contribution")
            return updateGroupedAttractionContribution({
              ...memberOptions,
              body: edit.request
            });
          if (edit.action === "extract-group-member")
            return extractGroupedAttraction({
              ...memberOptions,
              body: edit.request
            });
          if (edit.action === "move-group-member")
            return moveGroupedAttraction({
              ...memberOptions,
              path: {
                ...memberOptions.path,
                destinationEntryId: edit.destinationEntryId
              }
            });
          return removeGroupedAttraction(memberOptions);
        }
        case "move":
          return moveItineraryEntry({ ...options, body: edit.position });
        case "remove":
          return removeItineraryEntry({ ...options, body: edit.removal });
        case "edit-item":
          return "route" in edit.request
            ? updateItineraryTransport({ ...options, body: edit.request })
            : updateItineraryItem({ ...options, body: edit.request });
        case "transfer": {
          const transferOptions = {
            ...options,
            path: {
              tripId,
              fromEntryId: entryId,
              toEntryId: edit.toEntryId
            }
          };
          return edit.transfer
            ? updateItineraryTransfer({
                ...transferOptions,
                body: edit.transfer
              })
            : removeItineraryTransfer(transferOptions);
        }
        case "alternative-transfer": {
          const boundaryOptions = {
            ...options,
            path: {
              tripId,
              alternativeId: edit.alternativeId,
              direction: edit.direction
            }
          };
          return edit.transfer
            ? updateItineraryBoundaryTransfer({
                ...boundaryOptions,
                body: edit.transfer
              })
            : removeItineraryBoundaryTransfer(boundaryOptions);
        }
      }
    }
    if ("startTime" in edit)
      return updateItineraryEntryStart({ ...options, body: edit });
    if ("endTime" in edit)
      return updateItineraryEntryEnd({ ...options, body: edit });
    if ("plannedMinutes" in edit)
      return updateItineraryEntryPlannedLength({ ...options, body: edit });
    return updateItineraryEntryFixedStart({ ...options, body: edit });
  })();
  const { response, error } = await result;
  requireEntryEditSuccess(response, error);
}

export async function saveEntry(
  tripId: number,
  intent: ScheduleAttractionRequest,
  review?: string
): Promise<void> {
  const { response, error } = await scheduleAttraction({
    path: { tripId },
    body: intent,
    headers: reviewedHeaders(review),
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  if (!response?.ok) {
    requireZoneReview(response, error);
    const inputs = error?.schedulingInputs;
    throw new EntrySaveError(
      error?.errorMessage ?? "The attraction couldn't be added.",
      isUnconfirmedSave(response),
      response?.status === 400 && Array.isArray(inputs?.requiredInputs)
        ? inputs
        : undefined,
      error?.transfersToRemove
    );
  }
}

export async function saveItineraryInitialZone(
  tripId: number,
  timeZone: string,
  review?: string
): Promise<void> {
  const { response, error } = await updateItineraryTimeZone({
    path: { tripId },
    headers: reviewedHeaders(review),
    body: { timeZone },
    signal: AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS)
  });
  requireEntryEditSuccess(response, error);
}
