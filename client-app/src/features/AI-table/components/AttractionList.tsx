import React from "react";
import AttractionItem from "./AttractionItem";
import { RankedHoursContext } from "./AttractionTimeEditor";
import { StarSavePending } from "./BoardEditButton";
import "../styles/AttractionList.css";
import type { AttractionListProps } from "./AttractionList.types";

export type { Attraction } from "./AttractionList.types";

const AttractionList: React.FC<AttractionListProps> = ({
  attractions,
  highlightedAttractionIds,
  revealedAttractionId,
  showPlaceholder,
  insertionIndex,
  placeholderHeight,
  onDragStart,
  columnId,
  locationHint,
  onUpdateNote,
  rankedHours,
  tripDates,
  onUpdateTime,
  onToggleMustVisit,
  onTogglePermanentlyClosed,
  onDeleteTask,
  detailControls,
  removeControls,
  editLock,
  correction,
  planStatusFor,
  renderPlanningFeedback,
  reviewMode,
  reviewStates,
  onReviewChange,
  visitHistory
}) => {
  const list = (
    <ul className="attractions">
      {attractions.map((attraction, idx) => (
        <React.Fragment key={attraction.id}>
          {showPlaceholder && insertionIndex === idx && (
            <li
              className="placeholder"
              data-placeholder-height={placeholderHeight}
            />
          )}
          <li
            className="attraction"
            draggable={!editLock}
            onDragStart={onDragStart(attraction.id)}
            data-column={columnId}
            data-id={attraction.id}
            data-revealed-attraction={
              attraction.id === revealedAttractionId || undefined
            }
            tabIndex={attraction.id === revealedAttractionId ? -1 : undefined}
            data-just-added={
              highlightedAttractionIds?.has(attraction.id) || undefined
            }
          >
            <AttractionItem
              attraction={attraction}
              planStatus={planStatusFor?.(attraction.id)}
              locationHint={locationHint}
              columnId={columnId}
              onUpdateNote={onUpdateNote}
              tripDates={tripDates}
              onUpdateTime={onUpdateTime}
              onToggleMustVisit={onToggleMustVisit}
              onTogglePermanentlyClosed={onTogglePermanentlyClosed}
              onDelete={onDeleteTask}
              detailControls={detailControls}
              removeControls={removeControls}
              planningDisabled={editLock === "blocked"}
              correction={
                correction && correction.attractionId === attraction.id
                  ? correction
                  : undefined
              }
              reviewMode={reviewMode}
              reviewState={reviewStates?.[attraction.id]}
              onReviewChange={onReviewChange}
              visitHistory={visitHistory?.get(attraction.id)}
            />
            {renderPlanningFeedback?.(attraction.id)}
          </li>
        </React.Fragment>
      ))}
      {showPlaceholder && insertionIndex === attractions.length && (
        <li
          className="placeholder"
          data-placeholder-height={placeholderHeight}
        />
      )}
    </ul>
  );

  return (
    <StarSavePending value={editLock === "star-save"}>
      <RankedHoursContext value={rankedHours}>{list}</RankedHoursContext>
    </StarSavePending>
  );
};

export default AttractionList;
