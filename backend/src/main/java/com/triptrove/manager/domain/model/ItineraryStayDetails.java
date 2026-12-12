package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

public record ItineraryStayDetails(long stayId, LocalDate arrivalDate, int nights, ItineraryStayBooking booking) {
    public static ItineraryStayDetails between(long stayId, LocalDate arrivalDate, LocalDate checkOutDate,
                                               ItineraryStayBooking booking) {
        if (arrivalDate == null || checkOutDate == null || !arrivalDate.isBefore(checkOutDate) || booking == null) {
            throw new IllegalStateException("Stay " + stayId + " has an invalid endpoint pair");
        }
        return new ItineraryStayDetails(stayId, arrivalDate, Math.toIntExact(ChronoUnit.DAYS.between(arrivalDate, checkOutDate)),
                booking);
    }
}
