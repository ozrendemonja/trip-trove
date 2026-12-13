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
  Select,
  Text
} from "@fluentui/react-components";
import type { ReactElement } from "react";
import { useClasses } from "./Itinerary.styles";
import { DayContentsInspectionDialog } from "./ItineraryDayMove";
import { TransfersToRemoveList } from "./ItineraryTransfer";
import { PlanChanges } from "./ItineraryZoneDialogs";
import { utcOffsetLabel } from "./itineraryClocks";
import { formatItineraryDate } from "./itineraryDateLabel";
import type {
  DayContentsRemovalPreview,
  useItineraryDayContentsRemoval
} from "./useItineraryDayContentsRemoval";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

function RemovalConsequences({
  preview
}: {
  preview: DayContentsRemovalPreview;
}): ReactElement {
  const {
    unscheduledAttractions,
    deletedItems,
    approval,
    transfers,
    boundaryTransfers,
    keptStayEndpoints
  } = preview;
  const entryNotes = approval.entriesToRemove.filter(
    ({ note }) => !!note
  ).length;
  const endingAlternatives = approval.endingAlternatives.length;
  const deleted = [
    ...deletedItems,
    ...(entryNotes
      ? [`${entryNotes} entry ${entryNotes === 1 ? "note" : "notes"}`]
      : []),
    ...(endingAlternatives
      ? [
          `${endingAlternatives} ${endingAlternatives === 1 ? "alternative path ends" : "alternative paths end"}`
        ]
      : [])
  ];
  const hasTransfersToRemove =
    transfers.length > 0 || boundaryTransfers.length > 0;
  return (
    <>
      {!!unscheduledAttractions.length && (
        <section>
          <Text as="h3" weight="semibold">
            Back to Unscheduled
          </Text>
          <Text block>{unscheduledAttractions.join(", ")}</Text>
          <Text block>These attractions stay on the trip board.</Text>
        </section>
      )}
      {(approval.dayNote || deleted.length > 0 || hasTransfersToRemove) && (
        <section>
          <Text as="h3" weight="semibold">
            Deleted
          </Text>
          {deleted.map((item, index) => (
            <Text block key={`${item}-${index}`}>
              {item}
            </Text>
          ))}
          {approval.dayNote && (
            <>
              <Text block>Day note</Text>
              <Caption1 block>{approval.dayNote}</Caption1>
            </>
          )}
          {hasTransfersToRemove && (
            <TransfersToRemoveList
              transfers={transfers}
              boundaryTransfers={boundaryTransfers}
            />
          )}
        </section>
      )}
      {!!keptStayEndpoints.length && (
        <section>
          <Text as="h3" weight="semibold">
            Stays
          </Text>
          <Text block>{keptStayEndpoints.join(", ")}</Text>
          <Text block>The stay and its nights do not change.</Text>
        </section>
      )}
    </>
  );
}

export function DayContentsRemovalFeedback({
  editing
}: {
  editing: ReturnType<typeof useItineraryDayContentsRemoval>;
}): ReactElement {
  const { activity, review, recovery, status } = editing;
  const classes = useClasses();
  usePlanningDraft(!!review, editing.cancel);
  return (
    <>
      <div
        role="status"
        className={status ? undefined : classes.visuallyHidden}
      >
        {status}
      </div>
      {review && (
        <Dialog
          open
          onOpenChange={(_event, { open }) => !open && editing.cancel()}
        >
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Remove day plans?</DialogTitle>
              <DialogContent aria-busy={activity}>
                <Text block>{formatItineraryDate(review.removal.date)}</Text>
                {review.error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{review.error}</MessageBarBody>
                  </MessageBar>
                )}
                {review.choices && (
                  <Field
                    label={`Choose the start occurrence for ${review.choices.name}.`}
                  >
                    <Select
                      value=""
                      disabled={activity}
                      onChange={(_event, { value }) =>
                        editing.chooseOffset(value)
                      }
                    >
                      <option value="" disabled>
                        Choose an occurrence
                      </option>
                      {review.choices.options?.map(({ offset, zone }) => (
                        <option key={`${offset}-${zone}`} value={offset}>
                          {`${zone} (${utcOffsetLabel(offset)})`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {review.preview && (
                  <RemovalConsequences preview={review.preview} />
                )}
                {review.zone && (
                  <section>
                    <Text as="h3" weight="semibold">
                      Review zone changes
                    </Text>
                    <PlanChanges entries={review.zone.entries} />
                  </section>
                )}
              </DialogContent>
              <DialogActions>
                <Button disabled={activity} onClick={editing.cancel}>
                  Cancel
                </Button>
                {review.error && (
                  <Button
                    disabled={activity}
                    onClick={() => void editing.reload()}
                  >
                    Reload itinerary
                  </Button>
                )}
                <Button
                  appearance="primary"
                  disabled={
                    activity ||
                    !review.preview ||
                    !!review.error ||
                    !!review.choices
                  }
                  onClick={() => void editing.confirm()}
                >
                  Remove plans
                </Button>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {recovery && (
        <DayContentsInspectionDialog
          dates={[recovery.removal.date]}
          message={
            recovery.committed
              ? "The day plans were removed, but the itinerary couldn't be refreshed."
              : "The save couldn't be confirmed. Reload and inspect the saved day plans before trying again."
          }
          saved={recovery.saved}
          reloadFailed={recovery.reloadFailed}
          busy={activity}
          onInspect={editing.inspect}
          onDone={editing.finishInspection}
        />
      )}
    </>
  );
}
