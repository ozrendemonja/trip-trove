import { useEffect, useRef, useState } from "react";
import type {
  GetItineraryResponse,
  ItineraryItemFields,
  ItineraryStayFields,
  TransportItemFields,
  TypedItineraryEntryResponse,
  VisitDurationDto
} from "../../clients/manager";
import { sameVisitDuration } from "../AI-table/utils/AttractionTimes";
import {
  EntryEditError,
  saveEntryEdit,
  saveItineraryInitialZone,
  saveItemAddition,
  saveStay,
  type AddItemEdit,
  type EntryEdit,
  type StayEdit,
  type TimingEdit
} from "./infra/ItinerarySchedulingApi";
import {
  PLANNING_REQUEST_TIMEOUT_MS,
  PlanningSaveError,
  savePlanningChange,
  saveWithZoneReview
} from "./infra/PlanningApi";
import {
  boundaryTransfer,
  entriesOnPath,
  isAttractionEntry,
  isStayEndpoint,
  locateAttraction,
  scheduledAttractionIds,
  stayEndpoints,
  type ItineraryEntry,
  type StayEndpoint
} from "./itineraryEntries";
import type { PlanningWorkspace } from "./useTripPlanningWorkspace";
import {
  clockEditInput,
  clockOffset,
  elapsedMinutes,
  localClock,
  timelineClockLabels,
  type TimingField
} from "./itineraryClocks";

type ReloadOutcome = "unconfirmed" | "refresh";

type InitialZoneEdit = { action: "initial-zone"; timeZone: string };
type VisitDurationEdit = {
  action: "visit-duration";
  attractionId: number;
  duration: VisitDurationDto | null;
};
export const visitDurationKey = (
  attractionId: number
): `visit-duration:${number}` => `visit-duration:${attractionId}`;

type EditTarget =
  | { entryId: number; edit: EntryEdit }
  | {
      entryId?: undefined;
      edit: AddItemEdit | InitialZoneEdit | VisitDurationEdit | StayEdit;
    };

type PendingEdit = EditTarget & {
  tripId: number;
  onReload?: (
    saved: GetItineraryResponse,
    recovery: ReloadOutcome,
    applied: boolean
  ) => void;
  activity?: "saving" | "loading";
  recovery?: ReloadOutcome;
};

interface RejectedEdit {
  entryId?: number;
  edit: EditTarget["edit"];
  message: string;
  inspected?: boolean;
}

type EditKind =
  | TimingField
  | "fixed-start"
  | ReturnType<typeof visitDurationKey>
  | Exclude<
      Extract<EditTarget["edit"], { action: string }>["action"],
      "visit-duration"
    >;

export function editKind(edit: EditTarget["edit"]): EditKind {
  if ("action" in edit)
    return edit.action === "visit-duration"
      ? visitDurationKey(edit.attractionId)
      : edit.action;
  return clockEditInput(edit)?.field ?? "fixed-start";
}

const editKey = (entryId: number, kind: EditKind): string =>
  `${entryId}:${kind}`;

type EntryFeedback = {
  entryId: number;
  kind: "message" | "timing";
  text: string;
};

export interface ItineraryTimingEditing {
  pending?: PendingEdit;
  rejections: readonly RejectedEdit[];
  feedback?: EntryFeedback;
  hasClockInputs: boolean;
  getClockInput: (entryId: number, field: TimingField) => string | undefined;
  setClockInput: (entryId: number, field: TimingField, value?: string) => void;
  save: (
    entryId: number,
    edit: Exclude<EntryEdit, TimingEdit>,
    onReload?: PendingEdit["onReload"]
  ) => Promise<EntryEditError | undefined>;
  saveTiming: (
    entry: ItineraryEntry,
    edit: TimingEdit
  ) => Promise<EntryEditError | undefined>;
  addItem: (
    edit: AddItemEdit,
    onReload: PendingEdit["onReload"]
  ) => Promise<EntryEditError | undefined>;
  saveStay: (
    edit: StayEdit,
    onReload: PendingEdit["onReload"]
  ) => Promise<EntryEditError | undefined>;
  correctInitialZone: (
    timeZone: string,
    onReload: PendingEdit["onReload"]
  ) => Promise<EntryEditError | undefined>;
  saveVisitDuration: (
    attractionId: number,
    duration: VisitDurationDto | null,
    onReload: PendingEdit["onReload"]
  ) => Promise<EntryEditError | undefined>;
  inspect: () => Promise<void>;
  discardRejection: (entryId: number | undefined, kind: EditKind) => void;
  discardDrafts: () => void;
}

