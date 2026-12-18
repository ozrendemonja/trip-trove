import { useEffect, useRef, useState } from "react";
import type {
  GetItineraryResponse,
  ItineraryTransferRemovalResponse,
  MissingInputs,
  ScheduleAttractionRequest,
  VisitDurationDto
} from "../../clients/manager";
import { parseVisitDuration } from "../AI-table/utils/AttractionTimes";
import { EntrySaveError, saveEntry } from "./infra/ItinerarySchedulingApi";
import { PlanningSaveError, saveWithZoneReview } from "./infra/PlanningApi";
import { clockOffset, localClock } from "./itineraryClocks";
import {
  entriesOnPath,
  isAttractionEntry,
  locateAttraction,
  type DayPath
} from "./itineraryEntries";
import type { PlanningWorkspace } from "./useTripPlanningWorkspace";

type Attraction = GetItineraryResponse["unscheduledAttractions"][number];
type Input = NonNullable<MissingInputs["requiredInputs"]>[number];
type Field = "startTime" | "visitDuration" | "timeZone";
type Suggestion = Pick<ScheduleAttractionRequest, "startTime" | "startOffset">;

const suggestedStart = ({
  date,
  entries,
  alternativeId
}: DayPath): Pick<ScheduleAttractionRequest, "startTime"> => {
  const end = entriesOnPath(entries, alternativeId).at(-1)?.timing.end;
  if (!end?.startsWith(`${date}T`) || !clockOffset(end)) return {};
  return { startTime: localClock(end) };
};

export interface EntryDraft {
  tripId: number;
  attraction: Attraction;
  intent: ScheduleAttractionRequest;
  durationInput?: string;
  inputs: Input[];
  activity?: "saving" | "loading";
  message?: string;
  unconfirmed?: boolean;
  transfersToRemove?: ItineraryTransferRemovalResponse[];
}

interface Context {
  tripId?: number;
  timeZone?: string;
  loadSaved: () => Promise<GetItineraryResponse | undefined>;
  showDate: (date: string) => void;
  onDurationCorrected: (attractionId: number, duration: VisitDurationDto) => void;
  workspace: PlanningWorkspace;
}

interface DraftOrigin {
  button: HTMLButtonElement;
  onScheduled?: () => void;
}

export interface ItineraryScheduling {
  draft?: EntryDraft;
  feedback?: string;
  choose: (
    attraction: Attraction,
    day: DayPath,
    origin: DraftOrigin | null,
    suggestion?: Suggestion
  ) => void;
  update: (field: Field, value: string) => void;
  submit: () => Promise<void>;
  submitWithTransfersToRemove: () => Promise<void>;
  inspect: () => Promise<void>;
  cancel: () => void;
}

