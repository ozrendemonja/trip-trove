import {
  Button,
  Caption1,
  Rating as FluentRating,
  Tooltip,
  mergeClasses
} from "@fluentui/react-components";
import {
  ArrowRepeatAll16Filled,
  ArrowRepeatAll16Regular
} from "@fluentui/react-icons";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type { Rating } from "../../my-trip/domain/Trip.types";
import { keyComboFromEvent } from "../utils/Shortcuts";
import { useReviewStyles } from "./AttractionItem.styles";
import type {
  AttractionReviewData,
  AttractionReviewEdit
} from "./AttractionList.types";
import {
  RATING_OPTIONS,
  RATING_OPTION_BY_VALUE,
  UNRATED_HINT,
  ratingOptionForScore
} from "./Ratings";

interface AttractionReviewProps {
  review?: AttractionReviewData;
  error?: string;
  locationHint?: string;
  onChange: (edit: AttractionReviewEdit) => void;
}

const ratingForInput = (target: EventTarget): Rating | undefined =>
  target instanceof HTMLInputElement && target.type === "radio"
    ? ratingOptionForScore(Number(target.value)).value
    : undefined;

const focusNote = (field: HTMLTextAreaElement | null): void => {
  field?.focus();
};

export function AttractionReview({
  review,
  error,
  locationHint,
  onChange
}: AttractionReviewProps): ReactElement {
  const styles = useReviewStyles();
  const [hoveredRating, setHoveredRating] = useState<Rating>();
  const [focusedRating, setFocusedRating] = useState<Rating>();
  const [noteDraft, setNoteDraft] = useState<string>();
  const noteButton = useRef<HTMLButtonElement>(null);
  const restoreNoteFocus = useRef(false);
  const notePointer = useRef<
    { id: number; closeAfterClick: boolean } | undefined
  >(undefined);
  const rating = review?.rating;
  const reviewNote = review?.reviewNote ?? "";
  const wouldVisitAgain = review?.wouldVisitAgain ?? false;
  const shown = hoveredRating ?? focusedRating ?? rating;
  const editingNote = noteDraft !== undefined;

  useEffect(() => {
    if (!editingNote && restoreNoteFocus.current) {
      noteButton.current?.focus();
      restoreNoteFocus.current = false;
    }
  }, [editingNote]);

  useEffect(() => {
    if (!editingNote) return;
    let releaseFrame: number | undefined;
    const releasePointer = (): void => {
      if (releaseFrame !== undefined) {
        cancelAnimationFrame(releaseFrame);
        releaseFrame = undefined;
      }
      if (notePointer.current?.closeAfterClick) setNoteDraft(undefined);
      notePointer.current = undefined;
    };
    const startPointer = (event: PointerEvent): void => {
      if (!event.isPrimary || event.button !== 0) return;
      if (releaseFrame !== undefined) {
        cancelAnimationFrame(releaseFrame);
        releaseFrame = undefined;
      }
      notePointer.current = {
        id: event.pointerId,
        closeAfterClick: notePointer.current?.closeAfterClick ?? false
      };
    };
    const endPointer = (event: PointerEvent): void => {
      if (event.pointerId === notePointer.current?.id) {
        releaseFrame = requestAnimationFrame(releasePointer);
      }
    };

    // Saving on pointer blur must not move the destination before its click.
    document.addEventListener("pointerdown", startPointer, true);
    document.addEventListener("pointerup", endPointer, true);
    document.addEventListener("pointercancel", endPointer, true);
    document.addEventListener("click", releasePointer, true);
    return () => {
      document.removeEventListener("pointerdown", startPointer, true);
      document.removeEventListener("pointerup", endPointer, true);
      document.removeEventListener("pointercancel", endPointer, true);
      document.removeEventListener("click", releasePointer, true);
      if (releaseFrame !== undefined) cancelAnimationFrame(releaseFrame);
      notePointer.current = undefined;
    };
  }, [editingNote]);

  useEffect(() => {
    if (error) {
      setHoveredRating(undefined);
      setFocusedRating(undefined);
      if (!notePointer.current?.closeAfterClick) setNoteDraft(undefined);
    }
  }, [error]);

  const saveNote = (draft: string): void => {
    const note = draft.trim();
    if (note !== reviewNote) onChange({ type: "note", note });
  };

  const describe = (candidate?: Rating): ReactElement | string =>
    candidate ? (
      <>
        <span className={styles.meaningName}>
          {RATING_OPTION_BY_VALUE[candidate].label}
        </span>
        <span>{RATING_OPTION_BY_VALUE[candidate].meaning}</span>
      </>
    ) : (
      UNRATED_HINT
    );

  return (
    <div className={styles.reviewSection}>
      <div className={styles.stars}>
        <FluentRating
          aria-label="Rating"
          size="large"
          color="marigold"
          max={RATING_OPTIONS.length}
          value={rating ? RATING_OPTION_BY_VALUE[rating].score : 0}
          itemLabel={(score) => ratingOptionForScore(score).label}
          onChange={(_, { value }) =>
            onChange({
              type: "rating",
              rating: ratingOptionForScore(value).value
            })
          }
          onMouseOver={(event) =>
            setHoveredRating(ratingForInput(event.target))
          }
          onMouseLeave={() => setHoveredRating(undefined)}
          onFocus={(event) => setFocusedRating(ratingForInput(event.target))}
          onBlur={() => setFocusedRating(undefined)}
        />
        <div className={styles.meanings}>
          {/* Stack every description to reserve the tallest height at this width. */}
          {[undefined, ...RATING_OPTIONS.map(({ value }) => value)].map(
            (candidate) => (
              <div
                key={candidate ?? "unrated"}
                aria-hidden="true"
                className={mergeClasses(styles.meaning, styles.meaningSizer)}
              >
                {describe(candidate)}
              </div>
            )
          )}
          <div className={styles.meaning} role="status">
            {describe(shown)}
          </div>
        </div>
      </div>
      {rating && (editingNote || reviewNote) && (
        <div className="sticky-note">
          {editingNote ? (
            <textarea
              ref={focusNote}
              className={mergeClasses("note-textarea", styles.noteInput)}
              aria-label="Review note"
              rows={2}
              maxLength={512}
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              onBlur={() => {
                if (notePointer.current) {
                  notePointer.current.closeAfterClick = true;
                } else {
                  setNoteDraft(undefined);
                }
                saveNote(noteDraft);
              }}
              onKeyDown={(event) => {
                const shortcut = keyComboFromEvent(event);
                if (event.key === "Escape") {
                  event.preventDefault();
                  restoreNoteFocus.current = true;
                  setNoteDraft(undefined);
                } else if (
                  shortcut === "Ctrl+Enter" ||
                  shortcut === "Meta+Enter"
                ) {
                  event.preventDefault();
                  restoreNoteFocus.current = true;
                  setNoteDraft(undefined);
                  saveNote(noteDraft);
                }
              }}
            />
          ) : (
            <>
              <div className={styles.noteText}>{reviewNote}</div>
              <button
                type="button"
                ref={noteButton}
                className="note-edit-btn"
                aria-label="Edit review note"
                onClick={() => setNoteDraft(reviewNote)}
              >
                ✎
              </button>
            </>
          )}
        </div>
      )}
      {rating && (
        <div className={styles.actions}>
          <Tooltip
            relationship="description"
            content={`If I'm back in ${locationHint ?? "the area"}, I'd try to go again, but not as a must.`}
          >
            <Button
              size="small"
              appearance={wouldVisitAgain ? "primary" : "outline"}
              aria-pressed={wouldVisitAgain}
              className={mergeClasses(
                styles.revisit,
                wouldVisitAgain ? styles.revisitOn : styles.revisitOff
              )}
              icon={{
                children: wouldVisitAgain ? (
                  <ArrowRepeatAll16Filled />
                ) : (
                  <ArrowRepeatAll16Regular />
                ),
                className: styles.revisitIcon
              }}
              onClick={() =>
                onChange({ type: "revisit", wouldVisitAgain: !wouldVisitAgain })
              }
            >
              Worth a revisit
            </Button>
          </Tooltip>
          {!editingNote && !reviewNote && (
            <button
              type="button"
              ref={noteButton}
              className="note-add-inline-btn"
              onClick={() => setNoteDraft("")}
            >
              + Review note
            </button>
          )}
          <Button
            size="small"
            appearance="transparent"
            className={styles.clearRating}
            onClick={() => {
              setNoteDraft(undefined);
              onChange({ type: "clear" });
            }}
          >
            Clear rating
          </Button>
        </div>
      )}
      {error && (
        <Caption1 role="alert" className={styles.error}>
          {error}
        </Caption1>
      )}
    </div>
  );
}
