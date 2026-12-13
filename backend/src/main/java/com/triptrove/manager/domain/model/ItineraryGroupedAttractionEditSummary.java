package com.triptrove.manager.domain.model;

public record ItineraryGroupedAttractionEditSummary(ItineraryGroupedAttraction member, String name, String visitDuration,
                                                     AttractionCategory category) {
}
