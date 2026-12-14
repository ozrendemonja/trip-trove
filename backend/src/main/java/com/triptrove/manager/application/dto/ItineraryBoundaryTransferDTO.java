package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.TransferMode;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ItineraryBoundaryTransferDTO(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) TransferMode mode,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int minutes,
        BigDecimal distanceKm,
        String note) {
    public static ItineraryBoundaryTransferDTO from(ItineraryBoundaryTransfer transfer) {
        return transfer == null ? null : new ItineraryBoundaryTransferDTO(
                transfer.mode(), transfer.minutes(), transfer.distanceKm(), transfer.note());
    }
}
