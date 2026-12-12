package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;

@Entity
@Table(name = "itinerary_stay")
public class ItineraryStay {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Getter
    private Long id;

    @Column(name = "trip_id", nullable = false)
    private long tripId;

    @Embedded
    @Getter
    private ItineraryStayBooking booking;

    protected ItineraryStay() {
    }

    public ItineraryStay(long tripId, ItineraryStayBooking booking) {
        this.tripId = tripId;
        this.booking = booking;
    }

    public boolean replaceBooking(ItineraryStayBooking replacement) {
        if (booking.equals(replacement)) {
            return false;
        }
        booking = replacement;
        return true;
    }
}
