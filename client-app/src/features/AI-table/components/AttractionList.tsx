import React from "react";
import AttractionItem from "./AttractionItem";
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
  onUpdateWorkingHours,
  onUpdateVisitTime,
  onToggleMustVisit,
  onTogglePermanentlyClosed,
  onDeleteTask,
  detailControls,
  removeControls,
  planningDisabled,
  correction,
  planStatusFor,
  renderPlanningFeedback,
  reviewMode,
  reviewStates,
  onReviewChange,
  visitHistory
}) => {
  return (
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
            draggable={!planningDisabled}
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
              index={idx}
              onUpdateNote={(newNote) => onUpdateNote(columnId, idx, newNote)}
              onUpdateWorkingHours={
                onUpdateWorkingHours
                  ? (newHours: string) =>
                      onUpdateWorkingHours(columnId, idx, newHours)
                  : undefined
              }
              onUpdateVisitTime={
                onUpdateVisitTime
                  ? (newVisit: string) =>
                      onUpdateVisitTime(columnId, idx, newVisit)
                  : undefined
              }
              onToggleMustVisit={
                onToggleMustVisit
                  ? () => onToggleMustVisit(columnId, idx)
                  : undefined
              }
              onTogglePermanentlyClosed={
                onTogglePermanentlyClosed
                  ? (isClosed) =>
                      onTogglePermanentlyClosed(attraction.id, isClosed)
                  : undefined
              }
              onDelete={
                onDeleteTask ? () => onDeleteTask(attraction.id) : undefined
              }
              detailControls={detailControls}
              removeControls={removeControls}
              planningDisabled={planningDisabled}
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
};

export default AttractionList;
