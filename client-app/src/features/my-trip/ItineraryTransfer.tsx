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
  Text,
  Textarea,
  useId
} from "@fluentui/react-components";
import {
  Add16Regular,
  Airplane20Regular,
  PersonWalking20Regular,
  VehicleBus20Regular,
  VehicleCableCar20Regular,
  VehicleCar20Regular,
  VehicleShip20Regular,
  VehicleSubway20Regular,
  VehicleSubwayClock20Regular,
  Warning16Regular
} from "@fluentui/react-icons";
import { useRef, useState, type ReactElement } from "react";
import type {
  ItineraryBoundaryRemovalResponse,
  ItineraryBoundaryTransferDto,
  ItineraryTransferDto,
  ItineraryTransferRemovalResponse,
  TransportRouteDto,
  UpdateItineraryBoundaryTransferRequest
} from "../../clients/manager";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import { useClasses } from "./Itinerary.styles";
import { ItineraryTimeZoneInput } from "./ItineraryEntryDraft";
import {
  boundaryTransfer,
  type BoundaryDirection,
  type ItineraryAlternative,
  type ItineraryEntry
} from "./itineraryEntries";
import {
  editKind,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";

type Mode = ItineraryTransferDto["mode"];
type TransportMode = TransportRouteDto["mode"];

export const transportModes = {
  METRO: { label: "Metro", Icon: VehicleSubwayClock20Regular },
  BUS: { label: "Bus", Icon: VehicleBus20Regular },
  TRAM: { label: "Tram", Icon: VehicleCableCar20Regular },
  TRAIN: { label: "Train", Icon: VehicleSubway20Regular },
  CAR: { label: "Car", Icon: VehicleCar20Regular },
  BOAT: { label: "Boat", Icon: VehicleShip20Regular },
  FLIGHT: { label: "Flight", Icon: Airplane20Regular }
} satisfies Record<
  TransportMode,
  { label: string; Icon: typeof PersonWalking20Regular }
>;

export const isTransportMode = (value: string): value is TransportMode =>
  Object.hasOwn(transportModes, value);

const modes = {
  WALKING: { label: "Walking", Icon: PersonWalking20Regular },
  ...transportModes
};

const isMode = (value: string): value is Mode => Object.hasOwn(modes, value);

export const permitsDestinationZone = (mode?: Mode): boolean =>
  mode !== undefined &&
  mode !== "WALKING" &&
  mode !== "METRO" &&
  mode !== "TRAM";

const transferLabel = ({
  mode,
  minutes,
  destinationZone,
  distanceKm
}: Pick<ItineraryTransferDto, "mode" | "minutes" | "destinationZone"> &
  Pick<ItineraryBoundaryTransferDto, "distanceKm">): string =>
  `${modes[mode].label} · ${minutes}m${distanceKm === undefined ? "" : ` · ${distanceKm} km`}${destinationZone ? ` · ${destinationZone}` : ""}`;

const boundaryLabel = (direction: BoundaryDirection): string =>
  direction === "INCOMING" ? "Incoming transfer" : "Outgoing transfer";

type BoundaryTarget = {
  alternative: ItineraryAlternative;
  direction: BoundaryDirection;
  endpoint: ItineraryEntry;
};

export type TransferTarget =
  { from: ItineraryEntry; to: ItineraryEntry } | BoundaryTarget;

export const transferEndpoint = (target: TransferTarget): ItineraryEntry =>
  "from" in target ? target.from : target.endpoint;

export const transferEditKind = (
  target: TransferTarget
): "transfer" | "alternative-transfer" =>
  "from" in target ? "transfer" : "alternative-transfer";

const boundaryTitle = ({ direction, endpoint }: BoundaryTarget): string =>
  `${boundaryLabel(direction)} ${direction === "INCOMING" ? "before" : "after"} ${endpoint.name}`;

export function BoundaryTransferLine({
  target,
  blocked,
  onEdit
}: {
  target: BoundaryTarget;
  blocked: boolean;
  onEdit: (trigger: HTMLButtonElement) => void;
}): ReactElement {
  const classes = useClasses();
  const transfer = boundaryTransfer(target.alternative, target.direction);
  const Icon = transfer ? modes[transfer.mode].Icon : Add16Regular;
  const title = boundaryTitle(target);
  const label = boundaryLabel(target.direction).toLowerCase();
  return (
    <Button
      appearance="subtle"
      size="small"
      className={classes.transferLine}
      icon={<Icon />}
      aria-haspopup="dialog"
      aria-label={`${transfer ? "Edit" : "Add"} ${title[0].toLowerCase()}${title.slice(1)}`}
      aria-description={transfer ? transferLabel(transfer) : undefined}
      disabledFocusable={blocked}
      onClick={({ currentTarget }) => onEdit(currentTarget)}
    >
      {transfer ? transferLabel(transfer) : `Add ${label}`}
    </Button>
  );
}

export function transfersForEntryRemoval(
  entries: ItineraryEntry[],
  index: number
): ItineraryTransferRemovalResponse[] {
  const fromAndTo = [
    [entries[index - 1], entries[index]],
    [entries[index], entries[index + 1]]
  ];
  return fromAndTo.flatMap(([from, to]) => {
    const removal = transferBetweenEntries(from, to);
    return removal ? [removal] : [];
  });
}

export function transferBetweenEntries(
  from?: ItineraryEntry,
  to?: ItineraryEntry
): ItineraryTransferRemovalResponse | undefined {
  const transfer = from?.outgoingTransfer;
  return transfer && to && transfer.toEntryId === to.entryId
    ? { transfer, fromName: from.name, toName: to.name }
    : undefined;
}

export function TransferLine({
  from,
  to,
  blocked,
  onEdit
}: {
  from: ItineraryEntry;
  to: ItineraryEntry;
  blocked: boolean;
  onEdit: (trigger: HTMLButtonElement) => void;
}): ReactElement {
  const classes = useClasses();
  const transfer = from.outgoingTransfer;
  const Icon = transfer ? modes[transfer.mode].Icon : Warning16Regular;
  return (
    <Button
      appearance="subtle"
      size="small"
      className={classes.transferLine}
      icon={<Icon />}
      aria-haspopup="dialog"
      aria-label={`${transfer ? "Edit" : "Add"} transfer from ${from.name} to ${to.name}`}
      aria-description={transfer ? transferLabel(transfer) : undefined}
      disabledFocusable={blocked}
      onClick={({ currentTarget }) => onEdit(currentTarget)}
    >
      {transfer ? transferLabel(transfer) : "Missing transfer"}
    </Button>
  );
}

export function TransferEditor({
  target,
  editing,
  onClose,
  onSaved
}: {
  target: TransferTarget;
  editing: ItineraryTimingEditing;
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const classes = useClasses();
  const boundary = "alternative" in target ? target : undefined;
  const endpoint = transferEndpoint(target);
  const title =
    "from" in target
      ? `Transfer from ${target.from.name} to ${target.to.name}`
      : boundaryTitle(target);
  const existing =
    "from" in target
      ? target.from.outgoingTransfer
      : boundaryTransfer(target.alternative, target.direction);
  const [mode, setMode] = useState<Mode | undefined>(existing?.mode);
  const [minutes, setMinutes] = useState(existing?.minutes.toString() ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [distance, setDistance] = useState(
    boundary
      ? (boundaryTransfer(
          boundary.alternative,
          boundary.direction
        )?.distanceKm?.toString() ?? "")
      : ""
  );
  const [destinationZone, setDestinationZone] = useState(
    "from" in target
      ? (target.from.outgoingTransfer?.destinationZone ?? "")
      : ""
  );
  const formId = useId("transfer-form");
  const form = useRef<HTMLFormElement>(null);
  const { pending, rejections } = editing;
  const canClose = !pending?.activity && pending?.recovery !== "unconfirmed";
  const [saveError, setSaveError] = useState<string>();
  const message =
    rejections.find(
      ({ entryId, edit }) =>
        entryId === endpoint.entryId &&
        editKind(edit) === transferEditKind(target)
    )?.message ?? saveError;
  const minutesValid =
    /^\d+$/.test(minutes) && Number(minutes) <= 2_147_483_647;
  const distanceValid = !distance || /^\d{1,9}(\.\d{1,3})?$/.test(distance);
  const valid = !!mode && minutesValid && note.length <= 512 && distanceValid;
  const canChooseDestination =
    !boundary &&
    endpoint.alternativeId === undefined &&
    permitsDestinationZone(mode) &&
    minutesValid &&
    Number(minutes) > 0;
  useSaveShortcut(() => form.current?.requestSubmit(), !pending);

  const save = (transfer?: UpdateItineraryBoundaryTransferRequest): void => {
    setSaveError(undefined);
    void editing
      .save(
        endpoint.entryId,
        "from" in target
          ? {
              action: "transfer",
              toEntryId: target.to.entryId,
              transfer: transfer && {
                mode: transfer.mode,
                minutes: transfer.minutes,
                note: transfer.note,
                destinationZone: canChooseDestination
                  ? destinationZone.trim() || undefined
                  : undefined
              }
            }
          : {
              action: "alternative-transfer",
              alternativeId: target.alternative.alternativeId,
              direction: target.direction,
              transfer
            },
        (_saved, _recovery, applied) => {
          if (!applied) return;
          onSaved(`${title} ${transfer ? "saved" : "removed"}.`);
          onClose();
        }
      )
      .then((error) => setSaveError(error?.message));
  };

  return (
    <Dialog
      open
      onOpenChange={(_event, { open }) => !open && canClose && onClose()}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            <form
              ref={form}
              id={formId}
              className={classes.noteForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!valid || !mode || pending) return;
                save({
                  mode,
                  minutes: Number(minutes),
                  note: note || undefined,
                  distanceKm:
                    boundary && distance ? Number(distance) : undefined
                });
              }}
            >
              <Field label="Mode" required>
                <Select
                  value={mode ?? ""}
                  disabled={!!pending}
                  onChange={(_event, { value }) =>
                    setMode(isMode(value) ? value : undefined)
                  }
                >
                  <option value="">Choose a mode</option>
                  {Object.entries(modes).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Minutes"
                required
                validationMessage={
                  minutes && !minutesValid
                    ? "Enter non-negative whole minutes."
                    : undefined
                }
              >
                <Input
                  inputMode="numeric"
                  value={minutes}
                  disabled={!!pending}
                  onChange={(_event, { value }) => setMinutes(value)}
                />
              </Field>
              {boundary && (
                <Field
                  label="Distance (km)"
                  validationMessage={
                    !distanceValid
                      ? "Enter a non-negative distance with up to three decimal places."
                      : undefined
                  }
                >
                  <Input
                    inputMode="decimal"
                    value={distance}
                    disabled={!!pending}
                    onChange={(_event, { value }) => setDistance(value)}
                  />
                </Field>
              )}
              {canChooseDestination && (
                <ItineraryTimeZoneInput
                  label="Destination time zone"
                  hint="Optional. Leave empty to keep the current zone."
                  value={destinationZone}
                  disabled={!!pending}
                  onChange={setDestinationZone}
                />
              )}
              <Field
                label="Transfer note"
                validationMessage={
                  note.length > 512
                    ? "A transfer note may not exceed 512 characters."
                    : undefined
                }
              >
                <Textarea
                  value={note}
                  disabled={!!pending}
                  resize="vertical"
                  onChange={(_event, { value }) => setNote(value)}
                />
              </Field>
            </form>
            {pending?.recovery && (
              <MessageBar intent="warning">
                <MessageBarBody>
                  {pending.recovery === "unconfirmed"
                    ? "The transfer save couldn't be confirmed. Inspect the saved itinerary before trying again."
                    : "The transfer was saved, but the itinerary couldn't be refreshed."}
                </MessageBarBody>
              </MessageBar>
            )}
            {message && (
              <MessageBar intent="error">
                <MessageBarBody>{message}</MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={!canClose}>
              {pending?.recovery === "refresh" ? "Close" : "Cancel"}
            </Button>
            {existing && !pending && (
              <Button onClick={() => save()}>Remove transfer</Button>
            )}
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
                type="submit"
                form={formId}
                appearance="primary"
                disabled={!valid || !!pending}
              >
                {pending ? "Saving transfer..." : "Save transfer"}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function TransfersToRemoveList({
  transfers,
  boundaryTransfers = []
}: {
  transfers: ItineraryTransferRemovalResponse[];
  boundaryTransfers?: ItineraryBoundaryRemovalResponse["transfers"];
}): ReactElement {
  return (
    <ul aria-label="Transfers to remove">
      {transfers.map(({ fromName, toName, transfer }) => (
        <li key={`${transfer.fromEntryId}:${transfer.toEntryId}`}>
          <Text weight="semibold">{`${fromName} to ${toName}`}</Text>
          <Caption1 block>{transferLabel(transfer)}</Caption1>
          {transfer.note && <Caption1 block>{transfer.note}</Caption1>}
        </li>
      ))}
      {boundaryTransfers.map(({ alternativeId, direction, transfer }) => (
        <li key={`${alternativeId}:${direction}`}>
          <Text weight="semibold">{boundaryLabel(direction)}</Text>
          <Caption1 block>{transferLabel(transfer)}</Caption1>
          {transfer.note && <Caption1 block>{transfer.note}</Caption1>}
        </li>
      ))}
    </ul>
  );
}

export function TransfersToRemoveDialog({
  transfers,
  boundaryTransfers,
  scheduling,
  blocked,
  onCancel,
  onConfirm
}: {
  transfers: ItineraryTransferRemovalResponse[];
  boundaryTransfers?: ItineraryBoundaryRemovalResponse["transfers"];
  scheduling?: boolean;
  blocked: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  const removesTransfers = transfers.length > 0 || !!boundaryTransfers?.length;
  return (
    <Dialog
      open
      modalType="alert"
      onOpenChange={(_event, { open }) => !open && onCancel()}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {removesTransfers
              ? "Remove disconnected transfers?"
              : "Review the changed transfer consequences"}
          </DialogTitle>
          <DialogContent>
            {removesTransfers ? (
              <>
                <p>This change would remove the following transfers:</p>
                <TransfersToRemoveList
                  transfers={transfers}
                  boundaryTransfers={boundaryTransfers}
                />
              </>
            ) : (
              <p>No transfers would be removed now.</p>
            )}
            {scheduling && (
              <p>
                Your chosen start and the saved entry clocks will not change.
              </p>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={onCancel}>Cancel</Button>
            <Button appearance="primary" disabled={blocked} onClick={onConfirm}>
              {scheduling ? "Confirm and add to day" : "Confirm change"}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
