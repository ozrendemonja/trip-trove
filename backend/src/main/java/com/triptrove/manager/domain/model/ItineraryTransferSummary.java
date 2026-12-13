package com.triptrove.manager.domain.model;

import java.math.BigDecimal;

public record ItineraryTransferSummary(long fromEntryId, long toEntryId, TransferMode mode, int minutes,
                                      String note, String destinationZone, BigDecimal distanceKm) {
    public ItineraryTransferSummary {
        distanceKm = ItineraryTransfer.normalizeDistance(distanceKm);
    }

    public ItineraryTransferSummary(long fromEntryId, ItineraryTransfer transfer) {
        this(fromEntryId, transfer.toEntryId(), transfer.mode(), transfer.minutes(), transfer.note(),
                transfer.destinationZone(), transfer.distanceKm());
    }
}
