package com.triptrove.manager.domain.model;

public record ItineraryAlternativeSummary(long alternativeId, ItineraryAlternativePeriod period,
                                          Split split, Long reunionEntryId,
                                          ItineraryBoundaryTransfer incomingTransfer, ItineraryBoundaryTransfer outgoingTransfer) {
    public record Split(long entryId, Position position) {
        public enum Position {
            DURING, AFTER
        }
    }
}