export function useItineraryScheduling({
  tripId,
  timeZone,
  loadSaved,
  showDate,
  onDurationCorrected,
  workspace
}: Context): ItineraryScheduling {
  const [state, setDraft] = useState<EntryDraft>();
  const draft = state?.tripId === tripId ? state : undefined;
  const inFlight = useRef(false);
  const origin = useRef<DraftOrigin | null>(null);
  const [feedback, setFeedback] = useState<{ tripId: number; text: string }>();

  // Return focus after unmounting, so cancelling cannot save on blur.
  useEffect(() => {
    if (state) return;
    const source = origin.current;
    origin.current = null;
    if (feedback) source?.onScheduled?.();
    else source?.button.focus();
  }, [state, feedback]);

  const finish = (entryDraft: EntryDraft, date: string, saved?: GetItineraryResponse): void => {
    const { attractionId, visitDuration } = entryDraft.intent;
    showDate(date);
    if (visitDuration !== undefined && saved) {
      const duration = locateAttraction(saved, attractionId)?.attraction.visitDuration;
      if (duration) onDurationCorrected(attractionId, duration);
    }
    setDraft(undefined);
    setFeedback({
      tripId: entryDraft.tripId,
      text: `${entryDraft.attraction.name} is saved in the itinerary.`
    });
  };

  const save = async (entryDraft: EntryDraft): Promise<void> => {
    if (inFlight.current) return;
    const release = workspace.beginWrite();
    if (!release) return;
    inFlight.current = true;
    setDraft({ ...entryDraft, activity: "saving", message: undefined });
    try {
      try {
        const committed = await saveWithZoneReview(
          (review) => saveEntry(entryDraft.tripId, entryDraft.intent, review),
          workspace.reviewZone
        );
        if (!committed) {
          setDraft({ ...entryDraft, activity: undefined });
          return;
        }
      } catch (error) {
        const failure = error instanceof EntrySaveError ? error : undefined;
        const unconfirmed =
          error instanceof PlanningSaveError ? error.unconfirmed : true;
        const required = failure?.schedulingInputs?.requiredInputs ?? [];
        setDraft({
          ...entryDraft,
          activity: undefined,
          unconfirmed,
          transfersToRemove: failure?.transfersToRemove,
          inputs: [...new Set([...entryDraft.inputs, ...required])],
          message: unconfirmed
            ? "The save couldn't be confirmed. Inspect the saved itinerary before trying again."
            : required.includes("VISIT_DURATION") &&
                entryDraft.intent.visitDuration
              ? "Enter a valid visit duration or range in whole hours and minutes."
              : error instanceof PlanningSaveError
                ? error.message
                : undefined
        });
        return;
      }
      const saved = await loadSaved();
      finish(entryDraft, entryDraft.intent.date, saved);
    } finally {
      inFlight.current = false;
      release();
    }
  };

  const choose = (
    attraction: Attraction,
    day: DayPath,
    source: DraftOrigin | null,
    suggestion?: Suggestion
  ): void => {
    if (tripId === undefined || draft || inFlight.current) return;
    origin.current = source;
    showDate(day.date);
    setFeedback(undefined);
    const inputs: Input[] = [];
    if (attraction.visitDuration === undefined) {
      inputs.push("VISIT_DURATION");
    }
    if (!timeZone) inputs.push("TIME_ZONE");
    setDraft({
      tripId,
      attraction,
      intent: {
        attractionId: attraction.attractionId,
        date: day.date,
        alternativeId: day.alternativeId,
        ...(suggestion ?? suggestedStart(day))
      },
      inputs
    });
  };

  const update = (field: Field, value: string): void => {
    if (!draft || inFlight.current || draft.unconfirmed) return;
    const next = {
      ...draft,
      intent: { ...draft.intent, transfersToRemove: undefined },
      message: undefined
    };
    if (field === "visitDuration") {
      next.durationInput = value;
      next.intent.visitDuration = parseVisitDuration(value);
    } else {
      next.intent[field] = value || undefined;
      if (field === "startTime") next.intent.startOffset = undefined;
    }
    setDraft(next);
  };

  const submit = async (): Promise<void> => {
    if (draft && !draft.unconfirmed && !draft.transfersToRemove) {
      await save(draft);
    }
  };

  const submitWithTransfersToRemove = async (): Promise<void> => {
    if (!draft?.transfersToRemove) return;
    await save({
      ...draft,
      transfersToRemove: undefined,
      intent: {
        ...draft.intent,
        transfersToRemove: draft.transfersToRemove.map(
          ({ transfer }) => transfer
        )
      }
    });
  };

  const inspect = async (): Promise<void> => {
    if (!draft?.unconfirmed || inFlight.current) return;
    inFlight.current = true;
    setDraft({ ...draft, activity: "loading" });
    try {
      const saved = await loadSaved();
      const savedDay = saved?.days.find((day) =>
        day.entries.some(
          (entry) =>
            isAttractionEntry(entry) &&
            entry.attractionId === draft.intent.attractionId &&
            (draft.intent.alternativeId === undefined ||
              draft.intent.alternativeId === entry.alternativeId)
        )
      );
      if (!saved) {
        setDraft({
          ...draft,
          message:
            "The saved itinerary couldn't be loaded. Try inspecting it again."
        });
      } else if (savedDay) {
        finish(draft, savedDay.date, saved);
      } else {
        setDraft({
          ...draft,
          unconfirmed: false,
          message:
            "The saved itinerary does not contain this attraction. You can try adding it again."
        });
      }
    } finally {
      inFlight.current = false;
    }
  };

  const cancel = (): void => {
    if (inFlight.current || draft?.unconfirmed) return;
    setDraft(undefined);
  };

  return {
    draft,
    feedback: feedback?.tripId === tripId ? feedback?.text : undefined,
    choose,
    update,
    submit,
    submitWithTransfersToRemove,
    inspect,
    cancel
  };
}
