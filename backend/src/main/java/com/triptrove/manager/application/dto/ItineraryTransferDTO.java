package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryTransferSummary;
import com.triptrove.manager.domain.model.TransferMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ItineraryTransferDTO(
        @NotNull @Positive Long fromEntryId,
        @NotNull @Positive Long toEntryId,
        @NotEmpty List<@NotNull @Valid ItineraryTransferStepDTO> steps,
        @Size(max = 512) String note,
        @Size(min = 1, max = 255) String destinationZone) {
    public ItineraryTransferDTO(Long fromEntryId, Long toEntryId, TransferMode mode, Integer minutes, String note) {
        this(fromEntryId, toEntryId, List.of(new ItineraryTransferStepDTO(mode, BigDecimal.valueOf(minutes), null)),
                note, null);
    }

    public static ItineraryTransferDTO from(ItineraryTransferSummary transfer) {
        return new ItineraryTransferDTO(transfer.fromEntryId(), transfer.toEntryId(),
                transfer.steps().stream().map(ItineraryTransferStepDTO::from).toList(),
                transfer.note(), transfer.destinationZone());
    }

    public static List<ItineraryTransferSummary> toSummaries(List<ItineraryTransferDTO> transfers) {
        return transfers == null ? List.of() : transfers.stream()
                .map(transfer -> new ItineraryTransferSummary(transfer.fromEntryId(), transfer.toEntryId(),
                        transfer.steps().stream().map(ItineraryTransferStepDTO::toStep).toList(),
                        transfer.note(), transfer.destinationZone()))
                .toList();
    }
}
