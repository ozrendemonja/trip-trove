package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.ItineraryTransferSummary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;

public record RemoveItineraryEntryRequest(
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemove,
        List<@NotNull @Positive Long> groupedAttractionIdsToRemove,
        @Size(max = 64) String boundaryApproval) {
    public RemoveItineraryEntryRequest(List<ItineraryTransferDTO> transfersToRemove, List<Long> groupedAttractionIdsToRemove) {
        this(transfersToRemove, groupedAttractionIdsToRemove, null);
    }

    public RemoveItineraryEntryRequest(List<ItineraryTransferDTO> transfersToRemove) {
        this(transfersToRemove, null);
    }

    public List<ItineraryTransferSummary> transferSummariesToRemove() {
        return ItineraryTransferDTO.toSummaries(transfersToRemove);
    }
}
