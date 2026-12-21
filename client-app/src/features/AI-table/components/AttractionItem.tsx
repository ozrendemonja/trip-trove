import React, { Fragment, useState, useRef, useEffect, useId } from "react";
import { Link, Text, Tooltip } from "@fluentui/react-components";
import { Edit16Regular } from "@fluentui/react-icons";
import "../styles/AttractionItem.css";
import type { WorkingHoursDto } from "../../../clients/manager";
import { usePlanningDraft } from "../../my-trip/useTripPlanningWorkspace";
import type { AttractionItemProps } from "./AttractionItem.types";
import {
  formatVisitDuration,
  type AttractionTimeField
} from "../utils/AttractionTimes";
import { formatWeeklyHours } from "../utils/WorkingHours";
import {
  AttractionTimeEditor,
  TimeEditButton,
  attractionTimeCopy
} from "./AttractionTimeEditor";
import { isShortcut, keyComboFromEvent } from "../utils/Shortcuts";
import { copyNameFormat } from "../utils/copyNameFormat";
import { BoardEditButton, BoardEditField } from "./BoardEditButton";
import { BoardWorkingHours } from "./BoardWorkingHours";
import { AttractionReview } from "./AttractionReview";
import VisitHistoryBadge from "./VisitHistoryBadge";
import { isFoodOrDrink } from "../../continent/domain/Attraction.types";
import PermanentlyClosedStatus, {
  PermanentlyClosedSince
} from "../../../shared/attraction-status/PermanentlyClosedStatus";

const isFormSubmit = (e: React.KeyboardEvent): boolean =>
  isShortcut("form.submit", keyComboFromEvent(e));

export const starActionLabel = (mustVisit: boolean): string =>
  mustVisit ? "Remove star" : "Add star";

const timeFields = [
  {
    field: "working-hours",
    add: "+ hours"
  },
  {
    field: "visit-time",
    add: "+ visit"
  }
] as const;

