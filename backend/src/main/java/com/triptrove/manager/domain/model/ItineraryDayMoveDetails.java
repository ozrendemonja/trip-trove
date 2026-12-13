package com.triptrove.manager.domain.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL;
import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

public record ItineraryDayMoveDetails(@Schema(requiredMode = REQUIRED) boolean swap,
        @Schema(requiredMode = REQUIRED) boolean blocked,
        @Schema(requiredMode = REQUIRED) List<StartChoice> startChoices,
        @Schema(requiredMode = REQUIRED) List<StayChange> stays,
        @Schema(requiredMode = REQUIRED) List<ItineraryZonePreview.EntryChange> timings,
        @JsonInclude(NON_NULL) String confirmation) {
    public record StartChoice(@Schema(requiredMode = REQUIRED) long entryId, @Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED) LocalDate date, @Schema(requiredMode = REQUIRED) String clock,
            @Schema(requiredMode = REQUIRED) List<ItineraryZoneStartChoices.Option> options) {
    }

    public record StayChange(@Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED) LocalDate previousArrival, @Schema(requiredMode = REQUIRED) long previousNights,
            @Schema(requiredMode = REQUIRED) LocalDate arrival, @Schema(requiredMode = REQUIRED) long nights) {
    }

    public ItineraryDayMoveDetails confirmable(List<?> baseline) {
        var parts = new ArrayList<Object>(baseline);
        parts.add(this);
        return new ItineraryDayMoveDetails(swap, blocked, startChoices, stays, timings,
                ItineraryZonePreview.fingerprint(parts.toArray()));
    }
}
