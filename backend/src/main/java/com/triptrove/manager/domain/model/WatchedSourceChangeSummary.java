package com.triptrove.manager.domain.model;

import java.util.Objects;

public record WatchedSourceChangeSummary(Field field, WatchedValue baseline, WatchedValue current, boolean restored) {
    public record WatchedValue(String canonical, String display) {
        boolean sameFactAs(WatchedValue other) {
            return Objects.equals(canonical, other.canonical)
                    && (canonical != null || Objects.equals(historicalWording(), other.historicalWording()));
        }

        public String historicalWording() {
            return canonical == null ? display : null;
        }
    }

    public enum Field {
        WORKING_HOURS, VISIT_DURATION, MUST_VISIT, IMPORTANCE, TRIP_NOTE,
        ADDRESS, LOCATION, GEOGRAPHY, MAIN_ATTRACTION, CATEGORY, TYPE, CATALOGUE_TIP,
        OPTIMAL_VISIT_PERIOD, PERMANENT_CLOSURE
    }
}
