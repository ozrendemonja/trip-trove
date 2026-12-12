package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalTime;

@Embeddable
public record ItineraryStayBooking(
        @Column(nullable = false) String name,
        @Column(name = "hotel_check_in_from") @JdbcTypeCode(SqlTypes.LOCAL_TIME) LocalTime hotelCheckInFrom,
        @Column(name = "hotel_check_out_by") @JdbcTypeCode(SqlTypes.LOCAL_TIME) LocalTime hotelCheckOutBy,
        @Column(length = 512) String note) {
    public ItineraryStayBooking {
        if (name == null || name.isBlank() || name.length() > 255) {
            throw new IllegalArgumentException("A stay requires a name of at most 255 characters");
        }
        name = name.strip();
        if (note != null && note.length() > 512) {
            throw new IllegalArgumentException("A stay note must not exceed 512 characters");
        }
        if ("".equals(note)) {
            note = null;
        }
    }
}
