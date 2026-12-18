package com.triptrove.manager.domain.model;

import java.time.LocalDate;

public record ItineraryTimingEditSummary(ItineraryEntry entry, String name, VisitDuration visitDuration,
                                         LocalDate tripStart, LocalDate tripEnd, String itineraryZone,
                                         int lastMemberPosition, long contributionMinutes,
                                         ItineraryTiming proposedTiming, Long alternativeId, boolean alternativeEligible,
                                         ItineraryAlternative alternative) {
    public ItineraryTimingEditSummary(ItineraryEntry entry, String name, VisitDuration visitDuration,
                                      LocalDate tripStart, LocalDate tripEnd, String itineraryZone,
                                      int lastMemberPosition, long contributionMinutes) {
        this(entry, name, visitDuration, tripStart, tripEnd, itineraryZone, lastMemberPosition, contributionMinutes,
                entry.getTypedItem() != null);
    }

    public ItineraryTimingEditSummary(ItineraryEntry entry, String name, VisitDuration visitDuration,
                                      LocalDate tripStart, LocalDate tripEnd, String itineraryZone,
                                      int lastMemberPosition, long contributionMinutes, boolean alternativeEligible) {
        this(entry, name, visitDuration, tripStart, tripEnd, itineraryZone, lastMemberPosition, contributionMinutes,
                alternativeEligible, null);
    }

    public ItineraryTimingEditSummary(ItineraryEntry entry, String name, VisitDuration visitDuration,
                                      LocalDate tripStart, LocalDate tripEnd, String itineraryZone,
                                      int lastMemberPosition, long contributionMinutes, boolean alternativeEligible,
                                      ItineraryAlternative alternative) {
        this(entry, name, visitDuration, tripStart, tripEnd, itineraryZone, lastMemberPosition, contributionMinutes,
                null, entry.getAlternativeId(), alternativeEligible, alternative);
    }

    public ItineraryTiming timing() {
        return proposedTiming == null ? entry.getTiming() : proposedTiming;
    }

    public ItineraryTimingEditSummary withTiming(ItineraryTiming timing) {
        return new ItineraryTimingEditSummary(entry, name, visitDuration, tripStart, tripEnd,
                itineraryZone, lastMemberPosition, contributionMinutes, timing, alternativeId, alternativeEligible, alternative);
    }

    public ItineraryTimingEditSummary onAlternative(Long destination) {
        return new ItineraryTimingEditSummary(entry, name, visitDuration, tripStart, tripEnd,
                itineraryZone, lastMemberPosition, contributionMinutes, proposedTiming, destination, alternativeEligible,
                alternative != null && alternative.getId().equals(destination) ? alternative : null);
    }
}
