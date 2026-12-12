package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.triptrove.manager.domain.model.ItineraryStayBooking;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.time.LocalDate;
import java.time.LocalTime;

public record ItineraryStayFields(
        @NotBlank @Size(max = 255) String name,
        @NotNull LocalDate arrivalDate,
        @NotNull @JsonDeserialize(using = NightCountDeserializer.class)
        @Schema(minimum = "1", maximum = "2147483647") Integer nights,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String checkInFrom,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String checkOutBy,
        @Size(max = 512) String note) {
    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "enter a positive whole number of nights")
    public boolean isWholeNights() {
        return nights == null || nights > 0;
    }

    ItineraryStayBooking toBooking() {
        return new ItineraryStayBooking(name,
                checkInFrom == null ? null : LocalTime.parse(checkInFrom),
                checkOutBy == null ? null : LocalTime.parse(checkOutBy), note);
    }

    static final class NightCountDeserializer extends ValueDeserializer<Integer> {
        @Override
        public Integer deserialize(JsonParser parser, DeserializationContext context) {
            if (!parser.isExpectedNumberIntToken()) {
                return context.reportInputMismatch(Integer.class, "Expected a JSON integer for the number of nights");
            }
            return parser.getIntValue();
        }
    }
}
