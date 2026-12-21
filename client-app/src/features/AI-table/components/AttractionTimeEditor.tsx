import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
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
import {
  ArrowUndo16Regular,
  Checkmark16Regular,
  ChevronDown16Regular,
  ChevronUp16Regular,
  Clock16Regular,
  Dismiss16Regular,
  MoreHorizontal16Regular
} from "@fluentui/react-icons";
import type { WorkingHoursDto } from "../../../clients/manager";
import type { TripDates } from "../../my-trip/domain/Trip.types";
import {
  interpretAttractionTime,
  type AttractionTimeEdit,
  type AttractionTimeField
} from "../utils/AttractionTimes";
import {
  confirmedSeasonalClosure,
  describeDatedRules,
  formatSeasonalClosure,
  formatWeekGroups,
  formatHoursDate,
  formatWorkingWeek,
  proposeSeasonalClosure,
  resolveDatedHoursDraft,
  resolveWorkingWeekDraft,
  unknownWeek,
  weekdayName,
  type DatedHours,
  type WorkingWeekDraft
} from "../utils/WorkingHours";
import { isShortcut, keyComboFromEvent } from "../utils/Shortcuts";
import {
  WorkingWeekDetails,
  workingHoursIssueCopy,
  type WeekView
} from "./WorkingWeekDetails";
import { WorkingHoursOptions } from "./WorkingHoursOptions";
import { BoardEditField } from "./BoardEditButton";

export const RankedHoursContext = createContext<readonly string[]>([]);

export function TimeEditButton(
  props: ComponentProps<typeof Button>
): ReactElement {
  return (
    <BoardEditField>
      <Button {...props} />
    </BoardEditField>
  );
}

