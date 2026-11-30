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
  MessageBar,
  MessageBarBody,
  Textarea,
  mergeClasses,
  useId
} from "@fluentui/react-components";
import {
  ArrowClockwise16Regular,
  Edit16Regular,
  Note16Regular
} from "@fluentui/react-icons";
import { useRef, type ReactElement } from "react";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import "../AI-table/styles/AttractionItem.css";
import { useClasses } from "./Itinerary.styles";
import {
  ItineraryItemMenu,
  type ItineraryItemMenuChoice
} from "./ItineraryItemDialog";
import { MarkedPlanningChange } from "./MarkedPlanningChange";
import {
  dayNoteField,
  dayNoteLengthError,
  type useItineraryDayNotes
} from "./useItineraryDayNotes";

export function ItineraryDayActions({
  subject,
  value,
  blocked,
  saved,
  onEditNote,
  onChooseItem
}: {
  subject: string;
  value?: string;
  blocked: boolean;
  saved: boolean;
  onEditNote: (restoreFocus: () => void) => void;
  onChooseItem: ItineraryItemMenuChoice;
}): ReactElement {
  const classes = useClasses();
  const { label } = dayNoteField;
  const addItem = useRef<HTMLButtonElement>(null);
  const editNote = useRef<HTMLButtonElement>(null);
  const openNote = (): void =>
    onEditNote(() => (editNote.current ?? addItem.current)?.focus());
  return (
    <div className={classes.noteControl}>
      <ItineraryItemMenu
        triggerRef={addItem}
        label={`Add item to ${subject}`}
        blocked={blocked}
        showText
        onChoose={onChooseItem}
        onAddDayNote={value ? undefined : openNote}
      />
      {value && (
        <div
          role="note"
          aria-label={label}
          className={mergeClasses(
            "sticky-note",
            classes.timelineNote,
            classes.note
          )}
        >
          <Note16Regular aria-hidden />
          <Caption1 className={classes.notePreview}>{value}</Caption1>
          <Button
            ref={editNote}
            appearance="subtle"
            size="small"
            icon={<Edit16Regular />}
            aria-label="Edit day note"
            title="Edit day note"
            aria-description={subject}
            aria-haspopup="dialog"
            disabledFocusable={blocked}
            className={classes.noteEdit}
            onClick={openNote}
          />
        </div>
      )}
      {saved && (
        <MarkedPlanningChange
          feedback={{
            state: "saved",
            proposal: {
              subjectName: `${label} for ${subject}`,
              description: value ? `${label} updated` : `${label} cleared`
            }
          }}
        />
      )}
    </div>
  );
}

export function DayNoteEditor({
  editing
}: {
  editing: ReturnType<typeof useItineraryDayNotes>;
}): ReactElement | null {
  const classes = useClasses();
  const formId = useId("itinerary-note");
  const form = useRef<HTMLFormElement>(null);
  const { draft, cancel, save, update, inspect } = editing;
  useSaveShortcut(() => form.current?.requestSubmit(), !!draft);
  if (!draft) return null;

  const lengthError = dayNoteLengthError(draft.text);
  return (
    <Dialog open onOpenChange={(_event, { open }) => !open && cancel()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Edit day note</DialogTitle>
          <DialogContent className={classes.noteForm}>
            <Caption1>{draft.subject}</Caption1>
            <form
              ref={form}
              id={formId}
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <Field label={dayNoteField.label} validationMessage={lengthError}>
                <Textarea
                  value={draft.text}
                  onChange={(_event, { value }) => update(value)}
                  readOnly={!!draft.activity || !!draft.recovery}
                  rows={6}
                  resize="vertical"
                />
              </Field>
            </form>
            {draft.message && (
              <MessageBar intent={draft.recovery ? "warning" : "error"}>
                <MessageBarBody>{draft.message}</MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions>
            <Button
              onClick={cancel}
              disabled={!!draft.activity || draft.recovery === "unconfirmed"}
            >
              {draft.recovery === "refresh" ? "Close" : "Cancel"}
            </Button>
            {draft.recovery ? (
              <Button
                appearance="primary"
                icon={<ArrowClockwise16Regular />}
                onClick={() => void inspect()}
                disabled={!!draft.activity}
              >
                {draft.activity === "loading"
                  ? "Loading saved itinerary..."
                  : "Inspect saved itinerary"}
              </Button>
            ) : (
              <Button
                form={formId}
                type="submit"
                appearance="primary"
                disabled={!!draft.activity || !!lengthError}
              >
                {draft.activity === "saving" ? "Saving note..." : "Save"}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
