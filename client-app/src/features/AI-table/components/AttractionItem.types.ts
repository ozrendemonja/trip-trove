import type {
  Attraction,
  AttractionCorrection,
  AttractionListProps,
  AttractionReviewState,
  PlanAttractionStatus
} from "./AttractionList.types";
import type { TripDates } from "../../my-trip/domain/Trip.types";
import type { VisitHistoryEntry } from "../../my-trip/domain/VisitHistory.types";
import type { BoardEditControlMode } from "./BoardEditButton";

export interface AttractionItemProps {
  attraction: Attraction;
  planStatus?: PlanAttractionStatus;
  placeholderHeight?: number;
  columnId?: string; // not used directly but reserved
  locationHint?: string; // city name or region name for search
  onUpdateNote?: AttractionListProps["onUpdateNote"];
  tripDates?: TripDates;
  onUpdateTime?: AttractionListProps["onUpdateTime"];
  onToggleMustVisit?: AttractionListProps["onToggleMustVisit"];
  onTogglePermanentlyClosed?: AttractionListProps["onTogglePermanentlyClosed"];
  onDelete?: AttractionListProps["onDeleteTask"];
  detailControls: BoardEditControlMode;
  removeControls: BoardEditControlMode;
  planningDisabled?: boolean;
  correction?: AttractionCorrection;
  reviewMode?: boolean;
  reviewState?: AttractionReviewState;
  onReviewChange?: AttractionListProps["onReviewChange"];
  visitHistory?: VisitHistoryEntry[];
}
