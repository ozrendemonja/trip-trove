package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.TransferMode;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.math.BigDecimal;

@Entity
@Immutable
@Table(name = "itinerary_transfer_step")
public class ItineraryTransferStepRow {
    @EmbeddedId
    private ItineraryTransferStepId id;

    @Enumerated(EnumType.STRING)
    @Column(name = "mode", nullable = false)
    private TransferMode mode;

    @Column(name = "minutes", nullable = false)
    private Integer minutes;

    @Column(name = "distance_km", precision = 12, scale = 3)
    private BigDecimal distanceKm;

    protected ItineraryTransferStepRow() {
    }
}
