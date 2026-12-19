package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ScrollPosition;
import com.triptrove.manager.domain.model.Trip;
import com.triptrove.manager.domain.model.TripOverviewSummary;
import jakarta.transaction.Transactional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.NativeQuery;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TripRepo extends JpaRepository<Trip, Long> {
    List<Trip> findByName(String tripName);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.TripOverviewSummary(
                trip.id, trip.name, trip.from, trip.to, coalesce(trip.updatedOn, trip.createdOn), trip.archived,
                EXISTS (SELECT 1 FROM ItineraryEntry entry WHERE entry.tripId = trip.id),
                EXISTS (SELECT 1 FROM ItineraryDay day WHERE day.itinerary.tripId = trip.id AND day.note IS NOT NULL))
            FROM Trip trip
            WHERE trip.id = :id
            """)
    Optional<TripOverviewSummary> findOverviewSummaryById(Long id);

    default boolean deleteIfEmpty(Long tripId) {
        return deleteEmptyTrip(tripId) == 1;
    }

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            DELETE FROM Trip trip
            WHERE trip.id = :tripId
              AND NOT EXISTS (SELECT attraction.id FROM TripAttraction attraction WHERE attraction.trip.id = trip.id)
            """)
    int deleteEmptyTrip(Long tripId);

    default boolean existsByNameAndDatesBetween(String name, LocalDate startDate, LocalDate endDate) {
        return existsByNameAndDatesBetween(name, startDate, endDate, null);
    }

    @Query("""
                SELECT CASE WHEN EXISTS (
                    SELECT t
                    FROM Trip t
                    WHERE t.name = :name
                      AND t.id IS DISTINCT FROM :excludedTripId
                      AND (
                            t.from BETWEEN :startDate AND :endDate
                         OR t.to   BETWEEN :startDate AND :endDate
                      )
                ) THEN TRUE ELSE FALSE END
            """)
    boolean existsByNameAndDatesBetween(String name, LocalDate startDate, LocalDate endDate, Long excludedTripId);

    @Query("""
            SELECT t FROM Trip t
            WHERE t.from <= :date AND t.to >= :date
            ORDER BY t.createdOn DESC
            """)
    List<Trip> findAllContainingDate(LocalDate date);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
                DELETE FROM TripAttraction ta
                WHERE ta.trip.id = :tripId
                  AND ta.attraction.id = :attractionId
                  AND NOT EXISTS (SELECT 1 FROM ItineraryEntry entry
                      WHERE entry.tripId = :tripId AND entry.attractionId = :attractionId)
                  AND NOT EXISTS (SELECT 1 FROM ItineraryGroupedAttraction member
                      WHERE member.tripId = :tripId AND member.attractionId = :attractionId)
            """)
    int deleteUnscheduledTripAttraction(Long tripId, Long attractionId);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @NativeQuery("""
                UPDATE trip
                SET archived = COALESCE((
                    SELECT COUNT(*) > 0
                       AND COUNT(*) FILTER (WHERE ta.rating IS NULL) = 0
                    FROM trip_attraction ta
                    WHERE ta.trip_id = trip.id
                      AND ta.attraction_group <> 'EXCLUDED'
                ), FALSE)
                WHERE id = :tripId
            """)
    int recomputeArchived(Long tripId);

    @Query("""
            SELECT t FROM Trip t
            WHERE coalesce(t.updatedOn, t.createdOn) > :#{#afterTrip.updatedOn}
               OR (coalesce(t.updatedOn, t.createdOn) = :#{#afterTrip.updatedOn} AND t.id > :#{#afterTrip.elementId})
            ORDER BY coalesce(t.updatedOn, t.createdOn) ASC, t.id ASC
            """)
    List<Trip> findOldestAfter(ScrollPosition afterTrip, Limit limit);

    @Query("""
            SELECT t FROM Trip t
            WHERE coalesce(t.updatedOn, t.createdOn) < :#{#beforeTrip.updatedOn}
               OR (coalesce(t.updatedOn, t.createdOn) = :#{#beforeTrip.updatedOn} AND t.id < :#{#beforeTrip.elementId})
            ORDER BY coalesce(t.updatedOn, t.createdOn) DESC, t.id DESC
            """)
    List<Trip> findNewestBefore(ScrollPosition beforeTrip, Limit limit);

    @Query("""
            SELECT t FROM Trip t
            ORDER BY coalesce(t.updatedOn, t.createdOn) ASC, t.id ASC
            """)
    List<Trip> findAllOrderByOldest(Limit limit);

    @Query("""
            SELECT t FROM Trip t
            ORDER BY coalesce(t.updatedOn, t.createdOn) DESC, t.id DESC
            """)
    List<Trip> findAllOrderByNewest(Limit limit);

}