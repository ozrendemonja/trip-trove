package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryItemLength;
import com.triptrove.manager.domain.model.ItineraryTypedItem;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalTime;

@Schema(description = "Supply exactly one of plannedMinutes and arrival. Resolve the arrival in the explicit destination zone, if any.")
public record TransportItemFields(
        @NotNull @Valid TransportRouteDTO route,
        @Schema(implementation = Integer.class, minimum = "1", maximum = "2147483647") BigDecimal plannedMinutes,
        boolean fixedStart,
        @Size(max = 512) String note,
        @Valid UpdateItineraryEntryEndRequest arrival) {
    public TransportItemFields(TransportRouteDTO route, BigDecimal plannedMinutes, boolean fixedStart, String note) {
        this(route, plannedMinutes, fixedStart, note, null);
    }

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "enter positive whole planned minutes")
    public boolean isWholeMinutes() {
        return plannedMinutes == null || ItineraryItemFields.isPositiveWholeMinutes(plannedMinutes);
    }

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "enter either planned minutes or an arrival date and time")
    public boolean isSingleTimingInput() {
        return (plannedMinutes == null) != (arrival == null);
    }

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "only positive bus, train, car, boat or flight journeys can choose a destination time zone")
    public boolean isDestinationZoneAllowed() {
        return route == null || route.destinationZone() == null || route.mode() == null
                || route.mode().permitsDestinationZone();
    }

    public ItineraryTypedItem toItem() {
        return new ItineraryTypedItem(ItineraryItemKind.TRANSPORT, null, note, route.toRoute());
    }

    public ItineraryItemLength toLength() {
        return arrival == null ? new ItineraryItemLength(plannedMinutes.intValueExact(), null, route.destinationZone())
                : new ItineraryItemLength(null, arrival.endDate().atTime(LocalTime.parse(arrival.endTime())),
                        route.destinationZone());
    }
}
