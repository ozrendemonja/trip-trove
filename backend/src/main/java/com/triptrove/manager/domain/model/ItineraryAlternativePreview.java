package com.triptrove.manager.domain.model;

import java.util.List;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

public record ItineraryAlternativePreview(String name, ItineraryTiming timing,
                                          List<ItineraryTransferRemovalSummary> transfersToRemove) {
    public static void requireConfirmation(ItineraryZoneReview review, String name, ItineraryTiming timing,
                                           List<ItineraryTransferRemovalSummary> transfers) {
        if (!review.requestsAlternative()) {
            throw new BaseApiException("The new alternative needs confirmation", RESOURCE_HAS_DEPENDENCIES,
                    ItineraryDependency.ALTERNATIVE_REVIEW_REQUIRED,
                    new ItineraryAlternativePreview(name, timing, transfers));
        }
    }

    public static void rejectUnavailableAlternative(ItineraryZoneReview review) {
        if (review.requestsAlternative()) {
            throw new BaseApiException("The requested alternative is no longer available",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ALTERNATIVE_CHANGED);
        }
    }
}
