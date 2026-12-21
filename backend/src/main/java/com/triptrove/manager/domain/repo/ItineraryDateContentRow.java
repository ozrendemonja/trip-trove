package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryDateContentSummary;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTransferLink;
import com.triptrove.manager.domain.model.ItineraryTransferStep;

import java.time.LocalDate;
import java.util.List;

public record ItineraryDateContentRow(LocalDate tripFrom, LocalDate tripTo, String initialZone, Long dayId,
                                      LocalDate date, String dayNote, Long entryId, String entryName,
                                      Boolean fixedStart, ItineraryTiming timing, ItineraryTransferLink outgoingTransferLink,
                                      Long alternativeId, ItineraryBoundaryTransfer incomingBoundary,
                                      ItineraryBoundaryTransfer outgoingBoundary, Long stayId, ItineraryItemKind itemKind,
                                      String stayName) {
    ItineraryDateContentSummary toSummary(List<ItineraryTransferStep> steps) {
        return new ItineraryDateContentSummary(tripFrom, tripTo, initialZone, dayId, date, dayNote, entryId, entryName,
                fixedStart, timing, outgoingTransferLink == null ? null : outgoingTransferLink.withSteps(steps),
                alternativeId, incomingBoundary, outgoingBoundary, stayId, itemKind, stayName);
    }
}
