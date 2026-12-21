package com.triptrove.manager.domain.model;

import java.math.BigDecimal;
import java.util.List;

public record ItineraryTransferStep(TransferMode mode, Integer minutes, BigDecimal distanceKm) {
    public ItineraryTransferStep {
        if (mode == null || minutes == null || minutes < 0) {
            throw new IllegalArgumentException("A transfer step requires a mode and non-negative whole minutes");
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

    static long totalMinutes(List<ItineraryTransferStep> steps) {
        return steps.stream().mapToLong(ItineraryTransferStep::minutes).sum();
    }
}