const sameClock = (a: string, b: string): boolean =>
  a.padEnd(8, ":00") === b.padEnd(8, ":00");

function stayMatches(
  endpoint: StayEndpoint,
  fields: ItineraryStayFields
): boolean {
  const { stay, name } = endpoint;
  const matchesClock = (saved?: string, requested?: string): boolean =>
    saved && requested ? sameClock(saved, requested) : saved === requested;
  return (
    name === fields.name &&
    stay.arrivalDate === fields.arrivalDate &&
    stay.nights === fields.nights &&
    stay.note === fields.note &&
    matchesClock(stay.checkInFrom, fields.checkInFrom) &&
    matchesClock(stay.checkOutBy, fields.checkOutBy)
  );
}

function stayEditIsReflected(
  saved: GetItineraryResponse,
  edit: StayEdit
): boolean {
  const successor = (endpoint: StayEndpoint): number | undefined => {
    const day = saved.days.find(
      ({ date }) => date === endpoint.timing.start.slice(0, 10)
    );
    const entries = entriesOnPath(day?.entries ?? [], endpoint.alternativeId);
    const index = entries.indexOf(endpoint);
    return index >= 0 ? entries[index + 1]?.entryId : undefined;
  };
  if (edit.action === "edit-stay") {
    const endpoints = stayEndpoints(saved.days, edit.stayId);
    const {
      stay,
      checkInNote,
      checkOutNote,
      checkInPosition,
      checkOutPosition
    } = edit.request;
    return (
      !!endpoints &&
      stayMatches(endpoints.checkIn, stay) &&
      endpoints.checkIn.note === checkInNote &&
      endpoints.checkOut.note === checkOutNote &&
      (!checkInPosition ||
        successor(endpoints.checkIn) === checkInPosition.beforeEntryId) &&
      (!checkOutPosition ||
        successor(endpoints.checkOut) === checkOutPosition.beforeEntryId)
    );
  }
  const {
    stay,
    beforeEntryId,
    checkInStart,
    checkOutStart,
    timeZone,
    alternativeId
  } = edit.request;
  const day = saved.days.find(({ date }) => date === stay.arrivalDate);
  return (
    day?.entries.some((entry) => {
      if (
        !isStayEndpoint(entry) ||
        entry.kind !== "CHECK_IN" ||
        edit.previousStayIds.has(entry.stay.stayId) ||
        !stayMatches(entry, stay)
      )
        return false;
      const endpoints = stayEndpoints(saved.days, entry.stay.stayId);
      return (
        !!endpoints &&
        entry.alternativeId === alternativeId &&
        successor(entry) === beforeEntryId &&
        (!checkInStart ||
          sameClock(localClock(entry.timing.start), checkInStart)) &&
        (!checkOutStart ||
          sameClock(
            localClock(endpoints.checkOut.timing.start),
            checkOutStart
          )) &&
        (!timeZone || saved.timeZone === timeZone)
      );
    }) ?? false
  );
}