const AttractionItem: React.FC<AttractionItemProps> = ({
  attraction,
  planStatus,
  columnId,
  locationHint,
  onUpdateNote,
  tripDates,
  onUpdateTime,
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
  const isExcluded = columnId?.includes("_excluded") ?? false;
  const scheduled =
    !isExcluded && planStatus?.kind === "scheduled" ? planStatus : undefined;
  const unscheduled = !isExcluded && planStatus?.kind === "unscheduled";
  const statusId = useId();
  const readOnly = detailControls !== "active";
  const includeDetailControls = detailControls !== "hidden";
  const starAction = starActionLabel(attraction.mustVisit);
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
  const [timeEdit, setTimeEdit] = useState<{
    field: AttractionTimeField;
    draft: string;
    workingHours?: WorkingHoursDto | null;
  }>();
  const attractionLink = useRef<HTMLAnchorElement>(null);
  const hoursTrigger = useRef<HTMLButtonElement>(null);
  const visitTrigger = useRef<HTMLButtonElement>(null);
  usePlanningDraft(editing || timeEdit !== undefined, () => {
    setEditing(false);
    setTimeEdit(undefined);
  });
  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [editing]);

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
  const saveEdit = (): void => {
    if (onUpdateNote?.(attraction, draft.trim())) setEditing(false);
  };
  const finishTimeEdit = (): void => {
    setTimeEdit(undefined);
    attractionLink.current?.focus({ preventScroll: true });
  };

  // If readOnly becomes true while editing, exit edit modes.
  useEffect(() => {
    if (readOnly) {
      if (editing) setEditing(false);
      if (timeEdit) setTimeEdit(undefined);
    }
  }, [readOnly, editing, timeEdit]);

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
      ref={attractionLink}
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
  const showTimeControls = includeDetailControls && !!onUpdateTime;
  const canEditTimes = showTimeControls && !readOnly;
  const showVisitTiming =
    !isFoodOrDrink(attraction.category) &&
    (attraction.workingHours || attraction.visitDuration || showTimeControls);

  return (
    <div className={containerClasses}>
      <div className="attraction-line">
        <PermanentlyClosedStatus
          attractionName={attraction.name}
          closedAt={attraction.permanentlyClosedAt}
          onChange={
            onTogglePermanentlyClosed &&
            ((isClosed) => onTogglePermanentlyClosed(attraction.id, isClosed))
          }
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
            onClick={() => onToggleMustVisit(attraction)}
            title={starAction}
            aria-label={starAction}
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
            onClick={() => onDelete(attraction.id)}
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
          {timeEdit && canEditTimes ? (
            <AttractionTimeEditor
              field={timeEdit.field}
              initialDraft={timeEdit.draft}
              initialHours={timeEdit.workingHours}
              savedHours={
                timeEdit.field === "working-hours"
                  ? attraction.workingHours
                  : undefined
              }
              tripDates={tripDates}
              tripNote={attraction.note}
              disabled={
                planningDisabled && correction?.field !== timeEdit.field
              }
              hasSavedValue={
                timeEdit.field === "working-hours"
                  ? !!attraction.workingHours
                  : !!attraction.visitDuration
              }
              onSave={(change) => {
                if (onUpdateTime?.(attraction, change)) finishTimeEdit();
              }}
              onSaveNote={
                onUpdateNote &&
                ((note) => {
                  if (onUpdateNote(attraction, note)) finishTimeEdit();
                })
              }
              onCancel={() => {
                const trigger =
                  timeEdit.field === "working-hours"
                    ? hoursTrigger
                    : visitTrigger;
                setTimeEdit(undefined);
                requestAnimationFrame(() =>
                  trigger.current?.focus({ preventScroll: true })
                );
              }}
            />
          ) : (
            timeFields.map(({ field, add }) => {
              const hours =
                field === "working-hours" ? attraction.workingHours : undefined;
              const value =
                field === "visit-time"
                  ? formatVisitDuration(attraction.visitDuration)
                  : "";
              const hasValue = !!hours || !!value;
              const name = attractionTimeCopy[field].label.toLowerCase();
              const action = `${hasValue ? "Edit" : "Add"} ${name}`;
              return (
                <Fragment key={field}>
                  {field === "visit-time" &&
                    attraction.workingHours &&
                    value && <span className="hours-separator">|</span>}
                  <div className="attraction-time-segment">
                    {hours && (
                      <BoardWorkingHours
                        hours={hours}
                        attractionName={attraction.name}
                      />
                    )}
                    {value && (
                      <span className="attraction-time-value">{value}</span>
                    )}
                    {showTimeControls && (
                      <TimeEditButton
                        ref={
                          field === "working-hours"
                            ? hoursTrigger
                            : visitTrigger
                        }
                        type="button"
                        size="small"
                        className={
                          readOnly ? "board-edit-control-space" : undefined
                        }
                        appearance={hasValue ? "subtle" : "secondary"}
                        icon={hasValue ? <Edit16Regular /> : undefined}
                        title={canEditTimes ? action : undefined}
                        aria-label={
                          canEditTimes && hasValue ? action : undefined
                        }
                        aria-hidden={readOnly || undefined}
                        disabled={
                          readOnly ||
                          editing ||
                          (planningDisabled && correction?.field !== field)
                        }
                        onClick={() => {
                          if (field === "working-hours") {
                            const workingHours =
                              correction?.field === field
                                ? correction.workingHours
                                : attraction.workingHours;
                            setTimeEdit({
                              field,
                              draft: formatWeeklyHours(workingHours),
                              workingHours
                            });
                            return;
                          }
                          setTimeEdit({
                            field,
                            draft:
                              correction?.field === field
                                ? correction.value
                                : value
                          });
                        }}
                      >
                        {!hasValue && add}
                      </TimeEditButton>
                    )}
                  </div>
                </Fragment>
              );
            })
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
                  {!readOnly && onUpdateNote && (
                    <BoardEditField>
                      {attraction.note ? (
                        <button
                          type="button"
                          className="note-edit-btn"
                          disabled={noteDisabled || !!timeEdit}
                          onClick={startEdit}
                          title="Edit note"
                        >
                          ✎
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="note-add-btn"
                          disabled={noteDisabled || !!timeEdit}
                          onClick={startAdd}
                          title="Add note"
                        >
                          +
                        </button>
                      )}
                    </BoardEditField>
                  )}
                </>
              )}
              {editing && (
                <div className="note-edit-wrap">
                  <BoardEditField>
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
                  </BoardEditField>
                  <div className="note-edit-actions">
                    <BoardEditField>
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="note-save-btn"
                        disabled={noteDisabled}
                      >
                        Save
                      </button>
                    </BoardEditField>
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
                disabled={noteDisabled || !!timeEdit}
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

export default React.memo(AttractionItem);
