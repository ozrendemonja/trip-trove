package com.triptrove.manager.domain.model;

import java.util.List;

public record TypedItineraryEntrySummary(long entryId, ItineraryTypedItem item, boolean fixedStart,
                                        ItineraryTiming timing, ItineraryTransferSummary outgoingTransfer,
                                        List<ItineraryDetails.EntryWarning> warnings,
                                        List<ItineraryGroupedAttractionSummary> groupedAttractions, ItineraryStayDetails stay,
                                        Long alternativeId)
        implements ItineraryDetails.EntrySummary {
}
