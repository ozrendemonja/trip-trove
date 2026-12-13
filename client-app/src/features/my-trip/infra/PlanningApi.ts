import { client, type ErrorResponse } from "../../../clients/manager";
import managerClient from "../../../config/ClientsApiConfig";
import {
  isBoardRemoval,
  type TripPlanningChange
} from "../domain/TripPlanning.types";

managerClient();

export const PLANNING_REQUEST_TIMEOUT_MS = 15_000;

export const isUnconfirmedSave = (response?: Response): boolean =>
  !response || response.status === 408 || response.status >= 500;

export class PlanningSaveError extends Error {
  constructor(
    message: string,
    readonly unconfirmed: boolean,
    options?: ErrorOptions
  ) {
    super(message, options);
  }
}

export class BoardRemovalReviewError extends PlanningSaveError {}

export type ZoneReviewAction =
  | { kind: "preview"; preview: NonNullable<ErrorResponse["zonePreview"]> }
  | { kind: "stay"; preview: NonNullable<ErrorResponse["stayPreview"]> }
  | {
      kind: "alternative";
      preview: NonNullable<ErrorResponse["alternativePreview"]>;
    }
  | {
      kind: "blocked";
      preview: NonNullable<ErrorResponse["zonePreview"]>;
      message: string;
    }
  | { kind: "choice"; choices: NonNullable<ErrorResponse["zoneStartChoices"]> };

export type RequestZoneReview = (
  action: ZoneReviewAction
) => Promise<string | undefined>;

export const itineraryZoneReviewHeader = (
  approval: string,
  offsets: Iterable<readonly [number, string]>
): string | undefined =>
  [approval, ...Array.from(offsets, ([id, offset]) => `${id}=${offset}`)].join(
    ";"
  ) || undefined;

export class ZoneReviewRequired extends PlanningSaveError {
  constructor(
    readonly action: ZoneReviewAction,
    message: string
  ) {
    super(message, false);
  }
}

export function requireZoneReview(
  response: Response | undefined,
  error: ErrorResponse | undefined
): void {
  if (!error) return;
  if (
    response?.status === 400 &&
    error.zonePreview?.entries &&
    error.errorMessage
  ) {
    throw new ZoneReviewRequired(
      {
        kind: "blocked",
        preview: error.zonePreview,
        message: error.errorMessage
      },
      error.errorMessage
    );
  }
  if (response?.status !== 409) return;
  if (error.alternativePreview) {
    const preview = error.alternativePreview;
    if (!preview.timing?.start || !preview.timing.end) {
      throw new PlanningSaveError(
        "The alternative preview is incomplete. Try again.",
        false
      );
    }
    throw new ZoneReviewRequired(
      { kind: "alternative", preview },
      error.errorMessage ?? "Review the proposed alternative path."
    );
  }
  if (error.stayPreview) {
    throw new ZoneReviewRequired(
      { kind: "stay", preview: error.stayPreview },
      error.errorMessage ?? "Review the proposed stay changes."
    );
  }
  if (error.zonePreview) {
    if (!error.zonePreview.approval || !error.zonePreview.entries) {
      throw new PlanningSaveError(
        "The zone preview is incomplete. Try again.",
        false
      );
    }
    throw new ZoneReviewRequired(
      { kind: "preview", preview: error.zonePreview },
      error.errorMessage ?? "Review the proposed itinerary zones and clocks."
    );
  }
  if (error.zoneStartChoices) {
    if (
      !error.zoneStartChoices.options?.length ||
      error.zoneStartChoices.options.some(
        ({ offset, zone }) => !offset || !zone
      )
    ) {
      throw new PlanningSaveError(
        "The start choices are incomplete. Try again.",
        false
      );
    }
    throw new ZoneReviewRequired(
      { kind: "choice", choices: error.zoneStartChoices },
      error.errorMessage ?? "Choose which start to use."
    );
  }
}

export async function saveWithZoneReview(
  submit: (review?: string) => Promise<void>,
  requestReview?: RequestZoneReview
): Promise<boolean> {
  let approval = "";
  const offsets = new Map<number, string>();
  while (true) {
    try {
      await submit(itineraryZoneReviewHeader(approval, offsets));
      return true;
    } catch (error) {
      if (!(error instanceof ZoneReviewRequired) || !requestReview) throw error;
      const decision = await requestReview(error.action);
      if (decision === undefined) return false;
      if (
        error.action.kind === "preview" ||
        error.action.kind === "stay" ||
        error.action.kind === "alternative"
      ) {
        approval = decision;
      } else if (error.action.kind === "choice") {
        offsets.set(error.action.choices.entryId ?? 0, decision);
        approval = "";
      } else {
        return false;
      }
    }
  }
}

const requestFor = (
  tripId: number,
  change: TripPlanningChange
): { method: "POST" | "PUT" | "DELETE"; url: string; body?: unknown } => {
  const trip = `/trips/${tripId}`;
  switch (change.type) {
    case "dates":
      return {
        method: "PUT",
        url: `${trip}/range`,
        body: change.range
      };
    case "attach":
      return {
        method: "POST",
        url: `${trip}/attractions`,
        body: {
          attractionId: change.attractionId,
          attractionGroup: change.attractionGroup
        }
      };
    case "remove":
      return {
        method: "DELETE",
        url: `${trip}/attractions/${change.attractionId}`,
        body: change.itineraryRemoval
      };
    case "arrange":
      return {
        method: "PUT",
        url: `${trip}/board`,
        body: { attractions: change.attractions }
      };
    case "move":
      return {
        method: "PUT",
        url: `${trip}/board/attractions/${change.attractionId}`,
        body: {
          targetGroup: change.targetGroup,
          previousAttractionId: change.previousAttractionId,
          nextAttractionId: change.nextAttractionId,
          itineraryRemoval: change.itineraryRemoval
        }
      };
    default: {
      const { type, attractionId, ...body } = change;
      return {
        method: "PUT",
        url: `${trip}/attractions/${attractionId}/${type}`,
        body
      };
    }
  }
};

export const savePlanningChange = async (
  tripId: number,
  change: TripPlanningChange,
  signal?: AbortSignal,
  zoneReview?: string
): Promise<void> => {
  const { response, error } = await client.request<
    unknown,
    { error: ErrorResponse }
  >({
    ...requestFor(tripId, change),
    signal,
    headers: {
      "x-api-version": "1",
      "Content-Type": "application/json",
      ...(zoneReview ? { "x-itinerary-zone-review": zoneReview } : {})
    }
  });
  if (!response || !response.ok) {
    requireZoneReview(response, error);
    if (
      response?.status === 409 &&
      error?.errorCode === "RESOURCE_HAS_DEPENDENCIES" &&
      isBoardRemoval(change)
    ) {
      if (change.type === "remove" && change.unscheduledOnly) {
        throw new PlanningSaveError(
          "An attraction is now scheduled and was not removed. Keep it in the trip or review the unscheduled attractions again.",
          false
        );
      }
      throw new BoardRemovalReviewError(
        error.errorMessage ??
          "Review the itinerary consequences before confirming the board change.",
        false
      );
    }
    const unconfirmed = isUnconfirmedSave(response);
    throw new PlanningSaveError(
      error?.errorMessage ??
        (unconfirmed
          ? "The save couldn't be confirmed. Reload saved planning before trying again."
          : "The planning change was rejected. Review it before trying again."),
      unconfirmed,
      { cause: error }
    );
  }
};
