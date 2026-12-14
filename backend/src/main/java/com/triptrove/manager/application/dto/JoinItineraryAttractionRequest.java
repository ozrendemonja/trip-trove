package com.triptrove.manager.application.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;

public record JoinItineraryAttractionRequest(
        @NotNull @Positive Long attractionId,
        @Positive
        @Schema(description = "ID of the attraction's own itinerary entry to remove when it joins the host.")
        Long sourceEntryId,
        @Schema(description = "Optional duration correction for an unscheduled member of an attraction entry. Omit for meals.")
        @Size(max = 64) String visitDuration,
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemoveWithSourceEntry,
        @Size(max = 64) String boundaryApproval) {
    public JoinItineraryAttractionRequest(Long attractionId, Long sourceEntryId, String visitDuration,
                                          List<ItineraryTransferDTO> transfersToRemoveWithSourceEntry) {
        this(attractionId, sourceEntryId, visitDuration, transfersToRemoveWithSourceEntry, null);
    }

    @AssertTrue(message = "omit visitDuration when sourceEntryId is set")
    @Schema(hidden = true)
    public boolean isDurationCorrectionForUnscheduledAttraction() {
        return sourceEntryId == null || visitDuration == null;
    }
}
