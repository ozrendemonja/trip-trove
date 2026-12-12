package com.triptrove.manager.domain.model;

import java.time.LocalDate;

public record ItineraryStayToEdit(ItineraryStayBooking booking, LocalDate arrival, int nights,
                                  Position checkInPosition, Position checkOutPosition,
                                  String checkInNote, String checkOutNote) {
    public record Position(Long beforeEntryId) {
    }
}