function itemMatches(
  entry: ItineraryEntry | undefined,
  fields: ItineraryItemFields | TransportItemFields
): entry is TypedItineraryEntryResponse {
  if (
    !entry ||
    isAttractionEntry(entry) ||
    entry.note !== fields.note ||
    entry.fixedStart !== (fields.fixedStart ?? false)
  )
    return false;
  const { start, end, repeatedEnd } = entry.timing;
  if ("route" in fields) {
    const savedRoute = entry.transport;
    if (
      entry.kind !== "TRANSPORT" ||
      !savedRoute ||
      savedRoute.mode !== fields.route.mode ||
      savedRoute.origin !== fields.route.origin ||
      savedRoute.destination !== fields.route.destination ||
      savedRoute.destinationZone !== fields.route.destinationZone
    )
      return false;
    return fields.arrival
      ? !repeatedEnd &&
          end.startsWith(`${fields.arrival.endDate}T`) &&
          sameClock(localClock(end), fields.arrival.endTime)
      : elapsedMinutes(start, end) === fields.plannedMinutes;
  }
  return (
    entry.kind !== "TRANSPORT" &&
    entry.name === fields.name &&
    elapsedMinutes(start, end) === fields.plannedMinutes
  );
}

function locateEntry(
  itinerary: GetItineraryResponse,
  entryId: number | undefined
):
  | { day: GetItineraryResponse["days"][number]; entry: ItineraryEntry }
  | undefined {
  if (entryId === undefined) return;
  for (const day of itinerary.days) {
    const entry = day.entries.find((item) => item.entryId === entryId);
    if (entry) return { day, entry };
  }
}

