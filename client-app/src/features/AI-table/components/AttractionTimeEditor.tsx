import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { Button, Input, Text } from "@fluentui/react-components";
import { Dismiss16Regular } from "@fluentui/react-icons";
import {
  formatAttractionTimePair,
  interpretAttractionTime,
  type AttractionTimeField,
  type AttractionTimeValues
} from "../utils/AttractionTimes";
import { isShortcut, keyComboFromEvent } from "../utils/Shortcuts";

export const attractionTimeCopy = {
  "working-hours": {
    label: "Working hours",
    suggestions: "Suggested working hours",
    invalid: "Enter a valid range, for example 09:00-17:00.",
    remove: "Remove working hours"
  },
  "visit-time": {
    label: "Visit duration",
    suggestions: "Suggested durations",
    invalid: "Enter a whole-minute duration or range, for example 45 min.",
    remove: "Remove visit duration"
  }
};

interface Props {
  field: AttractionTimeField;
  initialDraft: string;
  hasSavedValue: boolean;
  rankedHours: readonly string[];
  disabled?: boolean;
  onSave: (values: AttractionTimeValues) => void;
  onCancel: () => void;
}

export function AttractionTimeEditor({
  field,
  initialDraft,
  hasSavedValue,
  rankedHours,
  disabled,
  onSave,
  onCancel
}: Props): ReactElement {
  const [draft, setDraft] = useState(initialDraft);
  const inputRef = useRef<HTMLInputElement>(null);
  const copy = attractionTimeCopy[field];
  const saveField = (text: string | null): void =>
    onSave(
      field === "working-hours" ? { workingHours: text } : { visitTime: text }
    );
  const { suggestions, value } = interpretAttractionTime(
    field,
    draft,
    rankedHours
  );
  const pairPreview =
    value?.workingHours && value.visitTime
      ? formatAttractionTimePair(value.workingHours, value.visitTime)
      : undefined;
  const preview = pairPreview ?? value?.visitTime;

  useLayoutEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const choices = suggestions.length > 0 && (
    <div
      className="attraction-time-suggestions"
      role="group"
      aria-label={copy.suggestions}
    >
      {suggestions.map(({ label, value: suggestedValue }) => (
        <Button
          key={suggestedValue}
          type="button"
          size="small"
          shape="circular"
          title={`Save ${suggestedValue}`}
          disabled={disabled}
          onClick={() => saveField(suggestedValue)}
        >
          {label}
        </Button>
      ))}
    </div>
  );

  return (
    <div className="attraction-time-editor">
      <div className="attraction-time-input-row">
        <Input
          ref={inputRef}
          size="small"
          className="attraction-time-input"
          aria-label={copy.label}
          placeholder={copy.label}
          disabled={disabled}
          value={draft}
          onChange={(_, data) => setDraft(data.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (isShortcut("form.submit", keyComboFromEvent(event))) {
              event.preventDefault();
              if (!disabled && value) onSave(value);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            }
          }}
        />
        {draft && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            icon={<Dismiss16Regular />}
            aria-label="Clear input and show examples"
            title="Clear input and show examples"
            disabled={disabled}
            onClick={() => {
              setDraft("");
              inputRef.current?.focus();
            }}
          />
        )}
      </div>
      {suggestions.length > 1 && choices}
      {!value && suggestions.length === 0 && (
        <Text size={200}>{copy.invalid}</Text>
      )}
      <div className="attraction-time-actions">
        {suggestions.length === 1 && choices}
        <Button
          type="button"
          size="small"
          className="attraction-time-confirm"
          disabled={disabled || !value}
          onClick={() => value && onSave(value)}
        >
          {pairPreview ? "Save both" : "Save"}{" "}
          {preview && (
            <Text weight="semibold" className="attraction-time-preview">
              {preview}
            </Text>
          )}
        </Button>
        <Button type="button" size="small" onClick={onCancel}>
          Cancel
        </Button>
        {hasSavedValue && !draft.trim() && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onClick={() => saveField(null)}
          >
            {copy.remove}
          </Button>
        )}
      </div>
    </div>
  );
}
