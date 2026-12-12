package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;

import java.time.LocalDate;
import java.util.Objects;

record ItineraryPath(LocalDate date, Long alternativeId) {
    static ItineraryPath main(LocalDate date) {
        return new ItineraryPath(date, null);
    }

    static ItineraryPath of(ItineraryTimingEditSummary entry) {
        return new ItineraryPath(entry.timing().date(), entry.alternativeId());
    }

    boolean contains(ItineraryTimingEditSummary entry) {
        return date.equals(entry.timing().date()) && sameRoute(entry);
    }

    boolean sameRoute(ItineraryTimingEditSummary entry) {
        return Objects.equals(alternativeId, entry.alternativeId());
    }
}
