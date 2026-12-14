import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  Text
} from "@fluentui/react-components";
import { useId, useRef, useState, type ReactElement } from "react";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import type { ZoneReviewAction } from "./infra/PlanningApi";
import { ItineraryTimeZoneInput } from "./ItineraryEntryDraft";
import { clockOffset, localClock } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import { TransfersToRemoveList } from "./ItineraryTransfer";
import type { ItineraryTimingEditing } from "./useItineraryTimingEdit";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Preview = Extract<ZoneReviewAction, { kind: "preview" }>["preview"];
type Change = NonNullable<Preview["entries"]>[number];

const endpoint = (iso: string, zone: string): string =>
  `${formatItineraryDate(iso.slice(0, 10))} ${localClock(iso)} ${zone} (UTC${clockOffset(iso) === "Z" ? "+00:00" : clockOffset(iso)})`;

function Interval({ timing }: { timing: Change["before"] }): ReactElement {
  return timing?.start && timing.end && timing.zone ? (
    <Text>
      {endpoint(timing.start, timing.zone)} to{" "}
      {endpoint(timing.end, timing.destinationZone ?? timing.zone)}
      {timing.destinationZone === timing.zone ? " (chosen arrival zone)" : ""}
    </Text>
  ) : (
    <Text>Not on the itinerary</Text>
  );
}

function TransferInterval({
  transfer
}: {
  transfer: Change["beforeTransfer"];
}): ReactElement {
  return (
    <Text>
      {transfer?.start && transfer.end && transfer.zone
        ? `Transfer: ${endpoint(transfer.start, transfer.zone)} to ${endpoint(transfer.end, transfer.destinationZone ?? transfer.zone)}`
        : "No transfer"}
    </Text>
  );
}

