package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryRemovalSummary;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryTransfer;
import com.triptrove.manager.domain.model.ItineraryTransferStep;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.NativeQuery;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface ItineraryEntryRepo extends JpaRepository<ItineraryEntry, Long> {
    Optional<ItineraryEntry> findByIdAndTripId(Long id, Long tripId);

    @Modifying
    @NativeQuery("""
            UPDATE itinerary_entry entry SET included_in_last_check = true,
                start_changed_since_check = false, planned_length_changed_since_check = false,
                fixed_start_changed_since_check = false, moved_since_check = false,
                following_starts_pushed_since_check = false, transfer_changed_since_check = false,
                group_changed_since_check = false, item_changed_since_check = false,
                watched_source_baseline = source.snapshot
            FROM (
                SELECT attraction_id, snapshot FROM trip_attraction_watched_source WHERE trip_id = :tripId
                UNION ALL SELECT NULL, NULL
            ) source
            WHERE entry.trip_id = :tripId AND entry.attraction_id IS NOT DISTINCT FROM source.attraction_id
                AND (NOT entry.included_in_last_check OR entry.start_changed_since_check OR entry.planned_length_changed_since_check
                    OR entry.fixed_start_changed_since_check OR entry.moved_since_check
                    OR entry.transfer_changed_since_check OR entry.group_changed_since_check OR entry.item_changed_since_check
                    OR entry.watched_source_baseline IS DISTINCT FROM source.snapshot)
            """)
    void markEntriesChecked(Long tripId);

    @Modifying
    @NativeQuery("""
            INSERT INTO itinerary_grouped_attraction(trip_id, attraction_id, host_entry_id, member_position,
                contribution_minutes, included_in_last_check, watched_source_baseline)
            SELECT :tripId, :attractionId, :hostEntryId, :position, :minutes,
                COALESCE(source.included_in_last_check, false), source.watched_source_baseline
            FROM (VALUES (CAST(:sourceEntryId AS BIGINT))) AS requested(entry_id)
            LEFT JOIN itinerary_entry source ON source.id = requested.entry_id
                AND source.trip_id = :tripId AND source.attraction_id = :attractionId
            WHERE requested.entry_id IS NULL OR source.id IS NOT NULL
            """)
    int addGroupedAttraction(long tripId, long attractionId, long hostEntryId, int position, int minutes,
                             Long sourceEntryId);

    @Modifying
    @NativeQuery("""
            UPDATE itinerary_grouped_attraction member
            SET included_in_last_check = true, joined_since_last_check = false, watched_source_baseline = source.snapshot
            FROM trip_attraction_watched_source source
            WHERE member.trip_id = :tripId
                AND source.trip_id = member.trip_id AND source.attraction_id = member.attraction_id
                AND (member.joined_since_last_check OR member.watched_source_baseline IS DISTINCT FROM source.snapshot)
            """)
    void markGroupedAttractionsChecked(Long tripId);

    @Modifying
    @Query("DELETE FROM ItineraryEntryRemoval removal WHERE removal.tripId = :tripId")
    void clearRemovalNoticesByTripId(Long tripId);

    @Query("""
            SELECT new com.triptrove.manager.domain.repo.ItineraryTransferReadRow(
                new com.triptrove.manager.domain.model.ItineraryTimingEditSummary(
                    entry, COALESCE(attraction.name, entry.itemDisplayName, stay.booking.name),
                    item.visitDuration, trip.from, trip.to, itinerary.timeZone,
                    COALESCE(members.lastPosition, 0), COALESCE(members.totalContribution, 0L),
                    CASE WHEN (entry.attractionId IS NULL OR (item.attractionGroup = SECONDARY AND NOT item.mustVisit))
                        AND NOT EXISTS (
                            SELECT 1 FROM ItineraryGroupedAttraction grouped
                            JOIN TripAttraction groupedItem ON groupedItem.trip.id = grouped.tripId
                                AND groupedItem.attraction.id = grouped.attractionId
                            WHERE grouped.hostEntryId = entry.id
                                AND (groupedItem.attractionGroup <> SECONDARY OR groupedItem.mustVisit)
                        ) THEN true ELSE false END, alternative, attraction.category),
                step.id.fromEntryId, step.id.position, step.mode, step.minutes, step.distanceKm)
            FROM ItineraryEntry entry
            JOIN Itinerary itinerary ON itinerary.tripId = entry.tripId
            JOIN Trip trip ON trip.id = entry.tripId
            LEFT JOIN TripAttraction item ON item.trip = trip AND item.attraction.id = entry.attractionId
            LEFT JOIN item.attraction attraction
            LEFT JOIN ItineraryStay stay ON stay.id = entry.stayId
            LEFT JOIN ItineraryAlternative alternative ON alternative.id = entry.alternativeId
            LEFT JOIN ItineraryTransferStepRow step ON step.id.fromEntryId = entry.id
            LEFT JOIN (
                SELECT member.hostEntryId AS hostId, MAX(member.position) AS lastPosition,
                    SUM(member.contributionMinutes) AS totalContribution
                FROM ItineraryGroupedAttraction member WHERE member.tripId = :tripId
                GROUP BY member.hostEntryId
            ) members ON members.hostId = entry.id
            WHERE entry.tripId = :tripId
            ORDER BY entry.timing.date, entry.alternativeId NULLS FIRST, entry.position
            """)
    List<ItineraryTransferReadRow<ItineraryTimingEditSummary>> findTimingEditRowsByTripId(Long tripId);

    default List<ItineraryTimingEditSummary> findTimingEditSummariesByTripId(Long tripId) {
        var joined = findTimingEditRowsByTripId(tripId);
        var steps = ItineraryTransferReadRow.stepsByDeparture(joined);
        var summaries = ItineraryTransferReadRow.distinctEntries(joined, row -> row.entry().getId());
        summaries.forEach(row -> row.entry().attachOutgoingTransferSteps(steps.getOrDefault(row.entry().getId(), List.of())));
        return summaries;
    }

    @Query("""
            SELECT new com.triptrove.manager.domain.repo.ItineraryTransferReadRow(
                new com.triptrove.manager.domain.model.ItineraryRemovalSummary(
                    entry, COALESCE(attraction.name, entry.itemDisplayName, stay.booking.name), itinerary.lastCheckedAt, incoming,
                    COALESCE(fromAttraction.name, incoming.itemDisplayName, fromStay.booking.name),
                    COALESCE(toAttraction.name, destination.itemDisplayName, toStay.booking.name),
                    EXISTS (SELECT 1 FROM ItineraryGroupedAttraction member WHERE member.hostEntryId = entry.id),
                    stay, emptiedAlternative),
                step.id.fromEntryId, step.id.position, step.mode, step.minutes, step.distanceKm)
            FROM ItineraryEntry entry
            JOIN Itinerary itinerary ON itinerary.tripId = entry.tripId
            LEFT JOIN Attraction attraction ON attraction.id = entry.attractionId
            LEFT JOIN ItineraryStay stay ON stay.id = entry.stayId
            LEFT JOIN ItineraryEntry incoming ON incoming.outgoingTransferLink.toEntryId = entry.id
            LEFT JOIN ItineraryTransferStepRow step ON step.id.fromEntryId IN (entry.id, incoming.id)
            LEFT JOIN Attraction fromAttraction ON fromAttraction.id = incoming.attractionId
            LEFT JOIN ItineraryStay fromStay ON fromStay.id = incoming.stayId
            LEFT JOIN ItineraryEntry destination ON destination.id = entry.outgoingTransferLink.toEntryId
            LEFT JOIN Attraction toAttraction ON toAttraction.id = destination.attractionId
            LEFT JOIN ItineraryStay toStay ON toStay.id = destination.stayId
            LEFT JOIN ItineraryAlternative emptiedAlternative ON emptiedAlternative.id = entry.alternativeId
                AND NOT EXISTS (SELECT 1 FROM ItineraryEntry retained
                    WHERE retained.tripId = entry.tripId AND retained.alternativeId = entry.alternativeId AND retained.id <> entry.id)
            WHERE entry.tripId = :tripId AND entry.id = :entryId
            """)
    List<ItineraryTransferReadRow<ItineraryRemovalSummary>> findRemovalRowsByTripIdAndEntryId(Long tripId, Long entryId);

    default Optional<ItineraryRemovalSummary> findRemovalSummaryByTripIdAndEntryId(Long tripId, Long entryId) {
        var joined = findRemovalRowsByTripIdAndEntryId(tripId, entryId);
        if (joined.isEmpty()) {
            return Optional.empty();
        }
        var summary = joined.getFirst().row();
        var steps = ItineraryTransferReadRow.stepsByDeparture(joined);
        summary.entry().attachOutgoingTransferSteps(steps.getOrDefault(summary.entry().getId(), List.of()));
        var incoming = summary.incomingTransferFromEntry();
        if (incoming != null) {
            incoming.attachOutgoingTransferSteps(steps.getOrDefault(incoming.getId(), List.of()));
        }
        return Optional.of(summary);
    }

    @Modifying
    @Query("""
            UPDATE ItineraryEntry entry SET entry.position = entry.position + :offset
            WHERE entry.tripId = :tripId AND entry.timing.date = :date AND entry.position >= :fromPosition
                AND entry.alternativeId IS NOT DISTINCT FROM :alternativeId
            """)
    void shiftPositionsFrom(Long tripId, LocalDate date, Long alternativeId, int fromPosition, int offset);

    default void saveOutgoingTransfer(ItineraryEntry departure, ItineraryTransfer replacement) {
        var before = departure.getOutgoingTransfer();
        var steps = replacement.steps();
        if (before == null || !before.steps().equals(steps)) {
            upsertTransferSteps(departure.getId(), steps.stream().map(step -> step.mode().name()).toArray(String[]::new),
                    steps.stream().map(ItineraryTransferStep::minutes).toArray(Integer[]::new),
                    steps.stream().map(ItineraryTransferStep::distanceKm).toArray(BigDecimal[]::new));
            if (before != null && steps.size() < before.steps().size()) {
                deleteTrailingTransferSteps(departure.getId(), steps.size());
            }
        }
        departure.replaceOutgoingTransfer(replacement);
    }

    @Modifying
    @NativeQuery("""
            INSERT INTO itinerary_transfer_step AS saved (from_entry_id, position, mode, minutes, distance_km)
            SELECT :fromEntryId, step.position, step.mode, step.minutes, step.distance_km
            FROM unnest(CAST(:modes AS text[]), CAST(:minutes AS integer[]), CAST(:distances AS numeric[]))
                WITH ORDINALITY AS step(mode, minutes, distance_km, position)
            ON CONFLICT (from_entry_id, position) DO UPDATE
                SET mode = EXCLUDED.mode, minutes = EXCLUDED.minutes, distance_km = EXCLUDED.distance_km
                WHERE (saved.mode, saved.minutes, saved.distance_km)
                    IS DISTINCT FROM (EXCLUDED.mode, EXCLUDED.minutes, EXCLUDED.distance_km)
            """)
    void upsertTransferSteps(long fromEntryId, String[] modes, Integer[] minutes, BigDecimal[] distances);

    @Modifying
    @NativeQuery("DELETE FROM itinerary_transfer_step WHERE from_entry_id = :fromEntryId AND position > :lastPosition")
    void deleteTrailingTransferSteps(long fromEntryId, int lastPosition);

    @Modifying
    @NativeQuery("""
            UPDATE itinerary_entry SET transfer_to_entry_id = NULL, transfer_note = NULL,
                transfer_destination_zone = NULL, transfer_changed_since_check = true
            WHERE trip_id = :tripId AND id = :fromEntryId AND transfer_to_entry_id = :toEntryId
            """)
    int disconnectTransfer(long tripId, long fromEntryId, long toEntryId);
}
