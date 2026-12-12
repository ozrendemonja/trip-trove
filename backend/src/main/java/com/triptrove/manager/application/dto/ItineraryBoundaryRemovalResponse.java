package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ItineraryBoundaryRemovalResponse(
        String approval,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Transfer> transfers) {
    public record Transfer(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long alternativeId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Direction direction,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryBoundaryTransferDTO transfer) {
        static Transfer from(ItineraryBoundaryRemovalPreview.Transfer loss) {
            return new Transfer(loss.alternativeId(), loss.direction(), ItineraryBoundaryTransferDTO.from(loss.transfer()));
        }
    }

    public static ItineraryBoundaryRemovalResponse from(ItineraryBoundaryRemovalPreview preview) {
        return new ItineraryBoundaryRemovalResponse(preview.approval(), preview.transfers().stream().map(Transfer::from).toList());
    }
}
