package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.ItineraryDetails.EntryWarning;

import java.util.List;

public record ItineraryGroupedAttractionSummary(long attractionId, String name, TripAttractionGroup attractionGroup,
                                                boolean mustVisit, AttractionCategory category, String infoFrom,
                                                int contributionMinutes, String workingHours, VisitDuration visitDuration,
                                                String tripNote, List<EntryWarning> warnings) {
}
