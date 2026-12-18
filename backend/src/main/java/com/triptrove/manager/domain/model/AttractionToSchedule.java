package com.triptrove.manager.domain.model;

import java.time.LocalTime;
import java.util.List;

public record AttractionToSchedule(Long attractionId, LocalTime start, String timeZone, VisitDuration visitDuration,
                                   String startOffset, List<ItineraryTransferSummary> transfersToRemove,
                                   Long alternativeId) {
    public enum RequiredInput {
        START, TIME_ZONE, VISIT_DURATION, CHECK_IN_START, CHECK_OUT_START
    }

    public record MissingInputs(List<RequiredInput> requiredInputs) {
    }
}
