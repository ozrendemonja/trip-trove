import { useState } from "react";
import type {
  GetItineraryResponse,
  MoveItineraryDayRequest
} from "../../clients/manager";
import type { ItineraryTarget } from "./Itinerary";
import { formatItineraryDate } from "./itineraryDateLabel";
import { saveDayMove } from "./infra/ItinerarySchedulingApi";
import { PlanningSaveError } from "./infra/PlanningApi";
import type { PlanningWorkspace } from "./useTripPlanningWorkspace";

interface DayMove {
  source: string;
  target: string;
  swap: boolean;
  trigger: HTMLButtonElement;
}

type MoveReview = NonNullable<Awaited<ReturnType<typeof saveDayMove>>> & {
  move: DayMove;
  offsets?: Record<string, string>;
  error?: string;
};
type Recovery = {
  move: DayMove;
  message: string;
  saved?: GetItineraryResponse;
  committed: boolean;
  reloadFailed?: boolean;
};

export interface ItineraryDayMoveEditing {
  review?: MoveReview;
  recovery?: Recovery;
  activity: boolean;
  error?: string;
  status: string;
  move: (move: DayMove) => Promise<void>;
  dismissError: () => void;
  cancelReview: () => void;
  chooseOffset: (entryId: number, offset: string) => void;
  confirm: () => void;
  inspect: () => Promise<void>;
  finishInspection: () => void;
}

export function useItineraryDayMove(
  tripId: number | undefined,
  refresh: () => Promise<GetItineraryResponse | undefined>,
  focus: (target: ItineraryTarget) => void,
  workspace: PlanningWorkspace
): ItineraryDayMoveEditing {
  const [review, setReview] = useState<MoveReview>();
  const [recovery, setRecovery] = useState<Recovery>();
  const [activity, setActivity] = useState(false);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState("");

  const cancelReview = (): void => {
    const trigger = review?.move.trigger;
    setReview(undefined);
    requestAnimationFrame(() => trigger?.focus());
  };

  const complete = ({ target, swap }: DayMove): void => {
    setRecovery(undefined);
    focus({ date: target });
    setStatus(
      swap
        ? `Day plans swapped. Showing ${formatItineraryDate(target)}.`
        : `Plans moved to ${formatItineraryDate(target)}.`
    );
  };

  const submit = async (
    move: DayMove,
    request: MoveItineraryDayRequest
  ): Promise<void> => {
    if (tripId === undefined) return;
    const finish = workspace.beginWrite();
    if (!finish) return;
    setActivity(true);
    setError(undefined);
    setStatus("");
    try {
      const nextReview = await saveDayMove(tripId, move.source, request);
      if (nextReview) {
        const offsets = Object.fromEntries(
          Object.entries(request.startOffsets ?? {}).filter(([id, offset]) =>
            nextReview.preview.startChoices.some(
              (choice) =>
                String(choice.entryId) === id &&
                choice.options.some((option) => option.offset === offset)
            )
          )
        );
        setReview({ ...nextReview, move, offsets });
        return;
      }
      setReview(undefined);
      if (await refresh()) complete(move);
      else
        setRecovery({
          move,
          committed: true,
          message:
            "The day move was saved, but the itinerary couldn't be refreshed."
        });
    } catch (failure) {
      const message =
        failure instanceof Error
          ? failure.message
          : "The day move couldn't be saved.";
      if (
        !request.reviewOnly &&
        (!(failure instanceof PlanningSaveError) || failure.unconfirmed)
      ) {
        setReview(undefined);
        setRecovery({
          move,
          committed: false,
          message:
            "The save couldn't be confirmed. Reload and inspect the saved day plans before trying again."
        });
      } else if (review) {
        setReview({ ...review, error: message });
      } else {
        setError(message);
        requestAnimationFrame(() => move.trigger.focus());
      }
    } finally {
      finish();
      setActivity(false);
    }
  };

  return {
    review,
    recovery,
    activity,
    error,
    status,
    dismissError: () => setError(undefined),
    move: (move: DayMove) => submit(move, { targetDate: move.target }),
    cancelReview,
    chooseOffset: (entryId: number, offset: string) => {
      if (!review) return;
      void submit(review.move, {
        targetDate: review.move.target,
        startOffsets: { ...review.offsets, [entryId]: offset },
        reviewOnly: true
      });
    },
    confirm: () => {
      if (
        !review?.preview.confirmation ||
        review.preview.blocked ||
        review.error
      )
        return;
      void submit(
        { ...review.move, swap: review.preview.swap },
        {
          targetDate: review.move.target,
          startOffsets: review.offsets,
          confirmation: review.preview.confirmation
        }
      );
    },
    inspect: async () => {
      if (!recovery || activity) return;
      setActivity(true);
      try {
        const saved = await refresh();
        if (!saved) {
          setRecovery({ ...recovery, reloadFailed: true });
        } else if (recovery.committed) {
          complete(recovery.move);
        } else {
          setRecovery({ ...recovery, saved, reloadFailed: false });
        }
      } finally {
        setActivity(false);
      }
    },
    finishInspection: () => {
      if (!recovery?.saved) return;
      setRecovery(undefined);
      focus({ date: recovery.move.target });
      setStatus("Saved day plans inspected. No move was repeated.");
    }
  };
}