function editIsReflected(
  saved: GetItineraryResponse,
  proposal: PendingEdit
): boolean {
  const { entryId, edit } = proposal;
  const { day, entry } = locateEntry(saved, entryId) ?? {};
  if ("action" in edit) {
    if (edit.action === "initial-zone") return edit.timeZone === saved.timeZone;
    if (edit.action === "alternative-transfer") {
      const path = saved.alternatives?.find(
        ({ alternativeId }) => alternativeId === edit.alternativeId
      );
      if (!path) return false;
      const actual = boundaryTransfer(path, edit.direction);
      const requested = edit.transfer;
      return requested === undefined
        ? actual === undefined
        : actual?.mode === requested.mode &&
            actual.minutes === requested.minutes &&
            actual.distanceKm === requested.distanceKm &&
            actual.note === requested.note;
    }
    if (edit.action === "add-stay" || edit.action === "edit-stay")
      return stayEditIsReflected(saved, edit);
    if (edit.action === "visit-duration") {
      const target = locateAttraction(saved, edit.attractionId);
      return (
        !!target &&
        sameVisitDuration(target.attraction.visitDuration, edit.duration)
      );
    }
    if (edit.action === "add-item") {
      const { request, previousEntryIds } = edit;
      const dayEntries =
        saved.days.find((item) => item.date === request.date)?.entries ?? [];
      const after = dayEntries.find(
        ({ entryId }) => entryId === request.afterEntryId
      );
      const before = dayEntries.find(
        ({ entryId }) => entryId === request.beforeEntryId
      );
      if (request.afterEntryId !== undefined && !after) return false;
      if (request.beforeEntryId !== undefined && !before) return false;
      const entries = entriesOnPath(
        dayEntries,
        before?.alternativeId ?? after?.alternativeId
      );
      const predecessor = entries.findIndex(
        ({ entryId }) => entryId === request.afterEntryId
      );
      if (request.afterEntryId !== undefined && predecessor < 0) return false;
      const added =
        entries[before ? entries.indexOf(before) - 1 : predecessor + 1];
      const fields = request.transport ?? request.item;
      return (
        fields !== undefined &&
        itemMatches(added, fields) &&
        !previousEntryIds.has(added.entryId) &&
        added.kind === request.kind &&
        (request.timeZone === undefined ||
          added.timing.zone === request.timeZone) &&
        (request.startTime === undefined ||
          sameClock(localClock(added.timing.start), request.startTime))
      );
    }
    if (edit.action === "edit-item") return itemMatches(entry, edit.request);
    if (edit.action === "edit-group-member-contribution") {
      return (
        entry?.groupedAttractions?.some(
          (member) =>
            member.attractionId === edit.attractionId &&
            member.contributionMinutes === edit.request.contributionMinutes
        ) === true
      );
    }
    if (edit.action === "reorder-group") {
      const members = entry?.groupedAttractions;
      const { attractionIds } = edit.request;
      return (
        members?.length === attractionIds.length &&
        members.every(
          (member, index) => member.attractionId === attractionIds[index]
        )
      );
    }
    if (edit.action === "join") {
      return (
        entry?.groupedAttractions?.some(
          (member) => member.attractionId === edit.request.attractionId
        ) === true
      );
    }
    if (edit.action === "move-group-member") {
      return saved.days.some(({ entries }) =>
        entries.some(
          (host) =>
            host.entryId === edit.destinationEntryId &&
            host.groupedAttractions?.some(
              (member) => member.attractionId === edit.attractionId
            )
        )
      );
    }
    if (edit.action === "extract-group-member") {
      const { date, beforeEntryId, startTime, alternativeId } = edit.request;
      const entries = entriesOnPath(
        saved.days.find((item) => item.date === date)?.entries ?? [],
        alternativeId
      );
      const index = entries.findIndex(
        (item) =>
          isAttractionEntry(item) && item.attractionId === edit.attractionId
      );
      return (
        index >= 0 &&
        entries[index + 1]?.entryId === beforeEntryId &&
        (startTime === undefined ||
          (!entries[index].timing.repeatedStart &&
            sameClock(localClock(entries[index].timing.start), startTime)))
      );
    }
    if (edit.action === "remove-group-member") {
      return !saved.days.some(({ entries }) =>
        entries.some((host) =>
          scheduledAttractionIds(host).includes(edit.attractionId)
        )
      );
    }
    if (edit.action === "remove") return entry === undefined;
    if (edit.action === "transfer") {
      const transfer = entry?.outgoingTransfer;
      const requested = edit.transfer;
      if (!requested) return transfer?.toEntryId !== edit.toEntryId;
      return (
        transfer?.toEntryId === edit.toEntryId &&
        transfer.steps.length === requested.steps.length &&
        transfer.steps.every(({ mode, minutes, distanceKm }, index) => {
          const step = requested.steps[index];
          return (
            mode === step.mode &&
            minutes === step.minutes &&
            distanceKm === step.distanceKm
          );
        }) &&
        transfer.note === requested.note &&
        transfer.destinationZone === requested.destinationZone
      );
    }
    if (!day || !entry || day.date !== edit.position.date) return false;
    const entries = entriesOnPath(day.entries, edit.position.alternativeId);
    const index = entries.indexOf(entry);
    return (
      index >= 0 &&
      entries[index + 1]?.entryId ===
        (edit.position.beforeEntryId ?? undefined) &&
      (edit.position.startOffset === undefined ||
        edit.position.startOffset === clockOffset(entry.timing.start))
    );
  }
  if (!entry) return false;
  const { start, end, repeatedStart, repeatedEnd } = entry.timing;
  const input = clockEditInput(edit);
  // Matching a clock alone does not identify its occurrence in a repeated hour.
  if (input?.field === "start")
    return !repeatedStart && sameClock(localClock(start), input.clock);
  if (input?.field === "end")
    return (
      !repeatedEnd &&
      end.startsWith(`${input.date}T`) &&
      sameClock(localClock(end), input.clock)
    );
  if (input?.field === "length")
    return elapsedMinutes(start, end) === input.minutes;
  return "fixedStart" in edit && entry.fixedStart === edit.fixedStart;
}

