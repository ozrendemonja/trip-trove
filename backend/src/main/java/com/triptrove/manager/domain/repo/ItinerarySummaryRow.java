package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTransferLink;

import java.time.LocalDate;

public record ItinerarySummaryRow(LocalDate tripStart, LocalDate tripEnd, String timeZone, LocalDate itineraryDate,
                                  Long entryId, Long attractionId, String attractionName, Integer position,
                                  Boolean fixedStart, ItineraryTiming timing, ItineraryTransferLink outgoingTransferLink,
                                  Long alternativeId, ItineraryBoundaryTransfer incomingBoundary,
                                  ItineraryBoundaryTransfer outgoingBoundary) {
}
