package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.triptrove.manager.domain.model.VisitDuration;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import tools.jackson.databind.annotation.JsonDeserialize;

@Schema(description = "Inclusive whole-minute bounds; maxMinutes must be at least minMinutes.")
public record VisitDurationDTO(
        @NotNull @PositiveOrZero @JsonDeserialize(using = JsonIntegerDeserializer.class)
        @Schema(minimum = "0") Integer minMinutes,
        @NotNull @PositiveOrZero @JsonDeserialize(using = JsonIntegerDeserializer.class)
        @Schema(minimum = "0") Integer maxMinutes) {
    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "Maximum visit duration must be at least the minimum")
    public boolean isOrdered() {
        return minMinutes == null || maxMinutes == null || minMinutes <= maxMinutes;
    }

    public VisitDuration toDomain() {
        return new VisitDuration(minMinutes, maxMinutes);
    }

    public static VisitDurationDTO from(VisitDuration duration) {
        return duration == null ? null : new VisitDurationDTO(duration.minimumMinutes(), duration.maximumMinutes());
    }

    static VisitDurationDTO fromWatchedValue(String value) {
        var prefix = "minutes:";
        if (value == null) return null;
        if (!value.startsWith(prefix)) {
            throw new IllegalArgumentException("Expected a canonical watched visit duration");
        }
        var bounds = value.substring(prefix.length()).split(":", -1);
        if (bounds.length != 2) {
            throw new IllegalArgumentException("Expected two minute bounds in the watched visit duration");
        }
        return from(new VisitDuration(Integer.parseInt(bounds[0]), Integer.parseInt(bounds[1])));
    }
}
