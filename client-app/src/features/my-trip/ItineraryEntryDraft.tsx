import {
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  Text
} from "@fluentui/react-components";
import { useEffect, useId, useRef, type ReactElement } from "react";
import { attractionTimeCopy } from "../AI-table/components/AttractionTimeEditor";
import { useClasses } from "./Itinerary.styles";
import type { EntryDraft, ItineraryScheduling } from "./useItineraryScheduling";

const timeZones = ["UTC", ...Intl.supportedValuesOf("timeZone")];

export function ItineraryTimeZoneInput({
  value,
  disabled,
  label = "Itinerary time zone",
  hint = "Choose a named zone for the itinerary.",
  onChange
}: {
  value: string;
  disabled: boolean;
  label?: string;
  hint?: string;
  onChange: (value: string) => void;
}): ReactElement {
  const zoneListId = useId();
  return (
    <Field label={label} hint={hint}>
      <Input
        list={zoneListId}
        placeholder="Europe/Belgrade"
        value={value}
        maxLength={255}
        disabled={disabled}
        onChange={(_event, { value }) => onChange(value)}
      />
      <datalist id={zoneListId}>
        {timeZones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
    </Field>
  );
}

export const ItineraryEntryDraft = ({
  draft,
  scheduling,
  blocked
}: {
  draft: EntryDraft;
  scheduling: ItineraryScheduling;
  blocked: boolean;
}): ReactElement => {
  const classes = useClasses();
  const headingId = useId();
  const allocationId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { intent, inputs, activity, unconfirmed, message } = draft;
  const disabled =
    !!activity || !!unconfirmed || !!draft.transfersToRemove || blocked;
  const durationRequired = inputs.includes("VISIT_DURATION");
  const duration = durationRequired
    ? intent.visitDuration
    : draft.attraction.visitDuration;
  const zoneRequired = inputs.includes("TIME_ZONE");
  const hasOtherInputs = durationRequired || zoneRequired;
  const valid =
    !!intent.startTime &&
    (!durationRequired || !!intent.visitDuration) &&
    (!zoneRequired || !!intent.timeZone?.trim());

  useEffect(() => {
    const form = formRef.current;
    if (!disabled && form && !form.contains(form.ownerDocument.activeElement)) {
      form.querySelector<HTMLElement>("input, button:not([disabled])")?.focus();
    }
  }, [disabled]);

  return (
    <form
      ref={formRef}
      className={classes.entryDraft}
      aria-labelledby={headingId}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && valid) void scheduling.submit();
      }}
    >
      <Text id={headingId} weight="semibold">
        Add {draft.attraction.name}
      </Text>
      <Field
        label="Start clock"
        hint={
          hasOtherInputs
            ? undefined
            : "Leave this field to save, or press Esc to cancel."
        }
      >
        <Input
          aria-describedby={duration && allocationId}
          type="time"
          step={intent.startTime?.length === 8 ? 1 : undefined}
          value={intent.startTime ?? ""}
          disabled={disabled}
          onChange={(_event, { value }) =>
            scheduling.update("startTime", value)
          }
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              scheduling.cancel();
            }
          }}
          onBlur={({ relatedTarget }) => {
            if (
              !disabled &&
              valid &&
              !message &&
              relatedTarget !== cancelRef.current &&
              !(hasOtherInputs && formRef.current?.contains(relatedTarget))
            ) {
              void scheduling.submit();
            }
          }}
        />
      </Field>
      {durationRequired && (
        <Field
          label="Visit duration"
          hint="Use hours and minutes, e.g. 45m or 1h-2h. Use 0m for a brief stop."
          validationMessage={
            draft.durationInput?.trim() && !intent.visitDuration
              ? attractionTimeCopy["visit-time"].invalid
              : undefined
          }
        >
          <Input
            aria-describedby={duration && allocationId}
            value={draft.durationInput ?? ""}
            disabled={disabled}
            onChange={(_event, { value }) =>
              scheduling.update("visitDuration", value)
            }
          />
        </Field>
      )}
      {zoneRequired && (
        <ItineraryTimeZoneInput
          value={intent.timeZone ?? ""}
          disabled={disabled}
          onChange={(value) => scheduling.update("timeZone", value)}
        />
      )}
      {duration && (
        <Text id={allocationId} size={200}>
          Planned length: {duration.maxMinutes} min
        </Text>
      )}
      {message && (
        <MessageBar intent={unconfirmed ? "warning" : "error"}>
          <MessageBarBody>{message}</MessageBarBody>
        </MessageBar>
      )}
      {activity ? (
        <Spinner
          size="tiny"
          label={
            activity === "saving"
              ? "Saving to the itinerary"
              : "Loading saved itinerary"
          }
        />
      ) : (
        <div className={classes.draftActions}>
          {unconfirmed ? (
            <Button
              appearance="primary"
              size="small"
              disabled={blocked}
              onClick={() => void scheduling.inspect()}
            >
              Inspect saved itinerary
            </Button>
          ) : (
            <>
              <Button
                appearance="primary"
                size="small"
                type="submit"
                disabled={disabled || !valid}
              >
                Add to day
              </Button>
              <Button
                ref={cancelRef}
                appearance="subtle"
                size="small"
                type="button"
                onPointerDown={(event) => event.preventDefault()}
                onClick={scheduling.cancel}
              >
                Cancel
              </Button>
            </>
          )}
        </div>
      )}
    </form>
  );
};
