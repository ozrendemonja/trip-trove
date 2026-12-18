package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.AttractionToSchedule.RequiredInput;

import java.time.LocalDateTime;
import java.util.List;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;

public record SchedulingSummary(Long tripAttractionId, TripAttractionGroup group, LocalDateTime permanentlyClosedAt,
                                VisitDuration visitDuration, Long groupedUnderEntryId, String name, boolean mustVisit,
                                AttractionCategory category) {
    public boolean ifPassingBy() {
        return TripAttraction.isIfPassingBy(group, mustVisit);
    }

    public void requireEligible(boolean movingScheduledAttraction) {
        if (!TripAttraction.isEligibleForScheduling(group, movingScheduledAttraction ? null : permanentlyClosedAt)) {
            throw new BaseApiException("Attraction is not eligible for scheduling", ITINERARY_ATTRACTION_INELIGIBLE);
        }
    }

    public VisitDuration resolveVisitDuration(VisitDuration requestedDuration) {
        if (requestedDuration != null && visitDuration != null) {
            throw new BaseApiException("Scheduling can correct only an unusable source duration",
                    ITINERARY_DURATION_ALREADY_VALID);
        }
        var resolved = requestedDuration == null ? visitDuration : requestedDuration;
        if (resolved == null) {
            throw new BaseApiException(ITINERARY_INPUT_REQUIRED, new MissingInputs(List.of(RequiredInput.VISIT_DURATION)));
        }
        return resolved;
    }
}
