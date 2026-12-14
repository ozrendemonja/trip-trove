package com.triptrove.manager.domain.model;

import java.util.Set;

public record ItineraryDayContentsApproval(String dayNote, Set<EntryToRemove> entriesToRemove, Set<Long> keptStayEndpointIds,
        Set<ItineraryTransferSummary> transfersToRemove, Set<EndingAlternative> endingAlternatives) {

    public record EntryToRemove(long entryId, String name, String note, Set<Long> groupedAttractionIds) {
    }

    public record EndingAlternative(long alternativeId, String boundaryRemovalApproval) {
    }
}
