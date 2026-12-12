package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonAutoDetect;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.TransferMode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

@JsonAutoDetect(isGetterVisibility = JsonAutoDetect.Visibility.NONE)
@Schema(additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
public record UpdateItineraryBoundaryTransferRequest(
        @NotNull TransferMode mode,
        @NotNull @Schema(implementation = Integer.class, minimum = "0", maximum = "2147483647") BigDecimal minutes,
        @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal distanceKm,
        @Size(max = 512) String note) {
    @Schema(hidden = true)
    @AssertTrue(message = "enter non-negative whole transfer minutes")
    public boolean isWholeMinutes() {
        return UpdateItineraryTransferRequest.isNonNegativeWholeMinutes(minutes);
    }

    public ItineraryBoundaryTransfer toTransfer() {
        return new ItineraryBoundaryTransfer(mode, minutes.intValueExact(), distanceKm, note);
    }
}
