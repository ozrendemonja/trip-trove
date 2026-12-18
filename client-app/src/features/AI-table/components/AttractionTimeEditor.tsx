import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement
} from "react";
import {
  Button,
  Field,
  Input,
  Text,
  Textarea
} from "@fluentui/react-components";
import { Dismiss16Regular } from "@fluentui/react-icons";
import {
  interpretAttractionTime,
  type AttractionTimeField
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
  tripNote: string;
  disabled?: boolean;
  onSave: (value: string | null) => void;
  onSaveNote?: (note: string) => void;
  onCancel: () => void;
}

export function AttractionTimeEditor({
  field,
  initialDraft,
  hasSavedValue,
  rankedHours,
  tripNote,
  disabled,
  onSave,
  onSaveNote,
  onCancel
}: Props): ReactElement {
  const [draft, setDraft] = useState(initialDraft);
  const [original, setOriginal] = useState<string>();
  const [copyFeedback, setCopyFeedback] = useState<string>();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [noteAddition, setNoteAddition] = useState<string>();
  const reviewingNote = noteAddition !== undefined;
  const inputRef = useRef<HTMLInputElement>(null);
  const additionRef = useRef<HTMLTextAreaElement>(null);
  const detailsId = useId();
  const copy = attractionTimeCopy[field];
  const interpretation = interpretAttractionTime(field, draft, rankedHours);
  const suggestions =
    interpretation.kind === "suggestions" ? interpretation.suggestions : [];
  const value =
    interpretation.kind === "ready" || interpretation.kind === "as-written"
      ? interpretation.value
      : undefined;
  const hasDetails =
    field === "working-hours" && interpretation.kind === "ready";
  const invalid = interpretation.kind === "invalid";
  const hasAccessCondition = interpretation.kind === "access-condition";
  const validationMessage =
    interpretation.kind === "mixed"
      ? "This line contains both facts. Save only one at a time."
      : invalid
        ? copy.invalid
        : hasAccessCondition
          ? "This line describes an access condition, not opening hours."
          : undefined;
  const hint =
    interpretation.kind === "as-written"
      ? "Working hours will be saved as written."
      : interpretation.kind === "suggestions" && draft.trim()
        ? "Choose a suggestion or finish the range."
        : undefined;

  useLayoutEffect(() => {
    if (reviewingNote) {
      additionRef.current?.focus();
    } else {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [reviewingNote]);

  const cancelOnEscape = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  const replaceDraft = (text: string): void => {
    setDraft(text);
    setCopyFeedback(undefined);
    inputRef.current?.focus();
  };
  const copyOriginal = async (text: string): Promise<void> => {
    const clipboard = navigator.clipboard;
    const unavailable =
      "Couldn't copy. Restore the line to copy it from the input.";
    if (!clipboard?.writeText) {
      setCopyFeedback(unavailable);
      return;
    }
    try {
      await clipboard.writeText(text);
      setCopyFeedback("Original copied.");
    } catch {
      setCopyFeedback(unavailable);
    }
  };

  if (reviewingNote && onSaveNote) {
    const addition = noteAddition.trim();
    const proposedNote = tripNote ? `${tripNote}\n\n${addition}` : addition;
    return (
      <div
        className="attraction-time-editor"
        role="group"
        aria-label="Trip note preview"
        onKeyDownCapture={cancelOnEscape}
      >
        <div>
          <Text block size={200} weight="semibold">
            Existing trip note
          </Text>
          <Text block size={200} className="attraction-time-preserved-text">
            {tripNote || "No existing trip note."}
          </Text>
        </div>
        <Field label="Trip note addition" size="small">
          <Textarea
            ref={additionRef}
            resize="vertical"
            disabled={disabled}
            value={noteAddition}
            onChange={(_, data) => setNoteAddition(data.value)}
          />
        </Field>
        {addition && (
          <div>
            <Text block size={200} weight="semibold">
              Trip note after appending
            </Text>
            <Text
              block
              size={200}
              role="note"
              aria-label="Trip note after appending"
              className="attraction-time-preserved-text"
            >
              {proposedNote}
            </Text>
          </div>
        )}
        <div className="attraction-time-actions">
          <Button
            type="button"
            size="small"
            disabled={disabled || !addition}
            onClick={() => onSaveNote(proposedNote)}
          >
            Append to trip note
          </Button>
          <Button
            type="button"
            size="small"
            onClick={() => setNoteAddition(undefined)}
          >
            Back
          </Button>
          <Button type="button" size="small" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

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
          onClick={() => onSave(suggestedValue)}
        >
          {label}
        </Button>
      ))}
    </div>
  );

  return (
    <div
      className="attraction-time-editor"
      role="group"
      aria-label={`${copy.label} draft`}
      onKeyDownCapture={cancelOnEscape}
    >
      <Field
        size="small"
        hint={hint}
        validationState={validationMessage && !invalid ? "warning" : undefined}
        validationMessage={validationMessage}
      >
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
              onClick={() => replaceDraft("")}
            />
          )}
        </div>
      </Field>
      {suggestions.length > 1 && choices}
      {interpretation.kind === "mixed" && (
        <div className="attraction-time-actions">
          <Button
            type="button"
            size="small"
            disabled={disabled}
            onClick={() => {
              setOriginal(draft);
              replaceDraft(interpretation.activeValue);
            }}
          >
            Keep only {copy.label.toLowerCase()}
          </Button>
        </div>
      )}
      {original !== undefined && (
        <div>
          <Text block size={200} className="attraction-time-preserved-text">
            Original: {original}
          </Text>
          <div className="attraction-time-actions">
            <Button
              type="button"
              size="small"
              appearance="subtle"
              disabled={disabled}
              onClick={() => {
                replaceDraft(original);
                setOriginal(undefined);
              }}
            >
              Restore line
            </Button>
            <Button
              type="button"
              size="small"
              appearance="subtle"
              onClick={() => void copyOriginal(original)}
            >
              Copy original
            </Button>
          </div>
          {copyFeedback && (
            <Text role="status" size={200}>
              {copyFeedback}
            </Text>
          )}
        </div>
      )}
      <div className="attraction-time-actions">
        {suggestions.length === 1 && choices}
        {hasAccessCondition && onSaveNote && (
          <Button
            type="button"
            size="small"
            disabled={disabled}
            onClick={() => setNoteAddition(draft)}
          >
            Review for trip note
          </Button>
        )}
        <Button
          type="button"
          size="small"
          className="attraction-time-confirm"
          disabled={disabled || !value}
          onClick={() => value && onSave(value)}
        >
          Save{" "}
          {value && (
            <Text weight="semibold" className="attraction-time-preview">
              {value}
            </Text>
          )}
        </Button>
        <Button type="button" size="small" onClick={onCancel}>
          Cancel
        </Button>
        {hasDetails && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            aria-expanded={detailsOpen}
            aria-controls={detailsId}
            onClick={() => setDetailsOpen(!detailsOpen)}
          >
            Details
          </Button>
        )}
        {hasSavedValue && !draft.trim() && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onClick={() => onSave(null)}
          >
            {copy.remove}
          </Button>
        )}
      </div>
      {hasDetails && (
        <div
          id={detailsId}
          role="group"
          aria-label="Working hours details"
          hidden={!detailsOpen}
        >
          <Text size={200}>Every day: the same opening hours apply.</Text>
        </div>
      )}
    </div>
  );
}
