package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonAutoDetect;
import com.triptrove.manager.domain.model.ItineraryTransfer;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.TransferMode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

@JsonAutoDetect(isGetterVisibility = JsonAutoDetect.Visibility.NONE)
@Schema(additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
public record UpdateItineraryTransferRequest(
        @NotEmpty List<@NotNull @Valid ItineraryTransferStepDTO> steps,
        @Size(max = 512) String note,
        @Size(min = 1, max = 255) String destinationZone) {
    public UpdateItineraryTransferRequest(TransferMode mode, BigDecimal minutes, String note) {
        this(mode, minutes, note, null);
    }

    public UpdateItineraryTransferRequest(TransferMode mode, BigDecimal minutes, String note, String destinationZone) {
        this(mode, minutes, note, destinationZone, null);
    }

    public UpdateItineraryTransferRequest(TransferMode mode, BigDecimal minutes, String note,
                                          String destinationZone, BigDecimal distanceKm) {
        this(List.of(new ItineraryTransferStepDTO(mode, minutes, distanceKm)), note, destinationZone);
    }

    @Schema(hidden = true)
    @AssertTrue(message = "only positive bus, train, car, boat or flight journeys can choose a destination time zone")
    public boolean isDestinationZoneAllowed() {
        return destinationZone == null || steps != null && steps.stream().anyMatch(step ->
                step != null && step.minutes() != null && step.minutes().signum() > 0
                        && step.mode() != null && step.mode().permitsDestinationZone());
    }

    public ItineraryTransfer toTransfer(long toEntryId) {
        var zone = destinationZone == null ? null : ItineraryTiming.requireNamedZone(destinationZone.strip()).getId();
        return new ItineraryTransfer(toEntryId, steps.stream().map(ItineraryTransferStepDTO::toStep).toList(), note, zone);
    }
}
