import type { ReactNode } from "react";
import type {
  Attraction,
  AttractionListProps,
  AttractionReviewState,
  PlanningTextField
} from "./AttractionList.types";
import type { VisitHistoryEntry } from "../../my-trip/domain/VisitHistory.types";

export interface AttractionItemProps {
  attraction: Attraction;
  scheduledStatus?: ReactNode;
  placeholderHeight?: number;
  columnId?: string; // not used directly but reserved
  index?: number; // not used directly but reserved
  locationHint?: string; // city name or region name for search
  onUpdateNote?: (newNote: string) => void;
  onUpdateWorkingHours?: (newHours: string) => void;
  onUpdateVisitTime?: (newVisit: string) => void;
  onToggleMustVisit?: () => void;
  onTogglePermanentlyClosed?: (isClosed: boolean) => void;
  onDelete?: () => void;
  readOnly?: boolean;
  planningDisabled?: boolean;
  correction?: { field: PlanningTextField; value: string };
  canManageAttractions?: boolean;
  reviewMode?: boolean;
  reviewState?: AttractionReviewState;
  onReviewChange?: AttractionListProps["onReviewChange"];
  visitHistory?: VisitHistoryEntry[];
}
