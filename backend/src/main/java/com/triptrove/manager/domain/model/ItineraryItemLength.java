package com.triptrove.manager.domain.model;

import java.time.LocalDateTime;

public record ItineraryItemLength(Integer plannedMinutes, LocalDateTime arrival) {
    public ItineraryItemLength {
        if ((plannedMinutes == null) == (arrival == null) || (plannedMinutes != null && plannedMinutes < 1)) {
            throw new IllegalArgumentException("An item length needs either positive minutes or a local arrival");
        }
    }

    public ItineraryTiming fromStart(ItineraryTiming timing) {
        return arrival == null ? timing.withPlannedMinutes(plannedMinutes)
                : timing.withLocalEnd(arrival.toLocalDate(), arrival.toLocalTime());
    }
}