export function PlanChanges({ entries }: { entries?: Change[] }): ReactElement {
  return (
    <ul>
      {entries?.map((change) => (
        <li key={change.entryId ?? change.name}>
          <Text weight="semibold">{change.name}</Text>
          <div>
            Before: <Interval timing={change.before} />
          </div>
          {change.beforeTransfer && (
            <div>
              <TransferInterval transfer={change.beforeTransfer} />
            </div>
          )}
          <div>
            After: <Interval timing={change.after} />
          </div>
          {(change.beforeTransfer || change.afterTransfer) && (
            <div>
              <TransferInterval transfer={change.afterTransfer} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function StayReviewDialog({
  preview,
  decide
}: {
  preview: Extract<ZoneReviewAction, { kind: "stay" }>["preview"];
  decide: (decision?: string) => void;
}): ReactElement {
  const removing = preview.action === "REMOVE";
  const notes = [
    { label: "Stay note", note: preview.removedNotes?.stay },
    { label: "Check-in entry note", note: preview.removedNotes?.checkIn },
    { label: "Check-out entry note", note: preview.removedNotes?.checkOut }
  ].filter(({ note }) => note);
  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && decide()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {removing
              ? `Remove stay at ${preview.name}?`
              : "Review stay changes"}
          </DialogTitle>
          <DialogContent>
            <Text block>
              {removing
                ? "Both check-in and check-out will be removed."
                : `${preview.name}: ${preview.nights} ${preview.nights === 1 ? "night" : "nights"} from ${formatItineraryDate(preview.arrivalDate)}.`}{" "}
              This does not change your booking.
            </Text>
            {notes.length > 0 && (
              <>
                <p>These notes will be deleted:</p>
                <ul>
                  {notes.map(({ label, note }) => (
                    <li key={label}>
                      {label}: {note}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(preview.transfersToRemove.length > 0 ||
              !!preview.boundaryTransfersToRemove?.length) && (
              <>
                <p>These transfers will be removed:</p>
                <TransfersToRemoveList
                  transfers={preview.transfersToRemove}
                  boundaryTransfers={preview.boundaryTransfersToRemove}
                />
              </>
            )}
            <PlanChanges entries={preview.entries} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => decide()}>Cancel</Button>
            <Button
              appearance="primary"
              onClick={() => decide(preview.approval)}
            >
              {removing ? "Remove stay" : "Confirm changes"}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function ItineraryZoneReviewDialog({
  action,
  decide
}: {
  action: ZoneReviewAction;
  decide: (decision?: string) => void;
}): ReactElement {
  if (action.kind === "stay")
    return <StayReviewDialog preview={action.preview} decide={decide} />;
  if (action.kind === "alternative") {
    const { name, timing, transfersToRemove } = action.preview;
    return (
      <Dialog open onOpenChange={(_event, { open }) => !open && decide()}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Add alternative path?</DialogTitle>
            <DialogContent>
              <Text block>
                {name}: {localClock(timing.start)} to {localClock(timing.end)}.
                Take this alternative instead of the overlapping main-path
                activities.
              </Text>
              {transfersToRemove.length > 0 && (
                <>
                  <p>These transfers will be removed:</p>
                  <TransfersToRemoveList transfers={transfersToRemove} />
                </>
              )}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => decide()}>Cancel</Button>
              <Button
                appearance="primary"
                onClick={() => decide("create-alternative")}
              >
                Add alternative
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    );
  }
  const preview = action.kind !== "choice" ? action.preview : undefined;
  const choices = action.kind === "choice" ? action.choices : undefined;
  const differentPositions =
    new Set(choices?.options?.map(({ zone }) => zone)).size > 1;
  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && decide()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Map the days</DialogTitle>
          <DialogContent>
            {preview && (
              <>
                {action.kind === "blocked" ? (
                  <MessageBar intent="error">
                    <MessageBarBody>
                      {action.message} No changes were saved.
                    </MessageBarBody>
                  </MessageBar>
                ) : (
                  <Text>
                    Review the zones and clocks before saving this change.
                  </Text>
                )}
                {preview.previousInitialZone !== preview.initialZone && (
                  <p>
                    Initial time zone:{" "}
                    {preview.previousInitialZone ?? "Not chosen"} to{" "}
                    {preview.initialZone}
                  </p>
                )}
                <PlanChanges entries={preview.entries} />
              </>
            )}
            {choices && (
              <>
                <Text>
                  {differentPositions
                    ? `This local time fits in more than one place. Choose where ${choices.name ?? "the entry"} belongs.`
                    : `The clock for ${choices.name ?? "this entry"} occurs twice. Choose its UTC offset.`}
                </Text>
                <ul>
                  {choices.options?.map(({ offset, zone }, index) => (
                    <li key={`${zone}-${offset}`}>
                      <Button disabled={!offset} onClick={() => decide(offset)}>
                        {differentPositions && choices.options?.length === 2
                          ? index === 0
                            ? "Before the journey: "
                            : "After arrival: "
                          : differentPositions
                            ? `Position ${index + 1}: `
                            : ""}
                        {zone} (UTC{offset === "Z" ? "+00:00" : offset})
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => decide()}>Cancel</Button>
            {action.kind === "preview" && preview && (
              <Button
                appearance="primary"
                disabled={!preview.approval}
                onClick={() => decide(preview.approval)}
              >
                Confirm changes
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function InitialZoneEditor({
  editing,
  savedZone,
  onClose
}: {
  editing: ItineraryTimingEditing;
  savedZone?: string;
  onClose: () => void;
}): ReactElement {
  const [value, setValue] = useState(savedZone ?? "");
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const zone = value.trim();
  const pending =
    editing.pending?.edit &&
    "action" in editing.pending.edit &&
    editing.pending.edit.action === "initial-zone"
      ? editing.pending
      : undefined;
  const error = editing.rejections.find(
    ({ edit }) => "action" in edit && edit.action === "initial-zone"
  );
  const canClose = !pending?.activity && pending?.recovery !== "unconfirmed";
  const close = (): void => {
    editing.discardRejection(undefined, "initial-zone");
    onClose();
  };
  usePlanningDraft(true, close);
  useSaveShortcut(() => form.current?.requestSubmit(), !pending);
  return (
    <Dialog
      open
      onOpenChange={(_event, { open }) => !open && canClose && close()}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Initial itinerary time zone</DialogTitle>
          <DialogContent>
            <form
              ref={form}
              id={formId}
              onSubmit={(event) => {
                event.preventDefault();
                if (!zone || zone === savedZone || pending) return;
                void editing.correctInitialZone(
                  zone,
                  (_saved, _outcome, applied) => {
                    if (applied) close();
                  }
                );
              }}
            >
              <ItineraryTimeZoneInput
                label="Initial time zone"
                hint="Entries inherit this zone until the first journey with a destination zone."
                value={value}
                disabled={!!pending}
                onChange={(changed) => {
                  setValue(changed);
                  editing.discardRejection(undefined, "initial-zone");
                }}
              />
            </form>
            {error && (
              <MessageBar intent="error">
                <MessageBarBody>{error.message}</MessageBarBody>
              </MessageBar>
            )}
            {pending?.recovery && (
              <MessageBar intent="warning">
                <MessageBarBody>
                  Inspect the saved itinerary before making another change.
                </MessageBarBody>
              </MessageBar>
            )}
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
                disabled={!zone || zone === savedZone || !!pending}
              >
                Review zone
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
