package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonAutoDetect;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryTransferStep;
import com.triptrove.manager.domain.model.TransferMode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

@JsonAutoDetect(isGetterVisibility = JsonAutoDetect.Visibility.NONE)
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
public record ItineraryTransferStepDTO(
        @NotNull TransferMode mode,
        @NotNull @Schema(implementation = Integer.class, minimum = "0", maximum = "2147483647") BigDecimal minutes,
        @DecimalMin("0") @Digits(integer = 9, fraction = 3)
        @Schema(description = "Optional entered distance in kilometres, to metre precision.") BigDecimal distanceKm) {
    @Schema(hidden = true)
    @AssertTrue(message = "enter non-negative whole transfer minutes")
    public boolean isWholeMinutes() {
        return isNonNegativeWholeMinutes(minutes);
    }

    static boolean isNonNegativeWholeMinutes(BigDecimal minutes) {
        return minutes == null || (minutes.signum() >= 0
                && minutes.compareTo(BigDecimal.valueOf(Integer.MAX_VALUE)) <= 0
                && minutes.stripTrailingZeros().scale() <= 0);
    }

    static ItineraryTransferStepDTO from(ItineraryTransferStep step) {
        return new ItineraryTransferStepDTO(step.mode(), BigDecimal.valueOf(step.minutes()), step.distanceKm());
    }

    ItineraryTransferStep toStep() {
        return new ItineraryTransferStep(mode, minutes.intValueExact(), distanceKm);
    }
}
