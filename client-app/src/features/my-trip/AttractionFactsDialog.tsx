import {
  Button,
  Caption1,
  Caption1Strong,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  Subtitle2
} from "@fluentui/react-components";
import {
  Fragment,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode
} from "react";
import type {
  ItineraryTimingResponse,
  VisitDurationDto,
  WorkingHoursDto
} from "../../clients/manager";
import { PermanentlyClosedSince } from "../../shared/attraction-status/PermanentlyClosedStatus";
import { useSaveShortcut } from "../../shared/hooks/UseSaveShortcut";
import type { Attraction } from "../continent/domain/Attraction.types";
import { getAttractionById } from "../continent/infra/ManagerApi";
import "../AI-table/styles/AttractionItem.css";
import {
  formatVisitDuration,
  parseVisitDuration,
  sameVisitDuration
} from "../AI-table/utils/AttractionTimes";
import { workingHoursRuleFacts } from "../AI-table/utils/WorkingHours";
import { useClasses } from "./Itinerary.styles";
import type { ItineraryAttraction } from "./itineraryEntries";
import { elapsedMinutes } from "./itineraryClocks";
import { formatDatedWorkingHours } from "./itineraryWorkingHours";
import {
  editKind,
  visitDurationKey,
  type ItineraryTimingEditing
} from "./useItineraryTimingEdit";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

export const recordedFactValue = (value?: string): string =>
  value?.trim() ? value : "Not recorded";

export const readableFactValue = (value: string): string =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");

const dateLabel = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC"
});

const formatDate = (date: string): string =>
  dateLabel.format(new Date(date.slice(0, 10)));

export const formatVisitPeriod = (from?: string, to?: string): string => {
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `From ${formatDate(from)}`;
  if (to) return `Until ${formatDate(to)}`;
  return "Not recorded";
};

type Fact = readonly [label: string, value: string];

function attractionHoursFacts(
  hours?: WorkingHoursDto,
  timing?: ItineraryTimingResponse
): Fact[] {
  if (!hours) return [["Working hours", "Not recorded"]];
  const [usualWeek, ...datedRules] = workingHoursRuleFacts(hours);
  return timing
    ? [
        ["Working hours", formatDatedWorkingHours(hours, timing)],
        usualWeek,
        ...datedRules
      ]
    : [["Working hours", usualWeek[1]], ...datedRules];
}

function catalogueFacts(attraction: Attraction): Fact[] {
  const { address, destination, optimalVisitPeriod } = attraction;
  const { countryName, regionName, cityName, isCountrywide } = destination;
  return [
    ["Address", recordedFactValue(address.streetAddress)],
    [
      "Location",
      address.location
        ? `${address.location.latitude}, ${address.location.longitude}`
        : "Not recorded"
    ],
    [
      "Geography",
      isCountrywide
        ? `${countryName} (countrywide)`
        : Array.from(new Set([cityName, regionName, countryName]))
            .filter(Boolean)
            .join(", ")
    ],
    ["Category", readableFactValue(attraction.category)],
    ["Type", readableFactValue(attraction.type)],
    ["Main attraction", attraction.name.mainAttractionName ?? "None"],
    ["Traditional", attraction.isTraditional ? "Yes" : "No"],
    ["Catalogue tip", recordedFactValue(attraction.tip)],
    ["Information source", attraction.infoFrom.source],
    [
      "Optimal visit period",
      formatVisitPeriod(
        optimalVisitPeriod?.fromDate,
        optimalVisitPeriod?.toDate
      )
    ]
  ];
}

