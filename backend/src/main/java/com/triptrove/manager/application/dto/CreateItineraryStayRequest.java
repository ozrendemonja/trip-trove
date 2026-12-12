package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.ItineraryStayToAdd;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalTime;

public record CreateItineraryStayRequest(
        @Valid @NotNull ItineraryStayFields stay,
        @Positive @Schema(description = "Insert check-in before this entry, or omit to insert at the end.") Long beforeEntryId,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String checkInStart,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String checkOutStart,
        @Size(max = 255) String timeZone,
        @Positive @Schema(description = "Existing alternative for check-in; omit for the main path.")
        Long alternativeId) {
    public CreateItineraryStayRequest(ItineraryStayFields stay, Long beforeEntryId, String checkInStart,
                                       String checkOutStart, String timeZone) {
        this(stay, beforeEntryId, checkInStart, checkOutStart, timeZone, null);
    }

    public ItineraryStayToAdd toStayToAdd() {
        return new ItineraryStayToAdd(stay.toBooking(), stay.arrivalDate(), stay.nights(), beforeEntryId,
                checkInStart == null ? null : LocalTime.parse(checkInStart),
                checkOutStart == null ? null : LocalTime.parse(checkOutStart), timeZone, alternativeId);
    }
}
