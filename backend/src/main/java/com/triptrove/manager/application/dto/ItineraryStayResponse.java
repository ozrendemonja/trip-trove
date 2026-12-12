package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryStayDetails;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ItineraryStayResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long stayId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate arrivalDate,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int nights,
        String hotelCheckInFrom, String hotelCheckOutBy, String note) {
    static ItineraryStayResponse from(ItineraryStayDetails stay) {
        var booking = stay.booking();
        return new ItineraryStayResponse(stay.stayId(), stay.arrivalDate(), stay.nights(),
                booking.hotelCheckInFrom() == null ? null : booking.hotelCheckInFrom().toString(),
                booking.hotelCheckOutBy() == null ? null : booking.hotelCheckOutBy().toString(), booking.note());
    }
}
