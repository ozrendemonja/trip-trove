package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.VisitDuration;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.util.List;

public record JoinItineraryAttractionRequest(
        @NotNull @Positive Long attractionId,
        @Positive
        @Schema(description = "ID of the attraction's own itinerary entry to remove when it joins the host.")
        Long sourceEntryId,
        @Schema(description = "Optional missing estimate for an unscheduled attraction. Omit for scheduled sources "
                + "and for Food or Drink joining a Meal, Eatery or Beverage Spot.")
        @JsonInclude(JsonInclude.Include.NON_NULL)
        @JsonDeserialize(using = VisitDurationCorrectionDeserializer.class)
        @Valid VisitDurationDTO visitDuration,
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemoveWithSourceEntry,
        @Size(max = 64) String boundaryApproval) {
    public JoinItineraryAttractionRequest(Long attractionId, Long sourceEntryId, VisitDurationDTO visitDuration,
                                          List<ItineraryTransferDTO> transfersToRemoveWithSourceEntry) {
        this(attractionId, sourceEntryId, visitDuration, transfersToRemoveWithSourceEntry, null);
    }

    @AssertTrue(message = "omit visitDuration when sourceEntryId is set")
    @Schema(hidden = true)
    public boolean isDurationCorrectionForUnscheduledAttraction() {
        return sourceEntryId == null || visitDuration == null;
    }

    public VisitDuration toVisitDuration() {
        return visitDuration == null ? null : visitDuration.toDomain();
    }
}
