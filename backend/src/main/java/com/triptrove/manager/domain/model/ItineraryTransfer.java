package com.triptrove.manager.domain.model;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;

public record ItineraryTransfer(Long toEntryId, List<ItineraryTransferStep> steps, String note, String destinationZone) {
    public ItineraryTransfer {
        if (toEntryId == null || toEntryId <= 0 || steps == null || steps.isEmpty()) {
            throw new IllegalArgumentException("A transfer requires a destination and at least one step");
        }
        steps = List.copyOf(steps);
        if (note != null && note.length() > 512) {
            throw new IllegalArgumentException("Transfer note exceeds 512 characters");
        }
        if (note != null && note.isEmpty()) {
            note = null;
        }
        if (destinationZone != null && steps.stream().noneMatch(step ->
                step.minutes() > 0 && step.mode().permitsDestinationZone())) {
            throw new IllegalArgumentException("A destination zone requires a positive eligible transfer step");
        }
    }

    public long minutes() {
        return ItineraryTransferStep.totalMinutes(steps);
    }

    public static ItineraryTransfer between(ItineraryTransfer transfer, long toEntryId) {
        return transfer != null && Objects.equals(transfer.toEntryId(), toEntryId) ? transfer : null;
    }

    public boolean sameJourney(ItineraryTransfer other) {
        if (other == null || !toEntryId.equals(other.toEntryId) || !Objects.equals(destinationZone, other.destinationZone)
                || steps.size() != other.steps.size()) {
            return false;
        }
        for (int index = 0; index < steps.size(); index++) {
            var before = other.steps.get(index);
            var after = steps.get(index);
            if (before.mode() != after.mode() || !before.minutes().equals(after.minutes())) {
                return false;
            }
        }
        return true;
    }

    public static OffsetDateTime arrivalAfter(OffsetDateTime end, ItineraryTransfer transfer) {
        return transfer == null ? end : end.plusMinutes(transfer.minutes());
    }
}
