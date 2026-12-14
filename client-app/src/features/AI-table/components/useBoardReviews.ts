import { useMemo, useRef, useState } from "react";
import {
  clearTripAttractionReview,
  updateTripAttraction,
  updateTripAttractionWouldVisitAgain
} from "../../my-trip/infra/TripApi";
import type {
  AttractionReviewData,
  AttractionReviewEdit,
  AttractionReviewState
} from "./AttractionList.types";

interface ReviewWrite {
  type: AttractionReviewEdit["type"];
  review?: AttractionReviewData;
  save: () => Promise<void>;
}

interface ReviewQueue {
  saved?: AttractionReviewData;
  writes: ReviewWrite[];
}

const reviewErrors: Record<AttractionReviewEdit["type"], string> = {
  rating: "The rating couldn't be saved.",
  note: "The review note couldn't be saved.",
  revisit: "\u201cWorth a revisit\u201d couldn't be saved.",
  clear: "The rating couldn't be cleared."
};

function prepareWrite(
  tripId: number,
  attractionId: number,
  edit: AttractionReviewEdit,
  current: AttractionReviewData | undefined
): ReviewWrite | undefined {
  const saveRatingAndNote = (
    type: "rating" | "note",
    review: AttractionReviewData
  ): ReviewWrite => ({
    type,
    review,
    save: () =>
      updateTripAttraction(
        tripId,
        attractionId,
        review.rating,
        review.reviewNote || undefined
      )
  });

  switch (edit.type) {
    case "rating":
      return saveRatingAndNote(edit.type, {
        rating: edit.rating,
        reviewNote: current?.reviewNote ?? "",
        wouldVisitAgain: current?.wouldVisitAgain ?? false
      });
    case "note":
      return (
        current &&
        saveRatingAndNote(edit.type, { ...current, reviewNote: edit.note })
      );
    case "revisit":
      return (
        current && {
          type: edit.type,
          review: { ...current, wouldVisitAgain: edit.wouldVisitAgain },
          save: () =>
            updateTripAttractionWouldVisitAgain(
              tripId,
              attractionId,
              edit.wouldVisitAgain
            )
        }
      );
    case "clear":
      return {
        type: edit.type,
        save: () => clearTripAttractionReview(tripId, attractionId)
      };
  }
}

export function useBoardReviews(
  tripId: number | undefined,
  initialReviews: Record<number, AttractionReviewData> | undefined
): {
  reviewStates: Record<number, AttractionReviewState>;
  changeReview: (attractionId: number, edit: AttractionReviewEdit) => void;
} {
  const queues = useRef(new Map<number, ReviewQueue>());
  const [overrides, setOverrides] = useState<
    Record<number, AttractionReviewState>
  >({});
  const reviewStates = useMemo(
    () => ({
      ...Object.fromEntries(
        Object.entries(initialReviews ?? {}).map(([id, review]) => [
          id,
          { review }
        ])
      ),
      ...overrides
    }),
    [initialReviews, overrides]
  );

  const changeReview = (
    attractionId: number,
    edit: AttractionReviewEdit
  ): void => {
    const queue = queues.current.get(attractionId) ?? {
      saved: initialReviews?.[attractionId],
      writes: []
    };
    const lastWrite = queue.writes.at(-1);
    const current = lastWrite ? lastWrite.review : queue.saved;
    const write =
      tripId === undefined
        ? undefined
        : prepareWrite(tripId, attractionId, edit, current);
    const setCardState = (state: AttractionReviewState): void =>
      setOverrides((previous) => ({ ...previous, [attractionId]: state }));

    if (!write) {
      setCardState({ review: current, error: reviewErrors[edit.type] });
      return;
    }

    queues.current.set(attractionId, queue);
    queue.writes.push(write);
    setCardState({ review: write.review });
    if (queue.writes.length > 1) return;

    // Keep the queue on the board, since cards can unmount while a save is pending.
    const drain = async (): Promise<void> => {
      while (queue.writes.length > 0) {
        const next = queue.writes[0];
        try {
          await next.save();
        } catch (error) {
          console.error(
            "Failed to save attraction review",
            attractionId,
            next.type,
            error
          );
          queue.writes.length = 0;
          setCardState({ review: queue.saved, error: reviewErrors[next.type] });
          return;
        }
        queue.saved = next.review;
        queue.writes.shift();
      }
    };
    void drain();
  };

  return { reviewStates, changeReview };
}
