package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryDayGroupedAttractionSummary;
import com.triptrove.manager.domain.model.ItineraryGroupedAttraction;
import com.triptrove.manager.domain.model.ItineraryGroupedAttractionEditSummary;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface ItineraryGroupedAttractionRepo extends JpaRepository<ItineraryGroupedAttraction, Long> {
    List<ItineraryGroupedAttraction> findAllByTripIdAndHostEntryIdOrderByPosition(long tripId, long hostEntryId);

    @Query("""
            SELECT member.attractionId FROM ItineraryGroupedAttraction member
            WHERE member.tripId = :tripId AND member.hostEntryId = :hostEntryId
            """)
    List<Long> findAttractionIdsByTripIdAndHostEntryId(long tripId, long hostEntryId);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.ItineraryDayGroupedAttractionSummary(
                member.hostEntryId, member.attractionId)
            FROM ItineraryGroupedAttraction member
            JOIN ItineraryEntry host ON host.id = member.hostEntryId
            WHERE member.tripId = :tripId AND host.timing.date = :date
            """)
    List<ItineraryDayGroupedAttractionSummary> findDayGroupedAttractionSummariesByTripIdAndDate(long tripId, LocalDate date);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.ItineraryGroupedAttractionEditSummary(
                member, attraction.name, item.visitDuration, attraction.category)
            FROM ItineraryGroupedAttraction member
            JOIN Attraction attraction ON attraction.id = member.attractionId
            JOIN TripAttraction item ON item.trip.id = member.tripId AND item.attraction.id = member.attractionId
            WHERE member.tripId = :tripId AND member.hostEntryId = :hostEntryId AND member.attractionId = :attractionId
            """)
    Optional<ItineraryGroupedAttractionEditSummary> findEditSummaryByTripIdAndHostEntryIdAndAttractionId(
            long tripId, long hostEntryId, long attractionId);
}
