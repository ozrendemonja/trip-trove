package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryMovedDayDetails;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

public record ItineraryMovedDayResponse(
        @Schema(requiredMode = REQUIRED) LocalDate fromDate,
        @Schema(requiredMode = REQUIRED) List<LocalDate> departedDates,
        @Schema(requiredMode = REQUIRED) List<MovedDayClockChange> clockChanges,
        @Schema(requiredMode = REQUIRED) List<MovedDayStayChange> stayChanges) {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record MovedDayClockChange(
            @Schema(requiredMode = REQUIRED) long entryId,
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED) String previousStart,
            @Schema(requiredMode = REQUIRED) String previousEnd,
            @Schema(requiredMode = REQUIRED) String previousZone,
            @Schema(requiredMode = REQUIRED) String start,
            @Schema(requiredMode = REQUIRED) String end,
            @Schema(requiredMode = REQUIRED) String zone,
            @Schema(requiredMode = REQUIRED) boolean startChanged,
            @Schema(requiredMode = REQUIRED) boolean endChanged,
            @Schema(description = "False for the first occurrence, true for the second; absent for an unambiguous start.")
            Boolean secondStartOccurrence,
            String afterEntry) {
        private static MovedDayClockChange from(ItineraryMovedDayDetails.ClockChange change) {
            var before = change.before().timing();
            var after = change.after().timing();
            return new MovedDayClockChange(change.entryId(), change.name(), before.start().toString(), before.end().toString(),
                    before.zone(), after.start().toString(), after.end().toString(), after.zone(),
                    change.startChanged(), change.endChanged(), after.secondStartOccurrence(), change.afterEntry());
        }
    }

    public record MovedDayStayChange(
            @Schema(requiredMode = REQUIRED) long stayId,
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED) LocalDate previousArrival,
            @Schema(requiredMode = REQUIRED) long previousNights,
            @Schema(requiredMode = REQUIRED) LocalDate arrival,
            @Schema(requiredMode = REQUIRED) long nights) {
        private static MovedDayStayChange from(ItineraryMovedDayDetails.StayChange change) {
            return new MovedDayStayChange(change.stayId(), change.name(), change.previousArrival(), change.previousNights(),
                    change.arrival(), change.nights());
        }
    }

    static ItineraryMovedDayResponse from(ItineraryMovedDayDetails move) {
        if (move == null) return null;
        return new ItineraryMovedDayResponse(move.fromDate(), move.departedDates(),
                move.clockChanges().stream().map(MovedDayClockChange::from).toList(),
                move.stayChanges().stream().map(MovedDayStayChange::from).toList());
    }
}
