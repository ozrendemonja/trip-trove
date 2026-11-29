package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.AttractionToSchedule;
import com.triptrove.manager.domain.model.ItineraryZoneReview;

import java.time.LocalDate;

public interface ItineraryScheduling {
    void scheduleAttractionOnDay(Long tripId, LocalDate date, AttractionToSchedule attraction, ItineraryZoneReview review);
}
