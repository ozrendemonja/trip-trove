package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.ItineraryAlternativePreview;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

public record ItineraryAlternativePreviewResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryTimingResponse timing,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ItineraryTransferRemovalResponse> transfersToRemove) {
    public static ItineraryAlternativePreviewResponse from(ItineraryAlternativePreview preview) {
        return new ItineraryAlternativePreviewResponse(preview.name(),
                ItineraryTimingResponse.from(preview.timing()),
                preview.transfersToRemove().stream().map(ItineraryTransferRemovalResponse::from).toList());
    }
}
