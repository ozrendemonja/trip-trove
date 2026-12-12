package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public record ItineraryItemToAdd(LocalDate date, Long afterEntryId, Long beforeEntryId, LocalTime start, String timeZone,
                                ItineraryTypedItem item, ItineraryItemLength length, boolean fixedStart,
                                List<ItineraryTransferSummary> transfersToRemoveAtInsertionPoint) {
}
