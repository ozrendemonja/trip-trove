package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.Objects;

@Embeddable
public record ItineraryTransfer(
        @Column(name = "transfer_to_entry_id") Long toEntryId,
        @Column(name = "transfer_mode") @Enumerated(EnumType.STRING) TransferMode mode,
        @Column(name = "transfer_minutes") Integer minutes,
        @Column(name = "transfer_note", length = 512) String note,
        @Column(name = "transfer_destination_zone") String destinationZone,
        @Column(name = "transfer_distance_km", precision = 12, scale = 3) BigDecimal distanceKm) {
    public ItineraryTransfer {
        if (toEntryId == null || toEntryId <= 0 || mode == null || minutes == null || minutes < 0) {
            throw new IllegalArgumentException("Transfer requires a destination, mode and non-negative whole minutes");
        }
        if (note != null && note.length() > 512) {
            throw new IllegalArgumentException("Transfer note exceeds 512 characters");
        }
        if (note != null && note.isEmpty()) {
            note = null;
        }
        if (destinationZone != null && (minutes == 0 || !mode.permitsDestinationZone())) {
            throw new IllegalArgumentException("Only a positive eligible transfer can have a destination zone");
        }
        distanceKm = normalizeDistance(distanceKm);
    }

    static BigDecimal normalizeDistance(BigDecimal distanceKm) {
        if (distanceKm == null) {
            return null;
        }
        var normalized = distanceKm.stripTrailingZeros();
        if (normalized.signum() < 0 || normalized.scale() > 3 || normalized.precision() - normalized.scale() > 9) {
            throw new IllegalArgumentException("Transfer distance is outside the supported range");
        }
        return normalized;
    }

    public static ItineraryTransfer between(ItineraryTransfer transfer, long toEntryId) {
        return transfer != null && Objects.equals(transfer.toEntryId(), toEntryId) ? transfer : null;
    }

    public boolean sameJourney(ItineraryTransfer other) {
        return other != null && toEntryId.equals(other.toEntryId) && mode == other.mode
                && minutes.equals(other.minutes) && Objects.equals(destinationZone, other.destinationZone);
    }

    public static OffsetDateTime arrivalAfter(OffsetDateTime end, ItineraryTransfer transfer) {
        return transfer == null ? end : end.plusMinutes(transfer.minutes());
    }
}
