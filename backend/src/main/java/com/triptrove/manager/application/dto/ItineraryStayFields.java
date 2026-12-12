package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.triptrove.manager.domain.model.ItineraryStayBooking;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

public record ItineraryStayFields(
        @NotBlank @Size(max = 255) String name,
        @NotNull LocalDate arrivalDate,
        @NotNull @Schema(implementation = Integer.class, minimum = "1", maximum = "2147483647") BigDecimal nights,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String hotelCheckInFrom,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String hotelCheckOutBy,
        @Size(max = 512) String note) {
    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "enter a positive whole number of nights")
    public boolean isWholeNights() {
        return nights == null || ItineraryItemFields.isPositiveWholeMinutes(nights);
    }

    ItineraryStayBooking toBooking() {
        return new ItineraryStayBooking(name,
                hotelCheckInFrom == null ? null : LocalTime.parse(hotelCheckInFrom),
                hotelCheckOutBy == null ? null : LocalTime.parse(hotelCheckOutBy), note);
    }
}
