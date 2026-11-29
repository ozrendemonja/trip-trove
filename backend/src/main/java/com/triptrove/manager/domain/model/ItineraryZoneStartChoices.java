package com.triptrove.manager.domain.model;

import java.util.List;

public record ItineraryZoneStartChoices(Long entryId, String name, List<Option> options) {
    public record Option(String zone, String offset) {
        public static Option from(ItineraryTiming timing) {
            return new Option(timing.zone(), timing.start().getOffset().getId());
        }
    }

    public static BaseApiException required(Long entryId, String name, List<ItineraryTiming> candidates) {
        return new BaseApiException("The local start has multiple valid positions or occurrences",
                BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ZONE_START_CHOICE_REQUIRED,
                new ItineraryZoneStartChoices(entryId, name, candidates.stream().map(Option::from).toList()));
    }
}
