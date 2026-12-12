import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Select,
  Textarea
} from "@fluentui/react-components";
import { useId, useRef, useState, type ReactElement } from "react";
import type {
  GetItineraryResponse,
  ItineraryStayFields,
  UpdateItineraryStayRequest
} from "../../clients/manager";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import type { StayEdit } from "./infra/ItinerarySchedulingApi";
import { ItineraryTimeZoneInput } from "./ItineraryEntryDraft";
import { useItineraryDialogStyles } from "./ItineraryItemDialog";
import { isLocalClock, localClock } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import {
  entryPositionLabel,
  isStayEndpoint,
  stayEndpoints,
  type StayEndpoint,
  type ItineraryEntry
} from "./itineraryEntries";
import {
  editKind,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Day = GetItineraryResponse["days"][number];
type End = "checkIn" | "checkOut";

export type StayChoice = { trigger: HTMLButtonElement | null } & (
  | {
      action: "add-stay";
      date: string;
      beforeEntryId?: number;
      alternativeId?: number;
    }
  | {
      action: "edit-stay";
      checkIn: StayEndpoint;
      checkOut: StayEndpoint;
    }
);

function PositionField({
  label,
  entries,
  value,
  onChange,
  disabled
}: {
  label: string;
  entries: readonly ItineraryEntry[];
  value?: number;
  onChange: (beforeEntryId?: number) => void;
  disabled: boolean;
}): ReactElement {
  return (
    <Field label={label}>
      <Select
        value={value ?? ""}
        disabled={disabled}
        onChange={(_event, { value }) =>
          onChange(value ? Number(value) : undefined)
        }
      >
        {entries.map((entry) => (
          <option key={entry.entryId} value={entry.entryId}>
            Before {entryPositionLabel(entry)}
          </option>
        ))}
        <option value="">End of day</option>
      </Select>
    </Field>
  );
}

export function ItineraryStayDialog({
  choice,
  days,
  timeZone,
  blocked,
  editing,
  onClose,
  onSaved
}: {
  choice: StayChoice;
  days: Day[];
  timeZone?: string;
  blocked: boolean;
  editing: ItineraryTimingEditing;
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const classes = useItineraryDialogStyles();
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const existing = choice.action === "edit-stay" ? choice : undefined;
  const stay = existing?.checkIn.stay;
  const [values, setValues] = useState({
    name: existing?.checkIn.name ?? "",
    arrivalDate:
      choice.action === "add-stay"
        ? choice.date
        : choice.checkIn.stay.arrivalDate,
    nights: String(stay?.nights ?? 1),
    checkInFrom: stay?.checkInFrom ?? "",
    checkOutBy: stay?.checkOutBy ?? "",
    note: stay?.note ?? "",
    checkInNote: existing?.checkIn.note ?? "",
    checkOutNote: existing?.checkOut.note ?? "",
    checkInStart: "",
    checkOutStart: "",
    zone: ""
  });
  const [positions, setPositions] = useState<
    Partial<Record<End, { date: string; beforeEntryId?: number }>>
  >(
    choice.action === "add-stay"
      ? { checkIn: { date: choice.date, beforeEntryId: choice.beforeEntryId } }
      : {}
  );
  const pending =
    editing.pending && editKind(editing.pending.edit) === choice.action
      ? editing.pending
      : undefined;
  const rejection = editing.rejections.find(
    ({ edit }) => editKind(edit) === choice.action
  );
  const disabled = blocked || !!pending;
  const canClose = !pending?.activity && pending?.recovery !== "unconfirmed";
  const change = (field: keyof typeof values, value: string): void => {
    setValues((current) => ({ ...current, [field]: value }));
    editing.discardRejection(undefined, choice.action);
  };
  const close = (): void => {
    if (!canClose) return;
    editing.discardRejection(undefined, choice.action);
    onClose();
  };
  usePlanningDraft(true, close);
  useSaveShortcut(() => form.current?.requestSubmit(), !disabled);

  const arrivalIndex = days.findIndex(
    ({ date }) => date === values.arrivalDate
  );
  const nights = Number(values.nights);
  const validNights = /^[0-9]+$/.test(values.nights) && nights > 0;
  const checkInDay = days[arrivalIndex];
  const checkOutDay =
    arrivalIndex >= 0 && validNights ? days[arrivalIndex + nights] : undefined;
  const tooManyNights = arrivalIndex >= 0 && validNights && !checkOutDay;
  const checkInAlternative =
    choice.action === "add-stay" && checkInDay?.date === choice.date
      ? choice.alternativeId
      : checkInDay?.date === existing?.checkIn.timing.start.slice(0, 10)
        ? existing?.checkIn.alternativeId
        : undefined;
  const checkOutAlternative =
    checkOutDay?.date === existing?.checkOut.timing.start.slice(0, 10)
      ? existing?.checkOut.alternativeId
      : undefined;
  const otherEntries = (day?: Day, alternativeId?: number): ItineraryEntry[] =>
    day?.entries.filter(
      (entry) =>
        entry.alternativeId === alternativeId &&
        (!isStayEndpoint(entry) || entry.stay.stayId !== stay?.stayId)
    ) ?? [];
  const checkInEntries = otherEntries(checkInDay, checkInAlternative);
  const checkOutEntries = otherEntries(checkOutDay, checkOutAlternative);
  const needsCheckInStart =
    !existing && !!checkInDay && checkInEntries.length === 0;
  const needsCheckOutStart =
    !existing && !!checkOutDay && checkOutEntries.length === 0;
  const needsZone = !existing && !timeZone;
  const name = values.name.trim();
  const zone = values.zone.trim();
  const notesFit = [values.note, values.checkInNote, values.checkOutNote].every(
    (note) => note.length <= 512
  );
  const ready =
    !disabled &&
    name.length > 0 &&
    name.length <= 255 &&
    notesFit &&
    !!checkInDay &&
    !!checkOutDay &&
    (!values.checkInFrom || isLocalClock(values.checkInFrom)) &&
    (!values.checkOutBy || isLocalClock(values.checkOutBy)) &&
    (!needsCheckInStart || isLocalClock(values.checkInStart)) &&
    (!needsCheckOutStart || isLocalClock(values.checkOutStart)) &&
    (!needsZone || !!zone);

  const before = (
    end: End,
    day: Day,
    entries: readonly ItineraryEntry[]
  ): number | undefined =>
    positions[end]?.date === day.date
      ? positions[end]?.beforeEntryId
      : end === "checkOut"
        ? entries[0]?.entryId
        : undefined;
  const movePosition = (
    end: End,
    endpoint: StayEndpoint,
    day: Day,
    entries: ItineraryEntry[]
  ): UpdateItineraryStayRequest["checkInPosition"] =>
    endpoint.timing.start.startsWith(`${day.date}T`) ||
    endpoint.fixedStart ||
    entries.length === 0
      ? undefined
      : { beforeEntryId: before(end, day, entries) };

  const submit = (): void => {
    if (!ready || !checkInDay || !checkOutDay) return;
    const fields: ItineraryStayFields = {
      name,
      arrivalDate: checkInDay.date,
      nights,
      checkInFrom: values.checkInFrom || undefined,
      checkOutBy: values.checkOutBy || undefined,
      note: values.note || undefined
    };
    const edit: StayEdit = existing
      ? {
          action: "edit-stay",
          stayId: existing.checkIn.stay.stayId,
          request: {
            stay: fields,
            checkInPosition: movePosition(
              "checkIn",
              existing.checkIn,
              checkInDay,
              checkInEntries
            ),
            checkOutPosition: movePosition(
              "checkOut",
              existing.checkOut,
              checkOutDay,
              checkOutEntries
            ),
            checkInNote: values.checkInNote || undefined,
            checkOutNote: values.checkOutNote || undefined
          }
        }
      : {
          action: "add-stay",
          previousStayIds: new Set(
            days
              .flatMap(({ entries }) => entries)
              .filter(isStayEndpoint)
              .map(({ stay }) => stay.stayId)
          ),
          request: {
            stay: fields,
            alternativeId: checkInAlternative,
            beforeEntryId: before("checkIn", checkInDay, checkInEntries),
            checkInStart: needsCheckInStart ? values.checkInStart : undefined,
            checkOutStart: needsCheckOutStart
              ? values.checkOutStart
              : undefined,
            timeZone: needsZone ? zone : undefined
          }
        };
    void editing.saveStay(edit, (saved, outcome, applied) => {
      if (!applied) return;
      if (
        edit.action === "edit-stay" &&
        !stayEndpoints(saved.days, edit.stayId)
      ) {
        onSaved(
          "Saved itinerary reloaded. This stay is no longer in the itinerary."
        );
        return;
      }
      onSaved(
        outcome === "unconfirmed"
          ? `Saved itinerary reloaded. ${name} is in the itinerary.`
          : existing
            ? `${name} updated.`
            : `${name} added to the itinerary.`
      );
    });
  };

  const positionField = (
    end: End,
    day: Day | undefined,
    entries: ItineraryEntry[]
  ): ReactElement | undefined => {
    if (!day) return;
    const label = end === "checkIn" ? "Check-in" : "Check-out";
    const saved = existing?.[end];
    if (saved?.timing.start.startsWith(`${day.date}T`)) return;
    if (saved && (saved.fixedStart || entries.length === 0)) {
      return (
        <Caption1>
          {label} keeps its {saved.fixedStart ? "fixed " : ""}
          {localClock(saved.timing.start)} start.
        </Caption1>
      );
    }
    if (entries.length === 0) return;
    if (!existing && end === "checkOut")
      return <Caption1>Check-out goes before the first entry.</Caption1>;
    return (
      <PositionField
        label={`${label} position`}
        entries={entries}
        value={before(end, day, entries)}
        onChange={(beforeEntryId) => {
          setPositions((current) => ({
            ...current,
            [end]: { date: day.date, beforeEntryId }
          }));
          editing.discardRejection(undefined, choice.action);
        }}
        disabled={disabled}
      />
    );
  };
  const clockField = (
    label: string,
    field: "checkInStart" | "checkOutStart" | "checkInFrom" | "checkOutBy",
    required = false
  ): ReactElement => (
    <Field label={label} required={required}>
      <Input
        type="time"
        step={1}
        value={values[field]}
        disabled={disabled}
        onChange={(_event, { value }) => change(field, value)}
      />
    </Field>
  );
  const noteField = (
    label: string,
    field: "note" | "checkInNote" | "checkOutNote"
  ): ReactElement => (
    <Field
      label={label}
      validationMessage={
        values[field].length > 512 ? "Use at most 512 characters." : undefined
      }
    >
      <Textarea
        value={values[field]}
        disabled={disabled}
        onChange={(_event, { value }) => change(field, value)}
      />
    </Field>
  );

  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && close()}>
      <DialogSurface className={classes.surface}>
        <DialogBody>
          <DialogTitle>{existing ? "Edit stay" : "Add stay"}</DialogTitle>
          <DialogContent>
            <form
              ref={form}
              id={formId}
              className={classes.form}
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <Field
                label="Stay name"
                required
                validationMessage={
                  name.length > 255 ? "Use at most 255 characters." : undefined
                }
              >
                <Input
                  value={values.name}
                  disabled={disabled}
                  onChange={(_event, { value }) => change("name", value)}
                />
              </Field>
              <div className={classes.pair}>
                <Field label="Arrival date" required>
                  <Input
                    type="date"
                    value={values.arrivalDate}
                    min={days[0]?.date}
                    max={days.at(-1)?.date}
                    disabled={disabled}
                    onChange={(_event, { value }) =>
                      change("arrivalDate", value)
                    }
                  />
                </Field>
                <Field
                  label="Nights"
                  required
                  validationMessage={
                    tooManyNights
                      ? "Check-out must fit within the trip."
                      : !validNights
                        ? "Enter a positive whole number of nights."
                        : undefined
                  }
                >
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={values.nights}
                    disabled={disabled}
                    onChange={(_event, { value }) => change("nights", value)}
                  />
                </Field>
              </div>
              {checkOutDay && (
                <Caption1>
                  Check-out date: {formatItineraryDate(checkOutDay.date)}
                </Caption1>
              )}
              {positionField("checkIn", checkInDay, checkInEntries)}
              {positionField("checkOut", checkOutDay, checkOutEntries)}
              {(needsCheckInStart || needsCheckOutStart) && (
                <div className={classes.pair}>
                  {needsCheckInStart &&
                    clockField("Check-in start", "checkInStart", true)}
                  {needsCheckOutStart &&
                    clockField("Check-out start", "checkOutStart", true)}
                </div>
              )}
              {needsZone && (
                <ItineraryTimeZoneInput
                  value={values.zone}
                  disabled={disabled}
                  onChange={(value) => change("zone", value)}
                />
              )}
              <div className={classes.pair}>
                {clockField("Check-in from", "checkInFrom")}
                {clockField("Check-out by", "checkOutBy")}
              </div>
              <Caption1>
                These times do not set your planned arrival or departure.
              </Caption1>
              {noteField("Stay note", "note")}
              {existing && (
                <>
                  {noteField("Check-in entry note", "checkInNote")}
                  {noteField("Check-out entry note", "checkOutNote")}
                </>
              )}
              {rejection && (
                <MessageBar intent="error">
                  <MessageBarBody>{rejection.message}</MessageBarBody>
                </MessageBar>
              )}
              {pending?.recovery && (
                <MessageBar intent="warning">
                  <MessageBarBody>
                    {pending.recovery === "unconfirmed"
                      ? "The save couldn't be confirmed. Inspect the saved itinerary before trying again."
                      : "The stay was saved, but the itinerary couldn't be refreshed."}
                  </MessageBarBody>
                </MessageBar>
              )}
            </form>
          </DialogContent>
          <DialogActions>
            <Button disabled={!canClose} onClick={close}>
              Cancel
            </Button>
            {pending?.recovery ? (
              <Button
                appearance="primary"
                disabled={!!pending.activity}
                onClick={() => void editing.inspect()}
              >
                Inspect saved itinerary
              </Button>
            ) : (
              <Button
                appearance="primary"
                type="submit"
                form={formId}
                disabled={!ready}
              >
                {existing ? "Save stay" : "Add stay"}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
