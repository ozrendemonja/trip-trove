package com.triptrove.manager.domain.model;

import java.util.List;

public record ItineraryTransferSummary(long fromEntryId, long toEntryId, List<ItineraryTransferStep> steps,
                                       String note, String destinationZone) {
    public ItineraryTransferSummary {
        steps = List.copyOf(steps);
    }

    public ItineraryTransferSummary(long fromEntryId, ItineraryTransfer transfer) {
        this(fromEntryId, transfer.toEntryId(), transfer.steps(), transfer.note(), transfer.destinationZone());
    }

    public long minutes() {
        return ItineraryTransferStep.totalMinutes(steps);
    }
}
