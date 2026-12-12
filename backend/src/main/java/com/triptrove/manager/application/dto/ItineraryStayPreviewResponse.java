package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryStayPreview;
import com.triptrove.manager.domain.model.ItineraryZonePreview;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ItineraryStayPreviewResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String approval,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryStayPreview.Action action,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate arrivalDate,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int nights,
        ItineraryStayPreview.RemovedNotes removedNotes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ItineraryZonePreview.EntryChange> entries,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ItineraryTransferRemovalResponse> transfersToRemove,
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<ItineraryBoundaryRemovalResponse.Transfer> boundaryTransfersToRemove) {
    public static ItineraryStayPreviewResponse from(ItineraryStayPreview preview) {
        return new ItineraryStayPreviewResponse(preview.approval(), preview.action(), preview.name(), preview.arrivalDate(),
                preview.nights(), preview.removedNotes(), preview.entries(),
                preview.transfersToRemove().stream().map(ItineraryTransferRemovalResponse::from).toList(),
                preview.boundaryTransfersToRemove().stream().map(ItineraryBoundaryRemovalResponse.Transfer::from).toList());
    }
}
