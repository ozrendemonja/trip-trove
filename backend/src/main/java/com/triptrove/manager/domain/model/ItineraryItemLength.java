package com.triptrove.manager.domain.model;

import java.time.LocalDateTime;

public record ItineraryItemLength(Integer plannedMinutes, LocalDateTime arrival, String destinationZone) {
    public ItineraryItemLength(Integer plannedMinutes, LocalDateTime arrival) {
        this(plannedMinutes, arrival, null);
    }

    public ItineraryItemLength {
        if ((plannedMinutes == null) == (arrival == null) || (plannedMinutes != null && plannedMinutes < 1)) {
            throw new IllegalArgumentException("An item length needs either positive minutes or a local arrival");
        }
    }

    public ItineraryTiming fromStart(ItineraryTiming timing) {
        var withArrivalZone = timing.withDestinationZone(destinationZone);
        return arrival == null ? withArrivalZone.withPlannedMinutes(plannedMinutes)
                : withArrivalZone.withLocalEnd(arrival.toLocalDate(), arrival.toLocalTime());
    }
}
