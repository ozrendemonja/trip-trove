import type {
  Attraction,
  AttractionListProps,
  AttractionReviewState,
  PlanAttractionStatus,
  PlanningTextField
} from "./AttractionList.types";
import type { VisitHistoryEntry } from "../../my-trip/domain/VisitHistory.types";
import type { AttractionTimeField } from "../utils/AttractionTimes";
import type { BoardEditControlMode } from "./BoardEditButton";

export interface AttractionItemProps {
  attraction: Attraction;
  planStatus?: PlanAttractionStatus;
  placeholderHeight?: number;
  columnId?: string; // not used directly but reserved
  index?: number; // not used directly but reserved
  locationHint?: string; // city name or region name for search
  onUpdateNote?: (newNote: string) => boolean;
  rankedHours: readonly string[];
  onUpdateTime?: (field: AttractionTimeField, value: string | null) => boolean;
  onToggleMustVisit?: () => void;
  onTogglePermanentlyClosed?: (isClosed: boolean) => void;
  onDelete?: () => void;
  detailControls: BoardEditControlMode;
  removeControls: BoardEditControlMode;
  planningDisabled?: boolean;
  correction?: { field: PlanningTextField; value: string };
  reviewMode?: boolean;
  reviewState?: AttractionReviewState;
  onReviewChange?: AttractionListProps["onReviewChange"];
  visitHistory?: VisitHistoryEntry[];
}
