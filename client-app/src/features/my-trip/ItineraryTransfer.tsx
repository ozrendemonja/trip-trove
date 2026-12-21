import {
  Button,
  Caption1,
  Card,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Menu,
  MenuButton,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Text,
  Textarea,
  useId
} from "@fluentui/react-components";
import {
  Add16Regular,
  Airplane20Regular,
  ArrowDown16Regular,
  ArrowUp16Regular,
  Dismiss16Regular,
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
  ItineraryTransferStepDto,
  LocationResponse,
  TransportRouteDto
} from "../../clients/manager";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import { useClasses } from "./Itinerary.styles";
import { ItineraryTimeZoneInput } from "./ItineraryEntryDraft";
import { elapsedMinutes, readPlannedMinutes } from "./itineraryClocks";
import {
  boundaryTransfer,
  isAttractionEntry,
  transferSteps,
  type BoundaryDirection,
  type ItineraryAlternative,
  type ItineraryEntry
} from "./itineraryEntries";
import {
  editKind,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";

type Mode = ItineraryTransferStepDto["mode"];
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

const shortcutModes = ["WALKING", "BUS", "TRAM"] as const;
const moreModes = ["METRO", "CAR", "TRAIN", "BOAT", "FLIGHT"] as const;

export const permitsDestinationZone = (mode?: Mode): boolean =>
  mode !== undefined &&
  mode !== "WALKING" &&
  mode !== "METRO" &&
  mode !== "TRAM";

const stepLabel = ({
  mode,
  minutes,
  distanceKm
}: ItineraryTransferStepDto): string =>
  `${modes[mode].label} · ${minutes}m${distanceKm === undefined ? "" : ` · ${distanceKm} km`}`;

export const transferLabel = (
  transfer: ItineraryTransferDto | ItineraryBoundaryTransferDto
): string => {
  const label = transferSteps(transfer).map(stepLabel).join(" \u2192 ");
  return "steps" in transfer && transfer.destinationZone
    ? `${label} · ${transfer.destinationZone}`
    : label;
};

const boundaryLabel = (direction: BoundaryDirection): string =>
  direction === "INCOMING" ? "Incoming transfer" : "Outgoing transfer";

export type BoundaryTarget = {
  alternative: ItineraryAlternative;
  direction: BoundaryDirection;
  endpoint: ItineraryEntry;
  connectedEntry?: ItineraryEntry;
};

export type TransferTarget =
  { from: ItineraryEntry; to: ItineraryEntry } | BoundaryTarget;

const estimatedSpeedKmh: Partial<Record<Mode, number>> = {
  WALKING: 4.5,
  BUS: 15,
  TRAM: 20,
  METRO: 30,
  CAR: 25
};
type TransferTimes = Partial<Record<Mode, { minutes: string; hint?: string }>>;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

function attractionPin(
  entry: ItineraryEntry,
  locations: ReadonlyMap<number, LocationResponse>
): { latitude: number; longitude: number } | undefined {
  if (!isAttractionEntry(entry)) return;
  const { latitude, longitude } = locations.get(entry.attractionId) ?? {};
  if (
    typeof latitude === "number" &&
    Math.abs(latitude) <= 90 &&
    typeof longitude === "number" &&
    Math.abs(longitude) <= 180
  ) {
    return { latitude, longitude };
  }
}

function suggestedTransferTimes(
  target: TransferTarget,
  locations: ReadonlyMap<number, LocationResponse>
): TransferTimes {
  const pair =
    "from" in target
      ? target
      : target.connectedEntry &&
        (target.direction === "INCOMING"
          ? { from: target.connectedEntry, to: target.endpoint }
          : { from: target.endpoint, to: target.connectedEntry });
  if (!pair) return {};
  const { from, to } = pair;
  const start = attractionPin(from, locations);
  const end = attractionPin(to, locations);
  let kilometres: number | undefined;
  if (start && end) {
    const startLatitude = radians(start.latitude);
    const endLatitude = radians(end.latitude);
    const haversine =
      Math.sin((endLatitude - startLatitude) / 2) ** 2 +
      Math.cos(startLatitude) *
        Math.cos(endLatitude) *
        Math.sin(radians(end.longitude - start.longitude) / 2) ** 2;
    kilometres = 2 * 6_371 * Math.asin(Math.min(1, Math.sqrt(haversine)));
  }
  const gap = Math.floor(elapsedMinutes(from.timing.end, to.timing.start));
  const times: TransferTimes = {};
  for (const mode of [...shortcutModes, ...moreModes]) {
    const speed = estimatedSpeedKmh[mode];
    if (kilometres && speed) {
      times[mode] = {
        minutes: Math.ceil((kilometres * 60) / speed).toString(),
        hint: `Straight-line ${modes[mode].label.toLowerCase()} estimate at ${speed} km/h`
      };
    } else if (Number.isFinite(gap) && gap > 0) {
      times[mode] = { minutes: gap.toString(), hint: "Time between visits" };
    }
  }
  return times;
}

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
  const Icon = transfer ? modes[transfer.steps[0].mode].Icon : Warning16Regular;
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

type StepDraft = {
  id: number;
  mode: Mode;
  times: TransferTimes;
  distance: string;
};

const minutesOf = ({ mode, times }: StepDraft): string =>
  times[mode]?.minutes ?? "";
const validMinutes = (minutes: string): boolean =>
  /^\d+$/.test(minutes) && Number(minutes) <= 2_147_483_647;
const validDistance = (distance: string): boolean =>
  !distance || /^\d{1,9}(\.\d{1,3})?$/.test(distance);

function TransferStepFields({
  step,
  disabled,
  onChange
}: {
  step: StepDraft;
  disabled: boolean;
  onChange: (step: StepDraft) => void;
}): ReactElement {
  const classes = useClasses();
  const hintId = useId("transfer-hint");
  const { mode, times, distance } = step;
  const minutes = minutesOf(step);
  const hint = times[mode]?.hint;
  const timeLabel = (choice: Mode): string | undefined => {
    const value = readPlannedMinutes(times[choice]?.minutes ?? "", 0);
    return value === undefined ? undefined : `${value} min`;
  };
  const moreMode = moreModes.find((choice) => choice === mode);
  const MoreIcon = moreMode ? modes[moreMode].Icon : undefined;
  const chooseMode = (mode: Mode): void => onChange({ ...step, mode });
  return (
    <>
      <fieldset
        className={classes.transferModeField}
        aria-describedby={hint ? hintId : undefined}
      >
        <legend>
          <Text>Mode</Text>
        </legend>
        <div className={classes.transferModeChoices}>
          {shortcutModes.map((choice) => {
            const { label, Icon } = modes[choice];
            return (
              <Button
                key={choice}
                type="button"
                size="small"
                appearance={mode === choice ? "primary" : "secondary"}
                aria-pressed={mode === choice}
                disabled={disabled}
                icon={<Icon />}
                onClick={() => chooseMode(choice)}
              >
                {label} {timeLabel(choice)}
              </Button>
            );
          })}
          <Menu checkedValues={{ mode: moreMode ? [moreMode] : [] }}>
            <MenuTrigger disableButtonEnhancement>
              <MenuButton
                type="button"
                size="small"
                appearance={moreMode ? "primary" : "secondary"}
                aria-pressed={!!moreMode}
                disabled={disabled}
                icon={MoreIcon ? <MoreIcon /> : undefined}
              >
                {moreMode ? modes[moreMode].label : "More"}
              </MenuButton>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {moreModes.map((choice) => {
                  const { label, Icon } = modes[choice];
                  return (
                    <MenuItemRadio
                      key={choice}
                      name="mode"
                      value={choice}
                      icon={<Icon />}
                      secondaryContent={timeLabel(choice)}
                      disabled={disabled}
                      onClick={() => chooseMode(choice)}
                    >
                      {label}
                    </MenuItemRadio>
                  );
                })}
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
        {hint && <Caption1 id={hintId}>{hint}</Caption1>}
      </fieldset>
      <Field
        label="Minutes"
        required
        validationMessage={
          minutes && !validMinutes(minutes)
            ? "Enter non-negative whole minutes."
            : undefined
        }
      >
        <Input
          inputMode="numeric"
          value={minutes}
          disabled={disabled}
          onChange={(_event, { value }) =>
            onChange({
              ...step,
              times: { ...times, [mode]: { minutes: value } }
            })
          }
        />
      </Field>
      <Field
        label="Distance (km)"
        validationMessage={
          !validDistance(distance)
            ? "Enter a non-negative distance with up to three decimal places."
            : undefined
        }
      >
        <Input
          inputMode="decimal"
          value={distance}
          disabled={disabled}
          onChange={(_event, { value }) =>
            onChange({ ...step, distance: value })
          }
        />
      </Field>
    </>
  );
}

export function TransferEditor({
  target,
  attractionLocations,
  editing,
  onClose,
  onSaved
}: {
  target: TransferTarget;
  attractionLocations: ReadonlyMap<number, LocationResponse>;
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
  const [steps, setSteps] = useState<StepDraft[]>(() => {
    const saved = existing ? transferSteps(existing) : [undefined];
    return saved.map((step, id) => {
      const times =
        saved.length === 1
          ? suggestedTransferTimes(target, attractionLocations)
          : {};
      if (step) times[step.mode] = { minutes: step.minutes.toString() };
      return {
        id,
        mode: step?.mode ?? "WALKING",
        times,
        distance: step?.distanceKm?.toString() ?? ""
      };
    });
  });
  const nextStepId = useRef(steps.length);
  const [note, setNote] = useState(existing?.note ?? "");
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
  const valid =
    note.length <= 512 &&
    steps.every(
      (step) => validMinutes(minutesOf(step)) && validDistance(step.distance)
    );
  const canChooseDestination =
    !boundary &&
    endpoint.alternativeId === undefined &&
    steps.some(
      (step) =>
        permitsDestinationZone(step.mode) &&
        validMinutes(minutesOf(step)) &&
        Number(minutesOf(step)) > 0
    );
  useSaveShortcut(() => form.current?.requestSubmit(), !pending);

  const addStep = (): void => {
    const id = nextStepId.current++;
    setSteps((current) => [
      ...current.map((step) => ({
        ...step,
        // The estimates describe the whole gap, not any individual step.
        times: Object.fromEntries(
          Object.entries(step.times).filter(([, time]) => !time.hint)
        )
      })),
      { id, mode: "WALKING", times: {}, distance: "" }
    ]);
  };
  const moveStep = (index: number, offset: -1 | 1): void => {
    setSteps((current) => {
      const reordered = [...current];
      const target = index + offset;
      [reordered[index], reordered[target]] = [
        reordered[target],
        reordered[index]
      ];
      return reordered;
    });
  };

  const submitTransfer = (
    requestedSteps?: ItineraryTransferStepDto[]
  ): void => {
    setSaveError(undefined);
    void editing
      .save(
        endpoint.entryId,
        "from" in target
          ? {
              action: "transfer",
              toEntryId: target.to.entryId,
              transfer: requestedSteps && {
                steps: requestedSteps,
                note: note || undefined,
                destinationZone: canChooseDestination
                  ? destinationZone.trim() || undefined
                  : undefined
              }
            }
          : {
              action: "alternative-transfer",
              alternativeId: target.alternative.alternativeId,
              direction: target.direction,
              transfer: requestedSteps && {
                ...requestedSteps[0],
                note: note || undefined
              }
            },
        (_saved, _recovery, applied) => {
          if (!applied) return;
          onSaved(`${title} ${requestedSteps ? "saved" : "removed"}.`);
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
                if (!valid || pending) return;
                submitTransfer(
                  steps.map((step) => ({
                    mode: step.mode,
                    minutes: Number(minutesOf(step)),
                    distanceKm: step.distance
                      ? Number(step.distance)
                      : undefined
                  }))
                );
              }}
            >
              {steps.map((step, index) => {
                const number = index + 1;
                const fields = (
                  <TransferStepFields
                    step={step}
                    disabled={!!pending}
                    onChange={(changed) =>
                      setSteps((current) =>
                        current.map((item) =>
                          item.id === changed.id ? changed : item
                        )
                      )
                    }
                  />
                );
                if (steps.length === 1)
                  return (
                    <div key={step.id} className={classes.noteForm}>
                      {fields}
                    </div>
                  );
                return (
                  <Card
                    key={step.id}
                    appearance="outline"
                    size="small"
                    role="group"
                    aria-label={`Step ${number}`}
                  >
                    <div className={classes.transferStepHeader}>
                      <Text weight="semibold">Step {number}</Text>
                      <div>
                        <Button
                          type="button"
                          size="small"
                          appearance="subtle"
                          icon={<ArrowUp16Regular />}
                          aria-label={`Move step ${number} up`}
                          disabled={!!pending || index === 0}
                          onClick={() => moveStep(index, -1)}
                        />
                        <Button
                          type="button"
                          size="small"
                          appearance="subtle"
                          icon={<ArrowDown16Regular />}
                          aria-label={`Move step ${number} down`}
                          disabled={!!pending || index === steps.length - 1}
                          onClick={() => moveStep(index, 1)}
                        />
                        <Button
                          type="button"
                          size="small"
                          appearance="subtle"
                          icon={<Dismiss16Regular />}
                          aria-label={`Remove step ${number}`}
                          disabled={!!pending}
                          onClick={() =>
                            setSteps((current) =>
                              current.filter(({ id }) => id !== step.id)
                            )
                          }
                        />
                      </div>
                    </div>
                    {fields}
                  </Card>
                );
              })}
              {!boundary && (
                <div>
                  <Button
                    type="button"
                    size="small"
                    appearance="secondary"
                    icon={<Add16Regular />}
                    disabled={!!pending}
                    onClick={addStep}
                  >
                    Add step
                  </Button>
                </div>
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
              <Button onClick={() => submitTransfer()}>Remove transfer</Button>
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
