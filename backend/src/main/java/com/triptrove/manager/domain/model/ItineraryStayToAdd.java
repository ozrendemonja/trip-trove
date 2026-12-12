package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.time.LocalTime;

public record ItineraryStayToAdd(ItineraryStayBooking booking, LocalDate arrival, int nights, Long beforeEntryId,
                                 LocalTime checkInStart, LocalTime checkOutStart, String timeZone,
                                 Long alternativeId) {
}
