package com.triptrove.manager.application.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

import java.time.LocalDate;
import java.util.List;

public record ExtractGroupedAttractionRequest(
        @NotNull LocalDate date,
        @Positive @Schema(description = "Entry to insert before, or omit to insert last.") Long beforeEntryId,
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN)
        @Schema(description = "Local start clock when the destination path has no entries on the selected day.", example = "09:00")
        String startTime,
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemoveAtInsertionPoint,
        @Positive @Schema(description = "Existing alternative in the trip; omit for the main path.")
        Long alternativeId) {
    public ExtractGroupedAttractionRequest(LocalDate date, Long beforeEntryId, String startTime,
                                           List<ItineraryTransferDTO> transfersToRemoveAtInsertionPoint) {
        this(date, beforeEntryId, startTime, transfersToRemoveAtInsertionPoint, null);
    }
}
