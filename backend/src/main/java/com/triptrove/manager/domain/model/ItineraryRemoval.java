package com.triptrove.manager.domain.model;

import java.util.List;

public record ItineraryRemoval(long entryId, List<ItineraryTransferSummary> transfersToRemove,
                              List<Long> groupedAttractionIdsToRemove, ItineraryZoneReview zoneReview,
                              String boundaryApproval) {
    public ItineraryRemoval(long entryId, List<ItineraryTransferSummary> transfersToRemove,
                            List<Long> groupedAttractionIdsToRemove) {
        this(entryId, transfersToRemove, groupedAttractionIdsToRemove, ItineraryZoneReview.NONE, null);
    }

    public ItineraryRemoval withZoneReview(ItineraryZoneReview review) {
        return new ItineraryRemoval(entryId, transfersToRemove, groupedAttractionIdsToRemove, review, boundaryApproval);
    }
}
