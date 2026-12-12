package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

public record ItineraryStayPreview(String approval, Action action, String name, LocalDate arrivalDate, int nights,
                                  RemovedNotes removedNotes, List<ItineraryZonePreview.EntryChange> entries,
                                  List<ItineraryTransferRemovalSummary> transfersToRemove) {
    public enum Action { ADD, EDIT, REMOVE }

    public record RemovedNotes(String stay, String checkIn, String checkOut) {
    }

    public static void requireApproval(ItineraryZoneReview review, Action action, String name, LocalDate arrivalDate, int nights,
            RemovedNotes removedNotes, List<ItineraryZonePreview.EntryChange> entries,
            List<ItineraryTransferRemovalSummary> transfers, Object operation) {
        var approval = ItineraryZonePreview.fingerprint(action, name, arrivalDate, nights, removedNotes, entries, transfers,
                operation);
        if (!Objects.equals(approval, review.approval())) {
            throw new BaseApiException("The linked stay change needs review", RESOURCE_HAS_DEPENDENCIES,
                    ItineraryDependency.STAY_REVIEW_REQUIRED,
                    new ItineraryStayPreview(approval, action, name, arrivalDate, nights, removedNotes, entries, transfers));
        }
    }
}
