import React, { useState, useRef, useEffect, useId } from "react";
import { Link, Text, Tooltip } from "@fluentui/react-components";
import "../styles/AttractionItem.css";
import { usePlanningDraft } from "../../my-trip/useTripPlanningWorkspace";
import type { AttractionItemProps } from "./AttractionItem.types";
import { isShortcut, keyComboFromEvent } from "../utils/Shortcuts";
import { copyNameFormat } from "../utils/copyNameFormat";
import { BoardEditButton } from "./BoardEditButton";
import { AttractionReview } from "./AttractionReview";
import VisitHistoryBadge from "./VisitHistoryBadge";
import { isFoodOrDrink } from "../../continent/domain/Attraction.types";
import PermanentlyClosedStatus, {
  PermanentlyClosedSince
} from "../../../shared/attraction-status/PermanentlyClosedStatus";

const isFormSubmit = (e: React.KeyboardEvent): boolean =>
  isShortcut("form.submit", keyComboFromEvent(e));

const AttractionItem: React.FC<AttractionItemProps> = ({
  attraction,
  planStatus,
  columnId,
  locationHint,
  onUpdateNote,
  onUpdateWorkingHours,
  onUpdateVisitTime,
  onToggleMustVisit,
  onTogglePermanentlyClosed,
  onDelete,
  detailControls,
  removeControls,
  planningDisabled,
  correction,
  reviewMode,
  reviewState,
  onReviewChange,
  visitHistory
}) => {
  const noteDisabled = planningDisabled && correction?.field !== "note";
  const hoursDisabled =
    planningDisabled && correction?.field !== "working-hours";
  const visitDisabled = planningDisabled && correction?.field !== "visit-time";
  const isExcluded = columnId?.includes("_excluded") ?? false;
  const scheduled =
    !isExcluded && planStatus?.kind === "scheduled" ? planStatus : undefined;
  const unscheduled = !isExcluded && planStatus?.kind === "unscheduled";
  const statusId = useId();
  const readOnly = detailControls !== "active";
  const includeDetailControls = detailControls !== "hidden";
  const nameClasses = [
    "attraction-name",
    attraction.mustVisit && !attraction.permanentlyClosedAt ? "must-visit" : "",
    attraction.isTraditional ? "traditional" : "",
    !attraction.stable ? "unstable" : ""
  ]
    .filter(Boolean)
    .join(" ");

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(attraction.note || "");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [editingHours, setEditingHours] = useState(false);
  const [hoursDraft, setHoursDraft] = useState(attraction.workingHours || "");
  const hoursInputRef = useRef<HTMLInputElement | null>(null);
  const [editingVisit, setEditingVisit] = useState(false);
  const [visitDraft, setVisitDraft] = useState(attraction.VisitTime || "");
  const visitInputRef = useRef<HTMLInputElement | null>(null);
  usePlanningDraft(editing || editingHours || editingVisit, () => {
    setEditing(false);
    setEditingHours(false);
    setEditingVisit(false);
  });
  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [editing]);

  useEffect(() => {
    if (editingHours && hoursInputRef.current) {
      hoursInputRef.current.focus();
      hoursInputRef.current.select();
    }
  }, [editingHours]);

  useEffect(() => {
    if (editingVisit && visitInputRef.current) {
      visitInputRef.current.focus();
      visitInputRef.current.select();
    }
  }, [editingVisit]);

  const startAdd = () => {
    if (readOnly) return;
    setDraft(correction?.field === "note" ? correction.value : "");
    setEditing(true);
  };
  const startEdit = () => {
    if (readOnly) return;
    setDraft(correction?.field === "note" ? correction.value : attraction.note);
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft(attraction.note);
  };
  const saveEdit = () => {
    if (onUpdateNote) onUpdateNote(draft.trim());
    setEditing(false);
  };

  const startEditHours = () => {
    if (readOnly) return;
    setHoursDraft(
      correction?.field === "working-hours"
        ? correction.value
        : attraction.workingHours || ""
    );
    setEditingHours(true);
  };
  const startAddHours = () => {
    if (readOnly) return;
    setHoursDraft(
      correction?.field === "working-hours" ? correction.value : ""
    );
    setEditingHours(true);
  };
  const cancelEditHours = () => {
    setEditingHours(false);
    setHoursDraft(attraction.workingHours || "");
  };
  const saveEditHours = () => {
    if (onUpdateWorkingHours) onUpdateWorkingHours(hoursDraft.trim());
    setEditingHours(false);
  };
  const startEditVisit = () => {
    if (readOnly) return;
    setVisitDraft(
      correction?.field === "visit-time"
        ? correction.value
        : attraction.VisitTime || ""
    );
    setEditingVisit(true);
  };
  const startAddVisit = () => {
    if (readOnly) return;
    setVisitDraft(correction?.field === "visit-time" ? correction.value : "");
    setEditingVisit(true);
  };
  const cancelEditVisit = () => {
    setEditingVisit(false);
    setVisitDraft(attraction.VisitTime || "");
  };
  const saveEditVisit = () => {
    if (onUpdateVisitTime) onUpdateVisitTime(visitDraft.trim());
    setEditingVisit(false);
  };

  // If readOnly becomes true while editing, exit edit modes.
  useEffect(() => {
    if (readOnly) {
      if (editing) setEditing(false);
      if (editingHours) setEditingHours(false);
      if (editingVisit) setEditingVisit(false);
    }
  }, [readOnly, editing, editingHours, editingVisit]);

  const containerClasses = [
    "attraction-item",
    scheduled ? "plan-scheduled" : "",
    reviewState?.review && reviewMode && !isExcluded ? "in-trip" : "",
    attraction.permanentlyClosedAt ? "permanently-closed" : ""
  ]
    .filter(Boolean)
    .join(" ");

  const searchQuery = locationHint
    ? `${attraction.name} ${locationHint}`
    : attraction.name;
  const attractionNameLink = (
    <a
      className={nameClasses}
      href={`https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`}
      target="_blank"
      rel="noopener noreferrer"
      title="Search on Google"
      aria-describedby={unscheduled ? statusId : undefined}
    >
      {attraction.name}
    </a>
  );
  const showVisitTiming =
    !isFoodOrDrink(attraction.category) &&
    (attraction.workingHours ||
      attraction.VisitTime ||
      (includeDetailControls &&
        (editingHours ||
          editingVisit ||
          onUpdateWorkingHours ||
          onUpdateVisitTime)));

  return (
    <div className={containerClasses}>
      <div className="attraction-line">
        <PermanentlyClosedStatus
          attractionName={attraction.name}
          closedAt={attraction.permanentlyClosedAt}
          onChange={onTogglePermanentlyClosed}
        />
        <button
          type="button"
          className="copy-name-btn"
          onClick={() => {
            const text = attraction.name;
            const group = columnId?.includes("_top")
              ? "PRIMARY"
              : columnId?.includes("_secondary")
                ? "SECONDARY"
                : "EXCLUDED";
            const { star, bold, italics } = copyNameFormat(
              group,
              attraction.mustVisit
            );
            const formatTag = bold ? "b" : italics ? "i" : null;
            let htmlContent: string | null = null;
            if (formatTag) {
              const formatted = document.createElement(formatTag);
              formatted.textContent = `${star ? "★ " : ""}${text}`;
              htmlContent = formatted.outerHTML;
            }

            if (
              htmlContent &&
              navigator.clipboard &&
              navigator.clipboard.write
            ) {
              const htmlBlob = new Blob([htmlContent], { type: "text/html" });
              const textBlob = new Blob([text], { type: "text/plain" });
              navigator.clipboard
                .write([
                  new ClipboardItem({
                    "text/html": htmlBlob,
                    "text/plain": textBlob
                  })
                ])
                .catch(() => {
                  // Fallback to plain text
                  navigator.clipboard.writeText(text).catch(() => {});
                });
            } else if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).catch(() => {});
            } else {
              const ta = document.createElement("textarea");
              ta.value = text;
              document.body.appendChild(ta);
              ta.select();
              try {
                document.execCommand("copy");
              } catch {
                // Clipboard access is best-effort in older browsers.
              }
              document.body.removeChild(ta);
            }
          }}
          title="Copy attraction name"
          aria-label="Copy attraction name"
        >
          📋
        </button>
        {attraction.permanentlyClosedAt ? (
          <span className="attraction-name-details">
            {attractionNameLink}
            <PermanentlyClosedSince closedAt={attraction.permanentlyClosedAt} />
          </span>
        ) : (
          attractionNameLink
        )}
        {onToggleMustVisit && !attraction.permanentlyClosedAt && (
          <BoardEditButton
            className="mustvisit-toggle-btn"
            mode={detailControls}
            disabled={planningDisabled}
            onClick={onToggleMustVisit}
            title={
              attraction.mustVisit ? "Unmark must visit" : "Mark must visit"
            }
          >
            {attraction.mustVisit ? "★" : "☆"}
          </BoardEditButton>
        )}
        {attraction.isCountrywide && (
          <span
            className="countrywide-icon"
            title="Countrywide attraction"
            aria-label="Countrywide attraction"
          >
            🏳️
          </span>
        )}
        {visitHistory && visitHistory.length > 0 && (
          <VisitHistoryBadge visits={visitHistory} />
        )}
        {onDelete && (
          <BoardEditButton
            className="attraction-delete-btn"
            mode={removeControls}
            disabled={planningDisabled}
            onClick={onDelete}
            title="Remove attraction from trip"
            aria-label={`Remove ${attraction.name} from trip`}
          >
            🗑
          </BoardEditButton>
        )}
      </div>
      {scheduled && (
        <Tooltip
          content={scheduled.description}
          relationship="description"
          withArrow
        >
          <Link
            inline
            className="plan-day-link"
            href={scheduled.href}
            aria-label={`In itinerary \u00b7 Day ${scheduled.dayNumber}`}
            onClick={(event) => {
              event.preventDefault();
              scheduled.onOpen();
            }}
          >
            Day {scheduled.dayNumber}
          </Link>
        </Tooltip>
      )}
      {unscheduled && (
        <span id={statusId} hidden>
          Not in itinerary
        </span>
      )}
      {(attraction.address || attraction.category) && (
        <div className="attraction-address-line">
          <span className="attraction-address-text">{attraction.address}</span>
          {attraction.category && (
            <span className="attraction-category-text">
              {attraction.category}
            </span>
          )}
        </div>
      )}
      {showVisitTiming && (
        <div className="attraction-hours">
          {!editingHours && !editingVisit && (
            <>
              {attraction.workingHours && (
                <span className="hours-segment">
                  <span className="hours-text">{attraction.workingHours}</span>
                  {onUpdateWorkingHours && (
                    <BoardEditButton
                      className="hours-edit-btn"
                      mode={detailControls}
                      disabled={hoursDisabled}
                      onClick={startEditHours}
                      title="Edit working hours"
                    >
                      ✎
                    </BoardEditButton>
                  )}
                </span>
              )}
              {!attraction.workingHours && onUpdateWorkingHours && (
                <BoardEditButton
                  className="hours-add-btn"
                  mode={detailControls}
                  disabled={hoursDisabled}
                  onClick={startAddHours}
                  title="Add working hours"
                >
                  + hours
                </BoardEditButton>
              )}
              {attraction.workingHours && attraction.VisitTime && (
                <span className="hours-separator">|</span>
              )}
              {attraction.VisitTime && (
                <span className="visit-time-segment">
                  <span className="visit-time-text">
                    {attraction.VisitTime}
                  </span>
                  {onUpdateVisitTime && (
                    <BoardEditButton
                      className="visit-edit-btn"
                      mode={detailControls}
                      disabled={visitDisabled}
                      onClick={startEditVisit}
                      title="Edit visit time"
                    >
                      ✎
                    </BoardEditButton>
                  )}
                </span>
              )}
              {!attraction.VisitTime && onUpdateVisitTime && (
                <BoardEditButton
                  className="visit-add-btn"
                  mode={detailControls}
                  disabled={visitDisabled}
                  onClick={startAddVisit}
                  title="Add visit time"
                >
                  + visit
                </BoardEditButton>
              )}
            </>
          )}
          {!readOnly && editingHours && (
            <div className="hours-edit-wrap">
              <input
                ref={hoursInputRef}
                className="hours-input"
                disabled={hoursDisabled}
                value={hoursDraft}
                onChange={(e) => setHoursDraft(e.target.value)}
                placeholder="Working hours"
                onKeyDown={(e) => {
                  if (isFormSubmit(e)) {
                    e.preventDefault();
                    saveEditHours();
                  }
                }}
              />
              <div className="hours-edit-actions">
                <button
                  type="button"
                  onClick={saveEditHours}
                  className="hours-save-btn"
                  disabled={hoursDisabled}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={cancelEditHours}
                  className="hours-cancel-btn"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {!readOnly && editingVisit && (
            <div className="visit-edit-wrap">
              <input
                ref={visitInputRef}
                className="visit-input"
                disabled={visitDisabled}
                value={visitDraft}
                onChange={(e) => setVisitDraft(e.target.value)}
                placeholder="Visit time"
                onKeyDown={(e) => {
                  if (isFormSubmit(e)) {
                    e.preventDefault();
                    saveEditVisit();
                  }
                }}
              />
              <div className="visit-edit-actions">
                <button
                  type="button"
                  onClick={saveEditVisit}
                  className="visit-save-btn"
                  disabled={visitDisabled}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={cancelEditVisit}
                  className="visit-cancel-btn"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {attraction.catalogueTip && (
        <div role="note" aria-label="Catalogue tip">
          <Text block size={200} weight="semibold">
            Catalogue tip
          </Text>
          <Text block size={200} className="catalogue-tip-text">
            {attraction.catalogueTip}
          </Text>
        </div>
      )}
      {(attraction.note ||
        attraction.infoFrom ||
        editing ||
        attraction.optimalVisitPeriod ||
        (includeDetailControls && onUpdateNote)) && (
        <div>
          {(editing || attraction.note || attraction.optimalVisitPeriod) && (
            <div className={`sticky-note${reviewMode ? " review-muted" : ""}`}>
              {!editing && (
                <>
                  {attraction.catalogueTip && attraction.note ? (
                    <div role="note" aria-label="Trip note">
                      <Text block size={200} weight="semibold">
                        Trip note
                      </Text>
                      <Text block size={200}>
                        {attraction.note}
                      </Text>
                    </div>
                  ) : (
                    attraction.note
                  )}
                  {attraction.optimalVisitPeriod && (
                    <div>
                      Optimal visit time: {attraction.optimalVisitPeriod}
                    </div>
                  )}
                  {!readOnly &&
                    onUpdateNote &&
                    (attraction.note ? (
                      <button
                        type="button"
                        className="note-edit-btn"
                        disabled={noteDisabled}
                        onClick={startEdit}
                        title="Edit note"
                      >
                        ✎
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="note-add-btn"
                        disabled={noteDisabled}
                        onClick={startAdd}
                        title="Add note"
                      >
                        +
                      </button>
                    ))}
                </>
              )}
              {editing && (
                <div className="note-edit-wrap">
                  <textarea
                    aria-label="Trip note"
                    className="note-textarea"
                    disabled={noteDisabled}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={3}
                    ref={textareaRef}
                    onKeyDown={(e) => {
                      if (isFormSubmit(e)) {
                        e.preventDefault();
                        saveEdit();
                      }
                    }}
                  />
                  <div className="note-edit-actions">
                    <button
                      type="button"
                      onClick={saveEdit}
                      className="note-save-btn"
                      disabled={noteDisabled}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={cancelEdit}
                      className="note-cancel-btn"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {!editing &&
            !attraction.note &&
            !attraction.optimalVisitPeriod &&
            onUpdateNote && (
              <BoardEditButton
                className="note-add-inline-btn"
                mode={detailControls}
                disabled={noteDisabled}
                onClick={startAdd}
                title="Add note"
              >
                + Add note
              </BoardEditButton>
            )}
          {attraction.infoFrom && (
            <div className="attraction-info-from">
              Source: {attraction.infoFrom}
            </div>
          )}
        </div>
      )}
      {reviewMode && !isExcluded && onReviewChange && (
        <AttractionReview
          review={reviewState?.review}
          error={reviewState?.error}
          locationHint={locationHint}
          onChange={(edit) => onReviewChange(attraction.id, edit)}
        />
      )}
    </div>
  );
};

export default AttractionItem;
