import { Rating } from "../../my-trip/domain/Trip.types";
import type { VisitHistoryMap } from "../utils/Mapper";
import type { ReactNode } from "react";
import type { BoardEditControlMode } from "./BoardEditButton";

export type PlanningTextField = "note" | "working-hours" | "visit-time";

export interface AttractionReviewData {
  rating: Rating;
  reviewNote: string;
  wouldVisitAgain: boolean;
}

export type AttractionReviewEdit =
  | { type: "rating"; rating: Rating }
  | { type: "note"; note: string }
  | { type: "revisit"; wouldVisitAgain: boolean }
  | { type: "clear" };

export interface AttractionReviewState {
  review?: AttractionReviewData;
  error?: string;
}

export type PlanAttractionStatus =
  | {
      kind: "scheduled";
      dayNumber: number;
      description: string;
      href: string;
      onOpen: () => void;
    }
  | { kind: "unscheduled" };

export interface Attraction {
  id: number; // internal identifier, not displayed
  mustVisit: boolean;
  stable: boolean;
  isTraditional: boolean;
  isCountrywide: boolean; // new flag
  permanentlyClosedAt?: string;
  name: string;
  address: string;
  category: string;
  infoFrom: string;
  catalogueTip?: string;
  note: string;
  optimalVisitPeriod?: string;
  workingHours?: string;
  VisitTime: string;
}

export interface AttractionListProps {
  attractions: Attraction[];
  highlightedAttractionIds?: ReadonlySet<number>;
  revealedAttractionId?: number;
  showPlaceholder: boolean;
  insertionIndex: number;
  placeholderHeight?: number;
  onDragStart: (attractionId: number) => (e: React.DragEvent) => void;
  columnId: string;
  locationHint?: string; // city name or region name
  onUpdateNote: (columnId: string, index: number, newNote: string) => void;
  onUpdateWorkingHours?: (
    columnId: string,
    index: number,
    newHours: string
  ) => void;
  onUpdateVisitTime?: (
    columnId: string,
    index: number,
    newVisit: string
  ) => void;
  onToggleMustVisit?: (columnId: string, index: number) => void;
  onTogglePermanentlyClosed?: (attractionId: number, isClosed: boolean) => void;
  onDeleteTask?: (attractionId: number) => void;
  updateById?: (attractionId: number, partial: Partial<Attraction>) => void; // optional helper
  upsertAttractions?: (columnId: string, newAttractions: Attraction[]) => void; // optional batch merge
  detailControls: BoardEditControlMode;
  removeControls: BoardEditControlMode;
  planningDisabled?: boolean;
  correction?: {
    attractionId: number;
    field: PlanningTextField;
    value: string;
  };
  planStatusFor?: (attractionId: number) => PlanAttractionStatus | undefined;
  renderPlanningFeedback?: (attractionId: number) => ReactNode;
  reviewMode?: boolean;
  reviewStates?: Record<number, AttractionReviewState>;
  onReviewChange?: (attractionId: number, edit: AttractionReviewEdit) => void;
  visitHistory?: VisitHistoryMap;
}
