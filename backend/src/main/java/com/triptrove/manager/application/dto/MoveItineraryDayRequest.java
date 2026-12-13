package com.triptrove.manager.application.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

import java.time.LocalDate;
import java.util.Map;

public record MoveItineraryDayRequest(@NotNull LocalDate targetDate,
        Map<@NotNull @Positive Long, @NotBlank String> startOffsets,
        @Pattern(regexp = "[0-9a-f]{64}") String confirmation, boolean reviewOnly) {
    public MoveItineraryDayRequest(LocalDate targetDate) {
        this(targetDate, null, null, false);
    }
}
