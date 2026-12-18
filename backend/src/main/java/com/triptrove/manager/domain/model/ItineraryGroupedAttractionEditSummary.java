package com.triptrove.manager.domain.model;

public record ItineraryGroupedAttractionEditSummary(ItineraryGroupedAttraction member, String name, VisitDuration visitDuration,
                                                     AttractionCategory category) {
}