function describeSavedTiming(
  edit: TimingEdit,
  before: ItineraryEntry,
  saved: ItineraryEntry
): string {
  const change = (label: string, previous: string, current: string): string =>
    `${saved.name}. ${label}: ${previous} \u2192 ${current}`;
  if ("startTime" in edit || "endTime" in edit) {
    const field = "startTime" in edit ? "start" : "end";
    const previous = timelineClockLabels(before.timing)[field];
    const current = timelineClockLabels(saved.timing)[field];
    const dateChanged = previous.date !== current.date;
    const value = ({ clock, date, offset }: typeof previous): string =>
      `${dateChanged ? `${date} ` : ""}${clock}${offset ? ` ${offset}` : ""}`;
    return change(
      field === "start" ? "Start time saved" : "End time saved",
      value(previous),
      value(current)
    );
  }
  if ("plannedMinutes" in edit) {
    const length = ({ timing }: ItineraryEntry): string =>
      `${elapsedMinutes(timing.start, timing.end)} min`;
    return change("Planned length saved", length(before), length(saved));
  }
  const lock = (entry: ItineraryEntry): string =>
    entry.fixedStart ? "Fixed" : "Open";
  return change(
    saved.fixedStart ? "Start locked" : "Start unlocked",
    lock(before),
    lock(saved)
  );
}

