package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.util.Map;

public record TripRangeChange(LocalDate from, LocalDate to, TripRangeIntent intent,
                              Map<Long, Occurrence> occurrences, String confirmation) {
    public enum Occurrence {
        FIRST, SECOND
    }

    public TripRangeChange {
        if (from == null || to == null || to.isBefore(from)) {
            throw new IllegalArgumentException("Invalid proposed trip dates: " + from + " to " + to);
        }
        occurrences = Map.copyOf(occurrences);
    }
}
