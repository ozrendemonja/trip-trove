package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.ItineraryStayToEdit;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record UpdateItineraryStayRequest(
        @Valid @NotNull ItineraryStayFields stay,
        @Valid @Schema(description = "Omit to propose the end of a new arrival date.") Position checkInPosition,
        @Valid @Schema(description = "Omit to propose the beginning of a new check-out date.") Position checkOutPosition,
        @Size(max = 512) String checkInNote,
        @Size(max = 512) String checkOutNote) {
    public record Position(
            @Positive @Schema(description = "Insert before this entry, or omit to insert at the end.") Long beforeEntryId) {
    }

    public ItineraryStayToEdit toStayToEdit() {
        return new ItineraryStayToEdit(stay.toBooking(), stay.arrivalDate(), stay.nights().intValueExact(),
                toPosition(checkInPosition), toPosition(checkOutPosition), checkInNote, checkOutNote);
    }

    private static ItineraryStayToEdit.Position toPosition(Position position) {
        return position == null ? null : new ItineraryStayToEdit.Position(position.beforeEntryId());
    }
}
