package com.triptrove.manager.domain.model;

import java.time.LocalDate;

public record ItineraryDateContentSummary(LocalDate tripFrom, LocalDate tripTo, String initialZone, Long dayId,
                                          LocalDate date, String dayNote,
                                          Long entryId, String entryName, Boolean fixedStart, ItineraryTiming timing,
                                          ItineraryTransfer outgoingTransfer, Long alternativeId,
                                          ItineraryBoundaryTransfer incomingBoundary, ItineraryBoundaryTransfer outgoingBoundary,
                                          Long stayId, ItineraryItemKind itemKind, String stayName) {
}
