package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.application.dto.GetItineraryResponse.AttractionEntry.GroupedAttraction;
import com.triptrove.manager.domain.model.ItineraryDetails;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.TypedItineraryEntrySummary;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TypedItineraryEntryResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long entryId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryItemKind kind,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean fixedStart,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryTimingResponse timing,
        @Schema(description = "Plain-text note owned by this entry, if recorded.") String note,
        @Schema(description = "Entered transfer to the immediately following entry, if any.") ItineraryTransferDTO outgoingTransfer,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ItineraryDetails.EntryWarning> warnings,
        @JsonInclude(JsonInclude.Include.NON_EMPTY)
        @Schema(description = "Dishes and drinks on a meal, in saved order. They share the meal's time and contribute zero minutes.")
        List<GroupedAttraction> groupedAttractions,
        @Schema(description = "Mode and route names for a transport item.") TransportRouteDTO transport,
        @Schema(description = "Shared accommodation details on both stay endpoints.") ItineraryStayResponse stay,
        @Schema(description = "Absent for main-path entries.") Long alternativeId)
        implements GetItineraryResponse.Entry {
    static TypedItineraryEntryResponse from(TypedItineraryEntrySummary entry) {
        var stay = entry.stay();
        return new TypedItineraryEntryResponse(entry.entryId(), entry.item().kind(),
                stay == null ? entry.item().displayName() : stay.booking().name(), entry.fixedStart(),
                ItineraryTimingResponse.from(entry.timing()), entry.item().note(),
                entry.outgoingTransfer() == null ? null : ItineraryTransferDTO.from(entry.outgoingTransfer()), entry.warnings(),
                entry.groupedAttractions().stream().map(GroupedAttraction::from).toList(),
                entry.item().transport() == null ? null : TransportRouteDTO.from(entry.item().transport(),
                        entry.timing().destinationZone()), stay == null ? null : ItineraryStayResponse.from(stay),
                entry.alternativeId());
    }
}