export function useItineraryTimingEdit(
  tripId: number | undefined,
  refresh: () => Promise<GetItineraryResponse | undefined>,
  workspace: PlanningWorkspace
): ItineraryTimingEditing {
  const [state, setState] = useState<PendingEdit>();
  const [rejections, setRejections] = useState<RejectedEdit[]>([]);
  // The row renders the live text. The rest of the trip only needs to know if a draft exists.
  const clockInputs = useRef(new Map<string, string>());
  const [hasClockInputs, setHasClockInputs] = useState(false);
  const [feedback, setFeedback] = useState<
    EntryFeedback & { tripId: number }
  >();
  const pending = state?.tripId === tripId ? state : undefined;
  const inFlight = useRef(false);

  useEffect(() => {
    if (feedback?.kind !== "timing") return;
    const timer = window.setTimeout(() => {
      setFeedback((current) => (current === feedback ? undefined : current));
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const discardRejection: ItineraryTimingEditing["discardRejection"] = (
    entryId,
    kind
  ) => {
    setRejections((current) =>
      current.filter(
        (item) => item.entryId !== entryId || editKind(item.edit) !== kind
      )
    );
  };
  const rememberRejection = (rejection: RejectedEdit): void => {
    setRejections((current) => [...current, rejection]);
  };
  const setClockInput: ItineraryTimingEditing["setClockInput"] = (
    entryId,
    field,
    value
  ) => {
    const key = editKey(entryId, field);
    if (value === undefined) clockInputs.current.delete(key);
    else {
      clockInputs.current.set(key, value);
      setFeedback((current) =>
        current?.kind === "timing" ? undefined : current
      );
    }
    setHasClockInputs(clockInputs.current.size > 0);
  };

  const reload = async (
    edit: PendingEdit,
    recovery: ReloadOutcome,
    previousEntry?: ItineraryEntry
  ): Promise<void> => {
    setState({ ...edit, activity: "loading" });
    const saved = await refresh();
    if (saved) {
      setState(undefined);
      const applied = recovery === "refresh" || editIsReflected(saved, edit);
      if (!applied) {
        rememberRejection({
          ...edit,
          inspected: true,
          message:
            "Compare this entry change with the saved itinerary before trying again."
        });
      }
      if (edit.onReload) {
        edit.onReload(saved, recovery, applied);
      } else if (edit.entryId !== undefined) {
        const { tripId, entryId } = edit;
        if (recovery === "unconfirmed" || "action" in edit.edit) {
          setFeedback({
            tripId,
            entryId,
            kind: "message",
            text:
              recovery === "unconfirmed"
                ? "Saved entry reloaded. Inspect the entry before editing again."
                : "Itinerary entry updated."
          });
        } else if (previousEntry) {
          const savedEntry = locateEntry(saved, entryId)?.entry;
          if (savedEntry) {
            setFeedback({
              tripId,
              entryId,
              kind: "timing",
              text: describeSavedTiming(edit.edit, previousEntry, savedEntry)
            });
          }
        }
      }
    } else {
      setState({ ...edit, activity: undefined, recovery });
    }
  };

  const submit = async (
    proposal: EditTarget,
    onReload?: PendingEdit["onReload"],
    previousEntry?: ItineraryEntry
  ): Promise<EntryEditError | undefined> => {
    if (tripId === undefined || inFlight.current || pending) {
      return new EntryEditError(
        "Wait for the pending itinerary change before editing again.",
        false
      );
    }
    const release = workspace.beginWrite();
    if (!release) {
      return new EntryEditError(
        "Wait for the pending planning change before editing again.",
        false
      );
    }
    const target = { ...proposal, tripId, onReload };
    inFlight.current = true;
    setState({ ...target, activity: "saving" });
    setFeedback(undefined);
    discardRejection(proposal.entryId, editKind(proposal.edit));
    if (proposal.entryId !== undefined) {
      const clock = clockEditInput(proposal.edit);
      if (clock) setClockInput(proposal.entryId, clock.field);
    }
    try {
      try {
        const committed = await saveWithZoneReview((review) => {
          if (proposal.entryId !== undefined)
            return saveEntryEdit(
              tripId,
              proposal.entryId,
              proposal.edit,
              review
            );
          if (proposal.edit.action === "initial-zone")
            return saveItineraryInitialZone(
              tripId,
              proposal.edit.timeZone,
              review
            );
          if (proposal.edit.action === "visit-duration") {
            const { attractionId, duration } = proposal.edit;
            return savePlanningChange(
              tripId,
              { type: "visit-time", attractionId, visitDuration: duration },
              AbortSignal.timeout(PLANNING_REQUEST_TIMEOUT_MS),
              review
            );
          }
          if (
            proposal.edit.action === "add-stay" ||
            proposal.edit.action === "edit-stay"
          )
            return saveStay(tripId, proposal.edit, review);
          return saveItemAddition(tripId, proposal.edit.request, review);
        }, workspace.reviewZone);
        if (!committed) {
          setState(undefined);
          return;
        }
      } catch (error) {
        if (error instanceof PlanningSaveError && !error.unconfirmed) {
          setState(undefined);
          rememberRejection({ ...target, message: error.message });
          return error instanceof EntryEditError
            ? error
            : new EntryEditError(error.message, false);
        }
        setState({ ...target, recovery: "unconfirmed" });
        return;
      }
      await reload(target, "refresh", previousEntry);
    } finally {
      inFlight.current = false;
      release();
    }
  };

  const inspect = async (): Promise<void> => {
    if (!pending?.recovery || inFlight.current) return;
    inFlight.current = true;
    try {
      await reload(pending, pending.recovery);
    } finally {
      inFlight.current = false;
    }
  };

  return {
    pending,
    rejections,
    feedback: feedback?.tripId === tripId ? feedback : undefined,
    hasClockInputs,
    getClockInput: (entryId, field) =>
      clockInputs.current.get(editKey(entryId, field)),
    setClockInput,
    save: (entryId, edit, onReload) => submit({ entryId, edit }, onReload),
    saveTiming: (entry, edit) =>
      submit({ entryId: entry.entryId, edit }, undefined, entry),
    addItem: (edit, onReload) => submit({ edit }, onReload),
    saveStay: (edit, onReload) => submit({ edit }, onReload),
    correctInitialZone: (timeZone, onReload) =>
      submit({ edit: { action: "initial-zone", timeZone } }, onReload),
    saveVisitDuration: (attractionId, duration, onReload) =>
      submit(
        { edit: { action: "visit-duration", attractionId, duration } },
        onReload
      ),
    inspect,
    discardRejection,
    discardDrafts: () => {
      setRejections([]);
      clockInputs.current.clear();
      setHasClockInputs(false);
    }
  };
}