export const attractionTimeCopy = {
  "working-hours": {
    label: "Working hours",
    suggestions: "Suggested working hours",
    invalid:
      "Enter complete opening ranges and resolve any conflicting days, for example Tue-Sun 09:00-17:00.",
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
  initialHours?: WorkingHoursDto | null;
  savedHours?: WorkingHoursDto;
  tripDates?: TripDates;
  tripNote: string;
  disabled?: boolean;
  onSave: (edit: AttractionTimeEdit) => void;
  onSaveNote?: (note: string) => void;
  onCancel: () => void;
}

export function AttractionTimeEditor({
  field,
  initialDraft,
  hasSavedValue,
  initialHours,
  savedHours,
  tripDates,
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
  const [weekView, setWeekView] = useState<WeekView>([]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [weekDraft, setWeekDraft] = useState<WorkingWeekDraft>();
  const [datedHours, setDatedHours] = useState<DatedHours>(() => ({
    season: initialHours?.season ?? null,
    exceptions: initialHours?.exceptions ?? {}
  }));
  const [reviewingClosure, setReviewingClosure] = useState(false);
  const [checkingOvernight, setCheckingOvernight] = useState(false);
  const [noteAddition, setNoteAddition] = useState<string>();
  const reviewingNote = noteAddition !== undefined;
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const closureButton = useRef<HTMLButtonElement>(null);
  const saveClosureButton = useRef<HTMLButtonElement>(null);
  const additionRef = useRef<HTMLTextAreaElement>(null);
  const detailsId = useId();
  const optionsId = useId();
  const removalId = useId();
  const copy = attractionTimeCopy[field];
  const isHours = field === "working-hours";
  const emptyLine = !draft.trim() && !weekDraft;
  const closure = confirmedSeasonalClosure(datedHours);
  const proposal = isHours
    ? proposeSeasonalClosure(datedHours, tripDates)
    : undefined;
  const rankedHours = useContext(RankedHoursContext);
  const interpretation = interpretAttractionTime(field, draft, rankedHours);
  const suggestions =
    interpretation.kind === "suggestions" &&
    !weekDraft &&
    !(detailsOpen && emptyLine)
      ? interpretation.suggestions
      : [];
  const ready = interpretation.kind === "ready" ? interpretation : undefined;
  const storedWeek = initialHours?.week;
  const baseWeek =
    ready?.edit.field === "working-hours"
      ? storedWeek && draft === formatWorkingWeek(storedWeek)
        ? storedWeek
        : ready.edit.week
      : undefined;
  const week = weekDraft ?? baseWeek;
  const detailsWeek = week ?? (isHours && emptyLine ? unknownWeek : undefined);
  const showingWeek = detailsOpen && !!detailsWeek;
  const checkedWeek = detailsWeek
    ? resolveWorkingWeekDraft(detailsWeek)
    : undefined;
  const weekIssue = checkedWeek?.issues[0];
  const checkedDatedHours = resolveDatedHoursDraft(datedHours);
  const edit: AttractionTimeEdit | undefined = isHours
    ? week &&
      checkedWeek?.week &&
      checkedDatedHours && {
        field,
        workingHours: { week: checkedWeek.week, ...checkedDatedHours }
      }
    : ready?.edit.field === "visit-time"
      ? ready.edit
      : undefined;
  const weekValue = checkedWeek && formatWeekGroups(checkedWeek.groups);
  const inputValue = weekDraft && weekValue ? weekValue : draft;
  const value =
    edit?.field === "working-hours" && edit.workingHours
      ? weekValue
      : edit && ready?.value;
  const retainedRules = describeDatedRules(datedHours);
  const savedRules = savedHours && describeDatedRules(savedHours);
  const canEditDatedHours = !!week || !!retainedRules;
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
    interpretation.kind === "suggestions" && draft.trim()
      ? "Choose a suggestion or finish the range."
      : undefined;
  const proposedClosure =
    proposal && "hours" in proposal ? proposal : undefined;
  const closureHours =
    proposedClosure && resolveDatedHoursDraft(proposedClosure.hours);

  useLayoutEffect(() => {
    if (reviewingClosure) saveClosureButton.current?.focus();
  }, [reviewingClosure]);

  useLayoutEffect(() => {
    if (reviewingNote) {
      additionRef.current?.focus();
    } else {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [reviewingNote]);

  const cancelOnEscape = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (
      event.key === "Escape" &&
      !event.nativeEvent.isComposing &&
      !(
        event.target instanceof Element && event.target.closest('[role="menu"]')
      )
    ) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  const changeLine = (text: string): void => {
    setDraft(text);
    setWeekDraft(undefined);
    setWeekView([]);
    if (!text.trim()) setDetailsOpen(false);
  };
  const replaceDraft = (text: string): void => {
    changeLine(text);
    setCopyFeedback(undefined);
    inputRef.current?.focus();
  };
  const saveSuggestion = (text: string): void => {
    const suggested = interpretAttractionTime(field, text, []);
    if (suggested.kind !== "ready" || !checkedDatedHours) {
      throw new Error("Cannot save an invalid time suggestion.");
    }
    onSave(
      suggested.edit.field === "working-hours"
        ? {
            field: "working-hours",
            workingHours: { week: suggested.edit.week, ...checkedDatedHours }
          }
        : suggested.edit
    );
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

  if (reviewingClosure && proposedClosure && closureHours) {
    return (
      <div
        className="attraction-time-editor"
        role="group"
        aria-label="Seasonal closure preview"
        onKeyDownCapture={cancelOnEscape}
      >
        <Text block size={200} weight="semibold">
          {formatSeasonalClosure(proposedClosure.hours.season)}
        </Text>
        {(weekDraft || draft !== initialDraft) && (
          <Text block size={200}>
            Unsaved changes to the usual week will not be saved.
          </Text>
        )}
        {proposedClosure.replaces && (
          <Text block size={200}>
            Saving this closure replaces {proposedClosure.replaces}.
          </Text>
        )}
        <div className="attraction-time-actions">
          <Button
            ref={saveClosureButton}
            type="button"
            size="small"
            disabled={disabled}
            onClick={() =>
              onSave({
                field: "working-hours",
                workingHours: {
                  week: savedHours?.week ?? unknownWeek,
                  ...closureHours
                }
              })
            }
          >
            Save closure
          </Button>
          <Button
            type="button"
            size="small"
            onClick={() => {
              setReviewingClosure(false);
              requestAnimationFrame(() => closureButton.current?.focus());
            }}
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
          <TimeEditButton
            type="button"
            size="small"
            disabled={disabled || !addition}
            onClick={() => onSaveNote(proposedNote)}
          >
            Append to trip note
          </TimeEditButton>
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
        <TimeEditButton
          key={suggestedValue}
          type="button"
          size="small"
          shape="circular"
          title={`Save ${suggestedValue}`}
          disabled={disabled || !checkedDatedHours}
          onClick={() => saveSuggestion(suggestedValue)}
        >
          {label}
        </TimeEditButton>
      ))}
    </div>
  );

  const inputProps = {
    ref: (element: HTMLInputElement | HTMLTextAreaElement | null) => {
      inputRef.current = element;
    },
    className: "attraction-time-input",
    "aria-label": copy.label,
    value: inputValue,
    disabled,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      changeLine(event.currentTarget.value),
    onKeyDown: (
      event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      if (event.nativeEvent.isComposing) return;
      if (isShortcut("form.submit", keyComboFromEvent(event))) {
        event.preventDefault();
        if (!disabled && edit) onSave(edit);
      }
    }
  };

  return (
    <div
      className={`attraction-time-editor${isHours ? " working-hours-editor" : ""}`}
      role="group"
      aria-label={`${copy.label} draft`}
      onKeyDownCapture={cancelOnEscape}
    >
      <BoardEditField>
        <Field
          size="small"
          hint={hint}
          validationState={
            validationMessage && !invalid ? "warning" : undefined
          }
          validationMessage={validationMessage}
        >
          <div className="attraction-time-input-row">
            {isHours ? (
              <>
                <Clock16Regular className="working-hours-icon" />
                <Textarea
                  {...inputProps}
                  size="medium"
                  rows={1}
                  placeholder="Type or paste working hours"
                />
              </>
            ) : (
              <Input {...inputProps} size="small" placeholder={copy.label} />
            )}
            {inputValue && (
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
      </BoardEditField>
      {closure ? (
        <Text block size={200} role="status">
          {formatSeasonalClosure(closure)}
        </Text>
      ) : (
        retainedRules && (
          <Text block size={200}>
            Saving the week keeps {retainedRules}.
          </Text>
        )
      )}
      {checkingOvernight && proposal && "overnightDate" in proposal && (
        <Text block size={200} role="status" className="attraction-time-error">
          The exception on {formatHoursDate(proposal.overnightDate)} has an
          overnight opening into the trip. Edit it in More options first.
        </Text>
      )}
      {savedRules && !retainedRules && (value || suggestions.length > 0) && (
        <Text block size={200}>
          Saving keeps only the usual week and removes {savedRules}.
        </Text>
      )}
      {!checkedDatedHours && (
        <Text block size={200} role="status" className="attraction-time-error">
          Review the dates and hours in More options before saving.
        </Text>
      )}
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
      {weekIssue && (
        <Text block size={200} role="status" className="attraction-time-error">
          {weekdayName(weekIssue.weekday)}:{" "}
          {"opening" in weekIssue && `Opening ${weekIssue.opening + 1}: `}
          {workingHoursIssueCopy[weekIssue.code]}
        </Text>
      )}
      {detailsWeek && checkedWeek && (
        <div
          id={detailsId}
          role="group"
          aria-label="Working hours details"
          hidden={!detailsOpen}
        >
          <WorkingWeekDetails
            week={detailsWeek}
            resolution={checkedWeek}
            view={weekView}
            onSelect={setWeekView}
            onSubmitKey={inputProps.onKeyDown}
            disabled={disabled}
            onChange={setWeekDraft}
          />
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
        <TimeEditButton
          type="button"
          size="small"
          className="attraction-time-confirm"
          icon={isHours ? <Checkmark16Regular /> : undefined}
          aria-label={showingWeek && value ? `Save ${value}` : undefined}
          disabled={disabled || !value}
          onClick={() => edit && onSave(edit)}
        >
          Save{" "}
          {value && !showingWeek && (
            <Text
              size={isHours ? 200 : undefined}
              weight={isHours ? "regular" : "semibold"}
              className="attraction-time-preview"
            >
              {value}
            </Text>
          )}
        </TimeEditButton>
        <Button type="button" size="small" onClick={onCancel}>
          Cancel
        </Button>
        {proposal && (
          <Button
            ref={closureButton}
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled || (!!proposedClosure && !closureHours)}
            onClick={() => {
              if ("overnightDate" in proposal) {
                setCheckingOvernight(true);
                setOptionsOpen(true);
                return;
              }
              setCheckingOvernight(false);
              setReviewingClosure(true);
            }}
          >
            Closed for this trip
          </Button>
        )}
        {showingWeek && weekDraft && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            icon={<ArrowUndo16Regular />}
            aria-label="Undo day edits"
            title="Undo day edits"
            disabled={disabled}
            onClick={() => {
              detailsButton.current?.focus();
              setWeekDraft(undefined);
              setWeekView([]);
            }}
          />
        )}
        {detailsWeek && (
          <Button
            ref={detailsButton}
            type="button"
            size="small"
            appearance="subtle"
            className="working-hours-toggle"
            iconPosition="after"
            icon={
              detailsOpen ? <ChevronUp16Regular /> : <ChevronDown16Regular />
            }
            aria-expanded={detailsOpen}
            aria-controls={detailsId}
            onClick={() => setDetailsOpen(!detailsOpen)}
          >
            Details
          </Button>
        )}
        {(showingWeek || canEditDatedHours) && (
          <Button
            type="button"
            size="small"
            appearance="subtle"
            icon={<MoreHorizontal16Regular />}
            aria-label="More options"
            title="More options"
            aria-expanded={optionsOpen}
            aria-controls={optionsId}
            onClick={() => setOptionsOpen(!optionsOpen)}
          />
        )}
        {hasSavedValue && emptyLine && (
          <TimeEditButton
            type="button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            aria-describedby={savedRules ? removalId : undefined}
            onClick={() =>
              onSave(
                field === "working-hours"
                  ? { field, workingHours: null }
                  : { field, visitDuration: null }
              )
            }
          >
            {copy.remove}
          </TimeEditButton>
        )}
      </div>
      {savedRules && emptyLine && (
        <Text block size={200} id={removalId}>
          Remove working hours also deletes {savedRules}.
        </Text>
      )}
      {(showingWeek || canEditDatedHours) && (
        <div id={optionsId} hidden={!optionsOpen}>
          {showingWeek && (
            <Button
              type="button"
              size="small"
              appearance="subtle"
              onClick={() => {
                setWeekView(weekView === "all-fields" ? [] : "all-fields");
                setOptionsOpen(false);
                detailsButton.current?.focus();
              }}
            >
              {weekView === "all-fields"
                ? "Group matching days"
                : "Show all fields"}
            </Button>
          )}
          {canEditDatedHours && (
            <WorkingHoursOptions
              week={checkedWeek?.week ?? storedWeek}
              datedHours={datedHours}
              tripDates={tripDates}
              disabled={disabled}
              onChange={setDatedHours}
            />
          )}
        </div>
      )}
    </div>
  );
}
