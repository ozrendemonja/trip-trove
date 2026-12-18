package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public record VisitDuration(
        @Column(name = "visit_duration_min_minutes") int minimumMinutes,
        @Column(name = "visit_duration_max_minutes") int maximumMinutes) {
    public VisitDuration {
        if (minimumMinutes < 0 || maximumMinutes < minimumMinutes) {
            throw new IllegalArgumentException("Invalid visit duration range");
        }
    }

    public boolean contains(int minutes) {
        return minimumMinutes <= minutes && minutes <= maximumMinutes;
    }
}
