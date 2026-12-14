import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Select
} from "@fluentui/react-components";
import { MoreHorizontal16Regular } from "@fluentui/react-icons";
import { useRef, useState, type ReactElement } from "react";
import type {
  GetItineraryResponse,
  MoveItineraryEntryRequest,
  RemoveItineraryEntryRequest
} from "../../clients/manager";
import { useClasses } from "./Itinerary.styles";
import { GroupDissolutionDetails } from "./ItineraryGroupActions";
import {
  transfersForEntryRemoval,
  TransfersToRemoveList
} from "./ItineraryTransfer";
import { localClock, utcOffsetLabel } from "./itineraryClocks";
import {
  canJoinAlternative,
  destinationPathsOnDay,
  entriesOnRoute,
  isAttractionEntry,
  isStayEndpoint,
  type DayPath
} from "./itineraryEntries";
import { usePlanningDraft } from "./useTripPlanningWorkspace";

type Day = GetItineraryResponse["days"][number];
type Entry = Day["entries"][number];

export function ItineraryEntryActions({
  entry,
  day,
  index,
  days,
  blocked,
  removing,
  onRemovingChange,
  onEditTiming,
  formatDate,
  onMove,
  onRemove
}: {
  entry: Entry;
  day: DayPath;
  index: number;
  days: readonly Day[];
  blocked: boolean;
  removing: boolean;
  onRemovingChange: (open: boolean) => void;
  onEditTiming: (anchor: HTMLButtonElement) => void;
  formatDate: (date: string) => string;
  onMove: (position: MoveItineraryEntryRequest) => void;
  onRemove: (removal?: RemoveItineraryEntryRequest) => void;
}): ReactElement {
  const classes = useClasses();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [moving, setMoving] = useState(false);
  const dialog = removing ? "remove" : moving ? "move" : undefined;
  const [destination, setDestination] = useState("");
  const [beforeEntryId, setBeforeEntryId] = useState<number>();
  const [alternativeId, setAlternativeId] = useState<number>();
  const destinationDay = days.find(
    (candidate) => candidate.date === destination
  );
  const attraction = isAttractionEntry(entry);
  const stay = isStayEndpoint(entry);
  const destinationPaths = destinationDay
    ? destinationPathsOnDay(destinationDay, days).filter(
        (path) => path.alternativeId === undefined || canJoinAlternative(entry)
      )
    : [];
  const destinationPath = destinationPaths.find(
    (path) => path.alternativeId === alternativeId
  );
  const canMoveStayOnDay = stay && destinationPathsOnDay(day, days).length > 1;
  const groupedAttractions = entry.groupedAttractions;
  const groupTransfers = (() => {
    if (!groupedAttractions?.length || dialog !== "remove") return [];
    const route = entriesOnRoute(days, day);
    return transfersForEntryRemoval(route, route.indexOf(entry));
  })();
  const selectDefaultPosition = (date: string): void => {
    setDestination(date);
    setAlternativeId(date === day.date ? day.alternativeId : undefined);
    setBeforeEntryId(
      date === day.date ? day.entries[index + 1]?.entryId : undefined
    );
  };
  const close = (): void => {
    setMoving(false);
    if (removing) onRemovingChange(false);
    menuButton.current?.focus();
  };
  usePlanningDraft(dialog !== undefined, close);

  return (
    <>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button
            ref={menuButton}
            appearance="subtle"
            size="small"
            icon={<MoreHorizontal16Regular />}
            aria-label={`Actions for ${entry.name}`}
            disabledFocusable={blocked}
          />
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem
              disabled={index === 0 || blocked}
              onClick={() =>
                onMove({
                  date: day.date,
                  alternativeId: day.alternativeId,
                  beforeEntryId: day.entries[index - 1]?.entryId
                })
              }
            >
              Move up
            </MenuItem>
            <MenuItem
              disabled={index === day.entries.length - 1 || blocked}
              onClick={() =>
                onMove({
                  date: day.date,
                  alternativeId: day.alternativeId,
                  beforeEntryId: day.entries[index + 2]?.entryId
                })
              }
            >
              Move down
            </MenuItem>
            {(!stay || canMoveStayOnDay) && (
              <MenuItem
                disabled={blocked}
                onClick={() => {
                  selectDefaultPosition(
                    (!stay &&
                      days.find((candidate) => candidate.date !== day.date)
                        ?.date) ||
                      day.date
                  );
                  setMoving(true);
                }}
              >
                {stay ? "Move to path..." : "Move to day..."}
              </MenuItem>
            )}
            <MenuItem
              aria-haspopup="dialog"
              disabled={blocked}
              onClick={() =>
                menuButton.current && onEditTiming(menuButton.current)
              }
            >
              Edit timing...
            </MenuItem>
            <MenuItem
              disabled={blocked}
              onClick={() => (stay ? onRemove() : onRemovingChange(true))}
            >
              {stay ? "Remove whole stay..." : "Remove from itinerary"}
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <Dialog
        open={dialog !== undefined}
        onOpenChange={(_event, data) => {
          if (!data.open) close();
        }}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>
              {dialog === "move"
                ? `Move ${entry.name} to ${stay ? "path" : "day"}`
                : `Remove ${entry.name}?`}
            </DialogTitle>
            <DialogContent className={classes.positionFields}>
              {dialog === "move" ? (
                <>
                  {!stay && (
                    <Field label="Day">
                      <Select
                        value={destination}
                        onChange={(_event, { value }) =>
                          selectDefaultPosition(value)
                        }
                      >
                        {days.map(({ date }) => (
                          <option key={date} value={date}>
                            {formatDate(date)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  {destinationPaths.length > 1 && (
                    <Field label="Path">
                      <Select
                        value={alternativeId ?? ""}
                        onChange={(_event, { value }) => {
                          setAlternativeId(value ? Number(value) : undefined);
                          setBeforeEntryId(undefined);
                        }}
                      >
                        {destinationPaths.map((path) => (
                          <option
                            key={path.alternativeId ?? "main"}
                            value={path.alternativeId ?? ""}
                          >
                            {path.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  <Field label="Position">
                    <Select
                      value={beforeEntryId ?? ""}
                      onChange={(_event, { value }) =>
                        setBeforeEntryId(value ? Number(value) : undefined)
                      }
                    >
                      <option value="">
                        {alternativeId === undefined
                          ? "End of day"
                          : "Last on this day"}
                      </option>
                      {destinationPath?.entries
                        .filter((item) => item.entryId !== entry.entryId)
                        .map(({ entryId, name }) => (
                          <option key={entryId} value={entryId}>
                            Before {name}
                          </option>
                        ))}
                    </Select>
                  </Field>
                </>
              ) : groupedAttractions?.length ? (
                <div>
                  <p>
                    This removes the entry on {formatDate(day.date)}.{" "}
                    {attraction
                      ? "The attraction stays on your trip board."
                      : "The meal and its note will be removed."}
                  </p>
                  <GroupDissolutionDetails members={groupedAttractions} />
                  {groupTransfers.length > 0 && (
                    <>
                      <p>These transfers will also be removed:</p>
                      <TransfersToRemoveList transfers={groupTransfers} />
                    </>
                  )}
                </div>
              ) : attraction ? (
                <>The attraction stays on your trip board.</>
              ) : (
                <>This removes the item and its note from the itinerary.</>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={close}>
                Cancel
              </Button>
              {dialog === "move" ? (
                <Button
                  appearance="primary"
                  disabled={blocked || !destinationPath}
                  onClick={() => {
                    close();
                    onMove({ date: destination, beforeEntryId, alternativeId });
                  }}
                >
                  Move entry
                </Button>
              ) : (
                <Button
                  appearance="primary"
                  disabled={blocked}
                  onClick={() => {
                    close();
                    onRemove(
                      groupedAttractions?.length
                        ? {
                            groupedAttractionIdsToRemove:
                              groupedAttractions.map(
                                ({ attractionId }) => attractionId
                              ),
                            transfersToRemove: groupTransfers.length
                              ? groupTransfers.map(({ transfer }) => transfer)
                              : undefined
                          }
                        : undefined
                    );
                  }}
                >
                  Remove entry
                </Button>
              )}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}

export function MoveStartChoice({
  entry,
  offsets,
  onChoose,
  onCancel
}: {
  entry: Entry;
  offsets: readonly string[];
  onChoose: (offset: string) => void;
  onCancel: () => void;
}): ReactElement {
  return (
    <Dialog
      open
      onOpenChange={(_event, data) => {
        if (!data.open) onCancel();
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Choose a start for {entry.name}</DialogTitle>
          <DialogContent>
            This start clock occurs twice. Both times fit the chosen position.
          </DialogContent>
          <DialogActions>
            <Button onClick={onCancel}>Cancel</Button>
            {offsets.map((offset) => (
              <Button key={offset} onClick={() => onChoose(offset)}>
                {localClock(entry.timing.start)} {utcOffsetLabel(offset)}
              </Button>
            ))}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
