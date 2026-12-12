package com.triptrove.manager.domain.model;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

import java.math.BigDecimal;

@Embeddable
public record ItineraryBoundaryTransfer(@Enumerated(EnumType.STRING) TransferMode mode, Integer minutes,
                                       BigDecimal distanceKm, String note) {
    public ItineraryBoundaryTransfer {
        if (mode == null || minutes == null || minutes < 0) {
            throw new IllegalArgumentException("Boundary transfer requires a mode and non-negative minutes");
        }
        if (distanceKm != null) {
            distanceKm = distanceKm.stripTrailingZeros();
            if (distanceKm.signum() < 0 || distanceKm.scale() > 3 || distanceKm.precision() - distanceKm.scale() > 9) {
                throw new IllegalArgumentException("Boundary transfer distance is outside the supported range");
            }
        }
        if (note != null && note.length() > 512) {
            throw new IllegalArgumentException("Boundary transfer note exceeds 512 characters");
        }
        if ("".equals(note)) {
            note = null;
        }
    }

    public enum Direction {
        INCOMING, OUTGOING
    }

    public static int minutesOf(ItineraryBoundaryTransfer transfer) {
        return transfer == null ? 0 : transfer.minutes();
    }
}