function FactsSection({
  title,
  facts,
  action,
  children
}: {
  title: string;
  facts: Fact[];
  action?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  const classes = useClasses();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <Subtitle2 as="h3" id={headingId}>
        {title}
      </Subtitle2>
      {children}
      <dl className={classes.factsList}>
        {facts.map(([label, value]) => (
          <Fragment key={label}>
            <dt>
              <Caption1Strong>{label}</Caption1Strong>
            </dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      {action && <div className={classes.factsAction}>{action}</div>}
    </section>
  );
}

export function TripAttractionNote({
  note
}: {
  note?: string;
}): ReactElement | null {
  return note?.trim() ? (
    <div role="note" aria-label="Trip note" className="sticky-note">
      <Caption1Strong block>Trip note</Caption1Strong>
      <Caption1 block>{note}</Caption1>
    </div>
  ) : null;
}

type CatalogueRead =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "loaded"; value: Attraction };

export function AttractionFactsDialog({
  attraction,
  timing,
  sharesTime = false,
  importance,
  editing,
  blocked,
  onDurationSaved,
  onClose,
  onEditTripData
}: {
  attraction: ItineraryAttraction;
  timing?: ItineraryTimingResponse;
  sharesTime?: boolean;
  importance: string;
  editing: ItineraryTimingEditing;
  blocked: boolean;
  onDurationSaved: (duration: VisitDurationDto | null) => void;
  onClose: () => void;
  onEditTripData: () => void;
}): ReactElement {
  const classes = useClasses();
  const { attractionId, workingHours, visitDuration, tripNote } = attraction;
  const formId = useId();
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const recorded = formatVisitDuration(visitDuration);
  const changed = draft !== undefined && draft !== recorded;
  const parsed = changed ? parseVisitDuration(draft) : undefined;
  const invalid = !!draft?.trim() && changed && !parsed;
  const durationEditKey = visitDurationKey(attractionId);
  const pending =
    editing.pending && editKind(editing.pending.edit) === durationEditKey
      ? editing.pending
      : undefined;
  const rejection = editing.rejections.find(
    ({ edit }) => editKind(edit) === durationEditKey
  );
  const problem =
    pending?.recovery === "unconfirmed"
      ? "The visit duration save couldn't be confirmed. Inspect the saved itinerary before trying again."
      : pending?.recovery === "refresh"
        ? "The visit duration was saved, but the itinerary couldn't be refreshed."
        : (error ?? rejection?.message);
  const cancel = (): void => {
    if (pending) return;
    if (rejection) editing.discardRejection(undefined, durationEditKey);
    onClose();
  };
  const save = (duration: VisitDurationDto | null): void => {
    if (blocked || pending) return;
    if (sameVisitDuration(duration, visitDuration)) {
      setDraft(undefined);
      return;
    }
    setError(undefined);
    void editing
      .saveVisitDuration(
        attractionId,
        duration,
        (_saved, _outcome, applied) => {
          if (applied) onDurationSaved(duration);
        }
      )
      .then((failure) => setError(failure?.message));
  };
  const saveDraft = (): void => {
    if (parsed) save(parsed);
  };
  usePlanningDraft(changed, cancel);
  useSaveShortcut(saveDraft, changed);
  const allocations: Fact[] = [];
  if ("timing" in attraction) {
    const planned = elapsedMinutes(
      attraction.timing.start,
      attraction.timing.end
    );
    allocations.push(["Planned length", `${planned} min`]);
    if (attraction.groupedAttractions?.length) {
      const contributions = attraction.groupedAttractions.reduce(
        (total, member) => total + member.contributionMinutes,
        0
      );
      allocations.push(["Host allocation", `${planned - contributions} min`]);
    }
  }
  const [catalogue, setCatalogue] = useState<CatalogueRead>({
    status: "loading"
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void getAttractionById(attractionId, request.signal).then(
      (value) => {
        if (!request.signal.aborted) setCatalogue({ status: "loaded", value });
      },
      () => {
        if (!request.signal.aborted) setCatalogue({ status: "failed" });
      }
    );
    return () => request.abort();
  }, [attractionId, attempt]);
  return (
    <Dialog
      open
      onOpenChange={(_event, data) => {
        if (!data.open) cancel();
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {catalogue.status === "loaded"
              ? catalogue.value.name.name
              : attraction.name}
          </DialogTitle>
          <DialogContent className={classes.factsSections}>
            <FactsSection
              title="Trip data"
              facts={[
                ...(!sharesTime
                  ? attractionHoursFacts(workingHours, timing)
                  : []),
                ["Importance", importance],
                ["Trip note", recordedFactValue(tripNote)]
              ]}
              action={
                !changed &&
                !pending && (
                  <Button
                    appearance="secondary"
                    size="small"
                    onClick={onEditTripData}
                  >
                    Edit trip data on board
                  </Button>
                )
              }
            >
              {!sharesTime && (
                <form
                  id={formId}
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveDraft();
                  }}
                >
                  <Field
                    label="Visit duration"
                    hint="An estimate, e.g. 1h 30m-2h. Starts, planned lengths and grouped contributions stay fixed."
                    validationState={invalid ? "error" : undefined}
                    validationMessage={
                      invalid
                        ? "Enter a whole-minute duration or range, for example 45 min."
                        : undefined
                    }
                  >
                    <Input
                      value={draft ?? recorded}
                      readOnly={blocked || !!pending}
                      onChange={(_event, { value }) => {
                        setDraft(value);
                        setError(undefined);
                        if (rejection)
                          editing.discardRejection(undefined, durationEditKey);
                      }}
                    />
                  </Field>
                  {problem && (
                    <MessageBar
                      intent={pending?.recovery ? "warning" : "error"}
                    >
                      <MessageBarBody>{problem}</MessageBarBody>
                    </MessageBar>
                  )}
                </form>
              )}
            </FactsSection>
            {allocations.length > 0 && (
              <FactsSection title="Entry data" facts={allocations} />
            )}
            {!sharesTime && "contributionMinutes" in attraction && (
              <FactsSection
                title="Entry data"
                facts={[
                  [
                    "Grouped duration contribution",
                    `${attraction.contributionMinutes} min`
                  ]
                ]}
              />
            )}
            {catalogue.status === "loading" && (
              <Spinner size="tiny" label="Loading catalogue facts" />
            )}
            {catalogue.status === "failed" && (
              <MessageBar intent="error">
                <MessageBarBody>
                  The catalogue facts couldn&apos;t be loaded.
                </MessageBarBody>
                <MessageBarActions>
                  <Button
                    size="small"
                    onClick={() => {
                      setCatalogue({ status: "loading" });
                      setAttempt((count) => count + 1);
                    }}
                  >
                    Retry
                  </Button>
                </MessageBarActions>
              </MessageBar>
            )}
            {catalogue.status === "loaded" && (
              <FactsSection
                title="Catalogue facts"
                facts={catalogueFacts(catalogue.value)}
              >
                <PermanentlyClosedSince
                  closedAt={catalogue.value.permanentlyClosedAt}
                />
              </FactsSection>
            )}
          </DialogContent>
          <DialogActions>
            <Button disabled={!!pending} onClick={cancel}>
              {changed ? "Cancel" : "Close"}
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
              !sharesTime && (
                <>
                  {visitDuration && (
                    <Button
                      disabled={blocked || !!pending}
                      onClick={() => save(null)}
                    >
                      Remove visit duration
                    </Button>
                  )}
                  <Button
                    form={formId}
                    type="submit"
                    disabled={blocked || !!pending || !parsed}
                  >
                    {pending?.activity
                      ? "Saving..."
                      : parsed
                        ? `Save ${formatVisitDuration(parsed)}`
                        : "Save"}
                  </Button>
                </>
              )
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
