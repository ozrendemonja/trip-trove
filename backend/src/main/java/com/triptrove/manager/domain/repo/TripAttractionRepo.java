package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.AttractionVisit;
import com.triptrove.manager.domain.model.AttractionVisitFlag;
import com.triptrove.manager.domain.model.SchedulingSummary;
import com.triptrove.manager.domain.model.TripAttraction;
import com.triptrove.manager.domain.model.TripAttractionDetails;
import com.triptrove.manager.domain.model.VisitDuration;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

public interface TripAttractionRepo extends JpaRepository<TripAttraction, Long> {
    boolean existsByTripId(Long tripId);

    boolean existsByTripIdAndAttractionId(Long tripId, Long attractionId);

    Optional<TripAttraction> findByTripIdAndAttractionId(Long tripId, Long attractionId);

    @EntityGraph(attributePaths = "visitDuration")
    @Query("SELECT item FROM TripAttraction item WHERE item.trip.id = :tripId AND item.attraction.id = :attractionId")
    Optional<TripAttraction> findForDurationUpdateByTripIdAndAttractionId(Long tripId, Long attractionId);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.SchedulingSummary(
                item.id, item.attractionGroup, attraction.permanentlyClosedAt, item.visitDuration, member.hostEntryId,
                attraction.name, item.mustVisit, attraction.category)
            FROM TripAttraction item
            JOIN item.attraction attraction
            LEFT JOIN ItineraryGroupedAttraction member
                ON member.tripId = item.trip.id AND member.attractionId = attraction.id
            WHERE item.trip.id = :tripId AND attraction.id = :attractionId
            """)
    Optional<SchedulingSummary> findSchedulingSummaryByTripIdAndAttractionId(Long tripId, Long attractionId);

    default void correctSchedulingDuration(long tripAttractionId, VisitDuration visitDuration) {
        findById(tripAttractionId).orElseThrow().setVisitDuration(visitDuration);
        flush(); // The new placement's baseline must include the corrected duration.
    }

    @EntityGraph(attributePaths = {"trip", "attraction.country", "attraction.region", "attraction.city", "attraction.main", "attraction.informationProvider"})
    @Query("""
            SELECT ta
            FROM TripAttraction ta
            WHERE ta.trip.id = :tripId
            ORDER BY ta.boardPosition, ta.id
            """)
    List<TripAttraction> findBoardAttractionsByTripId(@Param("tripId") Long tripId);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.TripAttractionDetails(
                    a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                    main.name, a.address, a.category, a.type, a.isTraditional, a.tip,
                    a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod, a.permanentlyClosedAt,
                    ta.status, ta.rating, ta.note, ta.reviewNote, ta.attractionGroup, ta.mustVisit,
                    ta.workingHours, ta.visitDuration, ta.wouldVisitAgain)
            FROM TripAttraction ta
            JOIN ta.attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            WHERE ta.trip.id = :tripId
            ORDER BY ta.boardPosition, ta.id
            """)
    List<TripAttractionDetails> findBoardDetailsByTripId(Long tripId);

    @Query("SELECT MAX(ta.boardPosition) FROM TripAttraction ta WHERE ta.trip.id = :tripId")
    Optional<BigDecimal> findLastBoardPositionByTripId(@Param("tripId") Long tripId);

    @Query("""
                SELECT COUNT(DISTINCT ta.attraction.country)
                FROM TripAttraction ta
                WHERE ta.attraction.mustVisit = true
                AND ta.status = VISITED
            """)
    int countDistinctVisitedCountries();

    @Query("""
                SELECT new com.triptrove.manager.domain.model.AttractionVisit(
                        ta.attraction.id,
                        ta.trip.id,
                        ta.trip.name,
                        ta.trip.from,
                        ta.trip.to,
                        ta.rating,
                        ta.reviewNote,
                        ta.wouldVisitAgain)
                FROM TripAttraction ta
                WHERE ta.status = com.triptrove.manager.domain.model.TripAttractionStatus.VISITED
                AND ta.attraction.id IN :attractionIds
                AND ta.trip.id <> :currentTripId
                ORDER BY ta.trip.to DESC
            """)
    List<AttractionVisit> findVisitHistory(@Param("attractionIds") List<Long> attractionIds, @Param("currentTripId") Long currentTripId);

    @Query("""
                SELECT new com.triptrove.manager.domain.model.AttractionVisitFlag(
                        ta.attraction.id,
                        ta.wouldVisitAgain)
                FROM TripAttraction ta
                WHERE ta.status = com.triptrove.manager.domain.model.TripAttractionStatus.VISITED
                AND ta.attraction.id IN :attractionIds
                AND ta.trip.to = (
                    SELECT MAX(latestVisit.trip.to)
                    FROM TripAttraction latestVisit
                    WHERE latestVisit.status = com.triptrove.manager.domain.model.TripAttractionStatus.VISITED
                    AND latestVisit.attraction.id = ta.attraction.id
                )
            """)
    List<AttractionVisitFlag> findLatestVisitFlags(@Param("attractionIds") List<Long> attractionIds);
}
