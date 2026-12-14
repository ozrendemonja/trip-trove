package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import jakarta.persistence.AttributeOverride;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import lombok.Getter;

import java.util.Objects;

@Entity
@Table(name = "itinerary_alternative")
@Getter
public class ItineraryAlternative {
    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "itinerary_alternative_seq")
    @SequenceGenerator(name = "itinerary_alternative_seq", sequenceName = "itinerary_alternative_id_seq", allocationSize = 1)
    private Long id;

    @Column(name = "trip_id", nullable = false)
    private long tripId;

    @Embedded
    @AttributeOverride(name = "mode", column = @Column(name = "incoming_mode"))
    @AttributeOverride(name = "minutes", column = @Column(name = "incoming_minutes"))
    @AttributeOverride(name = "distanceKm", column = @Column(name = "incoming_distance_km", precision = 12, scale = 3))
    @AttributeOverride(name = "note", column = @Column(name = "incoming_note", length = 512))
    private ItineraryBoundaryTransfer incomingTransfer;

    @Embedded
    @AttributeOverride(name = "mode", column = @Column(name = "outgoing_mode"))
    @AttributeOverride(name = "minutes", column = @Column(name = "outgoing_minutes"))
    @AttributeOverride(name = "distanceKm", column = @Column(name = "outgoing_distance_km", precision = 12, scale = 3))
    @AttributeOverride(name = "note", column = @Column(name = "outgoing_note", length = 512))
    private ItineraryBoundaryTransfer outgoingTransfer;

    protected ItineraryAlternative() {
    }

    public ItineraryAlternative(long tripId) {
        this.tripId = tripId;
    }

    public ItineraryBoundaryTransfer transfer(Direction direction) {
        return direction == Direction.INCOMING ? incomingTransfer : outgoingTransfer;
    }

    public boolean replaceTransfer(Direction direction, ItineraryBoundaryTransfer replacement) {
        if (Objects.equals(transfer(direction), replacement)) {
            return false;
        }
        switch (direction) {
            case INCOMING -> incomingTransfer = replacement;
            case OUTGOING -> outgoingTransfer = replacement;
        }
        return true;
    }
}
