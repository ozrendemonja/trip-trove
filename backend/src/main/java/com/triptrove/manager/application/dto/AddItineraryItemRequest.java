package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryItemLength;
import com.triptrove.manager.domain.model.ItineraryItemToAdd;
import com.triptrove.manager.domain.model.ItineraryTypedItem;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public record AddItineraryItemRequest(
        @NotNull LocalDate date,
        @Schema(description = "Insert after this entry on the selected day or after the preceding entry of an alternative.")
        @Positive Long afterEntryId,
        @Schema(description = "Local start clock when the selected position does not determine one.", example = "09:00")
        @Pattern(regexp = ScheduleAttractionRequest.LOCAL_CLOCK_PATTERN) String startTime,
        @Size(max = 255) String timeZone,
        @NotNull @Schema(allowableValues = {"MEAL", "OTHER", "TRANSPORT"}) ItineraryItemKind kind,
        @Valid @Schema(description = "Fields for a meal or other item. Omit for transport.") ItineraryItemFields item,
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemoveAtInsertionPoint,
        @Valid @Schema(description = "Fields for a transport item. Omit for other kinds.") TransportItemFields transport,
        @Positive @Schema(description = "Insert before the first entry of an existing alternative, using planned minutes.")
        Long beforeEntryId) {
    public AddItineraryItemRequest(LocalDate date, Long afterEntryId, String startTime, String timeZone,
                                   ItineraryItemKind kind, ItineraryItemFields item,
                                   List<ItineraryTransferDTO> transfersToRemoveAtInsertionPoint, TransportItemFields transport) {
        this(date, afterEntryId, startTime, timeZone, kind, item, transfersToRemoveAtInsertionPoint, transport, null);
    }

    public AddItineraryItemRequest(LocalDate date, Long afterEntryId, String startTime, String timeZone,
                                   ItineraryItemKind kind, ItineraryItemFields item,
                                   List<ItineraryTransferDTO> transfersToRemoveAtInsertionPoint) {
        this(date, afterEntryId, startTime, timeZone, kind, item, transfersToRemoveAtInsertionPoint, null);
    }

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "provide only the fields for the selected item kind")
    public boolean isMatchingItemKind() {
        return kind == null || (!kind.isStayEndpoint() && (kind == ItineraryItemKind.TRANSPORT
                ? transport != null && item == null : item != null && transport == null));
    }

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "use planned minutes and omit afterEntryId and startTime when adding before the first alternative entry")
    public boolean isPrependPositionValid() {
        return beforeEntryId == null || (afterEntryId == null && startTime == null
                && (transport == null || transport.plannedMinutes() != null));
    }

    public ItineraryItemToAdd toItemToAdd() {
        var start = startTime == null ? null : LocalTime.parse(startTime);
        var transfers = ItineraryTransferDTO.toSummaries(transfersToRemoveAtInsertionPoint);
        if (kind == ItineraryItemKind.TRANSPORT) {
            return new ItineraryItemToAdd(date, afterEntryId, beforeEntryId, start, timeZone, transport.toItem(),
                    transport.toLength(), transport.fixedStart(), transfers);
        }
        return new ItineraryItemToAdd(date, afterEntryId, beforeEntryId, start, timeZone, new ItineraryTypedItem(kind, item.name(), item.note()),
                new ItineraryItemLength(item.plannedMinutes().intValueExact(), null), item.fixedStart(), transfers);
    }
}
