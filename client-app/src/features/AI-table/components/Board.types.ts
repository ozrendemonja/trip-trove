import type { VisitDurationDto } from "../../../clients/manager";
import type {
  Attraction,
  AttractionReviewData,
  PlanAttractionStatus
} from "./AttractionList.types";
import type { VisitHistoryMap } from "../utils/Mapper";
import type { Ref } from "react";
import type { PlanningFeedback } from "../../my-trip/useTripPlanningSave";
import type { TripDates } from "../../my-trip/domain/Trip.types";

export interface Column {
  id: string;
  title: string;
  tasks: Attraction[];
}

export interface BoardPlace {
  name: string;
  kind?: "CITY" | "REGION";
}

export function destinationKey({ name, kind = "CITY" }: BoardPlace): string {
  return `${kind}:${name}`;
}

export interface TouristDestination extends BoardPlace {
  columns: Column[];
}

export type BoardMode =
  "edit" | "prepare" | "itinerary" | "readOnly" | "review";

export interface PrepareDraftState {
  count: number;
  saving: boolean;
  savedCount: number;
  error?: string;
  unconfirmed?: boolean;
}

export interface PrepareBoardHandle {
  addAttractions: (cities: TouristDestination[]) => void;
  save: () => Promise<boolean>;
  discard: () => void;
  inspect: () => Promise<void>;
  refresh: () => Promise<void>;
  reorderWithinColumn: (
    attractionId: number,
    anchorId: number,
    side: "before" | "after"
  ) => Promise<boolean>;
  reflectSavedVisitDuration: (attractionId: number, duration: VisitDurationDto | null) => void;
}

export interface BoardProps {
  ref?: Ref<PrepareBoardHandle>;
  mode: BoardMode;
  initialCities?: TouristDestination[]; // optional; defaults to empty
  tripId?: number; // needed to persist board changes and attraction reviews
  tripDates?: TripDates;
  onPlanningChange?: (feedback: PlanningFeedback | undefined) => void;
  onReloadSavedPlanning?: () => Promise<void>;
  onRefreshScheduledStatus?: () => Promise<unknown>;
  onItineraryEntriesRemoved?: () => void;
  onAttractionTimeSaved?: (attractionId: number) => Promise<void>;
  onCitiesChange?: (cities: TouristDestination[]) => void;
  onPrepareDraftChange?: (draft: PrepareDraftState) => void;
  plan?: {
    scheduledCount: number;
    unscheduledCount: number;
    forAttraction: (attractionId: number) => PlanAttractionStatus | undefined;
  };
  revealedAttractionId?: number;
  initialReviewData?: Record<number, AttractionReviewData>; // pre-populated review ratings/notes/flags from DB
  initialSavedAttractionIds?: number[]; // attraction IDs already saved in DB (skip re-saving)
  visitHistory?: VisitHistoryMap; // visit history per attraction id (other trips)
}
