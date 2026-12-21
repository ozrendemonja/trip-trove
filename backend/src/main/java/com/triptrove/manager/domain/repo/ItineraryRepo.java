package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.Itinerary;
import com.triptrove.manager.domain.model.ItineraryAlternativePeriod;
import com.triptrove.manager.domain.model.ItineraryAlternativeSummary;
import com.triptrove.manager.domain.model.ItineraryAlternativeSummary.Split;
import com.triptrove.manager.domain.model.ItineraryDateContentSummary;
import com.triptrove.manager.domain.model.ItineraryDay;
import com.triptrove.manager.domain.model.ItineraryDayEditSummary;
import com.triptrove.manager.domain.model.ItineraryDaySummary;
import com.triptrove.manager.domain.model.ItineraryDetails;
import com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary;
import com.triptrove.manager.domain.model.ItineraryDetails.EntrySummary;
import com.triptrove.manager.domain.model.ItineraryDetails.UnscheduledAttractionSummary;
import com.triptrove.manager.domain.model.ItineraryEntrySummary;
import com.triptrove.manager.domain.model.ItinerarySchedulingEntrySummary;
import com.triptrove.manager.domain.model.ItinerarySummary;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTransferStep;
import com.triptrove.manager.domain.model.TripAttractionGroup;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.NativeQuery;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SequencedMap;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.TripAttractionGroup.PRIMARY;
import static com.triptrove.manager.domain.model.TripAttractionGroup.SECONDARY;
import static com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary.Reason.DAY_CONTENTS_MOVED;
import static com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary.Reason.TRIP_DATES_CHANGED;

public interface ItineraryRepo extends JpaRepository<Itinerary, Long> {
    @Modifying
    @Query("UPDATE Itinerary itinerary SET itinerary.timeZone = :timeZone WHERE itinerary.tripId = :tripId")
    int changeInitialZone(long tripId, String timeZone);

    @Modifying(flushAutomatically = true)
    @NativeQuery("""
            UPDATE itinerary SET last_checked_at = :checkedAt, dates_changed_since_check = FALSE, day_moves_since_check = 0
            WHERE trip_id = :tripId
              AND itinerary_day_move_check_context(trip_id, time_zone, last_checked_at,
                  dates_changed_since_check, day_moves_since_check) = :checkContext
            """)
    int recordCheck(Long tripId, Instant checkedAt, String checkContext);

    @Modifying
    @Query("""
            UPDATE ItineraryDay day SET day.moveNotice = NULL
            WHERE day.itinerary.tripId = :tripId AND day.moveNotice IS NOT NULL
            """)
    void clearMovedDayNotices(Long tripId);

    @Modifying
    @Query("""
            UPDATE Itinerary itinerary SET itinerary.dayMovesSinceCheck = itinerary.dayMovesSinceCheck + 1
            WHERE itinerary.tripId = :tripId
            """)
    void markDayContentsMoved(Long tripId);

    @Query("""
            SELECT itinerary FROM Itinerary itinerary
            LEFT JOIN FETCH itinerary.days
            WHERE itinerary.tripId = :tripId
            """)
    Optional<Itinerary> findWithDaysByTripId(Long tripId);

    @Query("SELECT day FROM ItineraryDay day WHERE day.itinerary.tripId = :tripId AND day.date = :date")
    Optional<ItineraryDay> findDayByTripIdAndDate(Long tripId, LocalDate date);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.ItineraryDayEditSummary(day, itinerary.lastCheckedAt IS NOT NULL)
            FROM ItineraryDay day JOIN day.itinerary itinerary
            WHERE itinerary.tripId = :tripId AND day.date IN :dates
            """)
    List<ItineraryDayEditSummary> findDayEditSummariesByTripIdAndDateIn(Long tripId, List<LocalDate> dates);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.ItineraryDayEditSummary(day, itinerary.lastCheckedAt IS NOT NULL)
            FROM ItineraryDay day JOIN day.itinerary itinerary
            WHERE itinerary.tripId = :tripId AND day.date = :date
            """)
    Optional<ItineraryDayEditSummary> findDayEditSummaryByTripIdAndDate(long tripId, LocalDate date);

    @Query("""
            SELECT new com.triptrove.manager.domain.repo.ItineraryTransferReadRow(
                new com.triptrove.manager.domain.repo.ItinerarySummaryRow(
                    trip.from, trip.to, itinerary.timeZone, day.date, entry.id, entry.attractionId,
                    COALESCE(attraction.name, entry.itemDisplayName, stay.booking.name),
                    entry.position, entry.fixedStart, entry.timing, entry.outgoingTransferLink, entry.alternativeId,
                    alternative.incomingTransfer, alternative.outgoingTransfer),
                step.id.fromEntryId, step.id.position, step.mode, step.minutes, step.distanceKm)
            FROM Itinerary itinerary
            JOIN itinerary.trip trip
            LEFT JOIN itinerary.days day
            LEFT JOIN ItineraryEntry entry ON entry.tripId = itinerary.tripId AND entry.timing.date = day.date
            LEFT JOIN ItineraryTransferStepRow step ON step.id.fromEntryId = entry.id
            LEFT JOIN ItineraryAlternative alternative ON alternative.id = entry.alternativeId
            LEFT JOIN Attraction attraction ON attraction.id = entry.attractionId
            LEFT JOIN ItineraryStay stay ON stay.id = entry.stayId
            WHERE itinerary.tripId = :tripId
            """)
    List<ItineraryTransferReadRow<ItinerarySummaryRow>> findSummaryRowsByTripId(Long tripId);

    default Optional<ItinerarySummary> findSummaryByTripId(Long tripId) {
        var joined = findSummaryRowsByTripId(tripId);
        if (joined.isEmpty()) {
            return Optional.empty();
        }
        var rows = ItineraryTransferReadRow.distinctEntries(joined, ItinerarySummaryRow::entryId);
        var steps = ItineraryTransferReadRow.stepsByDeparture(joined);

        var entriesByDate = new HashMap<LocalDate, List<ItinerarySchedulingEntrySummary>>();
        for (var row : rows) {
            if (row.itineraryDate() != null) {
                var entries = entriesByDate.computeIfAbsent(row.itineraryDate(), ignored -> new ArrayList<>());
                if (row.entryId() != null) {
                    var link = row.outgoingTransferLink();
                    entries.add(new ItinerarySchedulingEntrySummary(row.entryId(), row.attractionId(), row.attractionName(),
                            row.position(), row.fixedStart(), row.timing(),
                            link == null ? null : link.withSteps(steps.getOrDefault(row.entryId(), List.of())), row.alternativeId(),
                            row.incomingBoundary(), row.outgoingBoundary()));
                }
            }
        }
        var days = entriesByDate.entrySet().stream()
                .map(day -> new ItineraryDaySummary(day.getKey(), List.copyOf(day.getValue())))
                .toList();
        var trip = rows.getFirst();
        return Optional.of(new ItinerarySummary(trip.tripStart(), trip.tripEnd(), trip.timeZone(), days));
    }

    @Query("""
            SELECT new com.triptrove.manager.domain.model.ItineraryEntrySummary(
                entry.attractionId, entry.timing.date, entry.position, entry.timing)
            FROM ItineraryEntry entry
            WHERE entry.tripId = :tripId
            """)
    List<ItineraryEntrySummary> findEntrySummariesByTripId(Long tripId);

    @Query("""
            SELECT new com.triptrove.manager.domain.repo.ItineraryTransferReadRow(
                new com.triptrove.manager.domain.repo.ItineraryDateContentRow(
                    trip.from, trip.to, itinerary.timeZone, day.id, day.date, day.note,
                    entry.id, CASE
                        WHEN entry.typedItem.kind = CHECK_IN THEN CONCAT('Check-in: ', stay.booking.name)
                        WHEN entry.typedItem.kind = CHECK_OUT THEN CONCAT('Check-out: ', stay.booking.name)
                        ELSE COALESCE(attraction.name, entry.itemDisplayName)
                    END,
                    entry.fixedStart, entry.timing, entry.outgoingTransferLink, entry.alternativeId,
                    alternative.incomingTransfer, alternative.outgoingTransfer,
                    entry.stayId, entry.typedItem.kind, stay.booking.name),
                step.id.fromEntryId, step.id.position, step.mode, step.minutes, step.distanceKm)
            FROM Itinerary itinerary
            JOIN itinerary.trip trip
            JOIN itinerary.days day
            LEFT JOIN ItineraryEntry entry ON entry.tripId = itinerary.tripId AND entry.timing.date = day.date
            LEFT JOIN ItineraryTransferStepRow step ON step.id.fromEntryId = entry.id
            LEFT JOIN ItineraryAlternative alternative ON alternative.id = entry.alternativeId
            LEFT JOIN Attraction attraction ON attraction.id = entry.attractionId
            LEFT JOIN ItineraryStay stay ON stay.id = entry.stayId
            WHERE itinerary.tripId = :tripId
            ORDER BY day.date, entry.alternativeId NULLS FIRST, entry.position
            """)
    List<ItineraryTransferReadRow<ItineraryDateContentRow>> findDateContentRowsByTripId(Long tripId);

    default List<ItineraryDateContentSummary> findDateContentSummariesByTripId(Long tripId) {
        var joined = findDateContentRowsByTripId(tripId);
        var steps = ItineraryTransferReadRow.stepsByDeparture(joined);
        return ItineraryTransferReadRow.distinctEntries(joined, ItineraryDateContentRow::entryId).stream()
                .map(row -> row.toSummary(steps.getOrDefault(row.entryId(), List.of())))
                .toList();
    }

    @Query("""
            SELECT EXISTS (SELECT 1 FROM ItineraryEntry entry
                WHERE entry.tripId = :tripId AND entry.attractionId IN :attractionIds)
                OR EXISTS (SELECT 1 FROM ItineraryGroupedAttraction member
                    WHERE member.tripId = :tripId AND member.attractionId IN :attractionIds)
            """)
    boolean hasScheduledAttractions(Long tripId, List<Long> attractionIds);

    @Query("""
            SELECT EXISTS (SELECT 1 FROM ItineraryEntry entry
                WHERE entry.tripId = :tripId AND entry.alternativeId IS NOT NULL AND entry.attractionId IN :attractionIds)
                OR EXISTS (SELECT 1 FROM ItineraryGroupedAttraction member
                    JOIN ItineraryEntry host ON host.id = member.hostEntryId
                    WHERE member.tripId = :tripId AND host.alternativeId IS NOT NULL AND member.attractionId IN :attractionIds)
            """)
    boolean hasAlternativeAttractions(Long tripId, List<Long> attractionIds);

    // Attach board cards, typed items and removals to the first day only; entries are regrouped by their own dates.
    @Query("""
            SELECT new com.triptrove.manager.domain.repo.ItineraryTransferReadRow(
                new com.triptrove.manager.domain.repo.ItineraryAndBoardRow(
                    itinerary.tripId, itinerary.timeZone, itinerary.lastCheckedAt, day.id, day.date, day.note, day.moveNotice,
                    attraction.id, attraction.name, city.name, region.name, country.name, city.id, main.id,
                    tripAttraction.attractionGroup,
                    tripAttraction.mustVisit, attraction.category, provider.sourceName,
                    tripAttraction.workingHours, tripAttraction.visitDuration, tripAttraction.note,
                    attraction.permanentlyClosedAt, entry.id, entry.timing.date, entry.position, entry.fixedStart,
                    entry.timing, entry.includedInLastCheck, entry.outgoingTransferLink, entry.transferChangedSinceCheck,
                    entry.startChangedSinceCheck,
                    entry.plannedLengthChangedSinceCheck, entry.fixedStartChangedSinceCheck, entry.movedSinceCheck,
                    entry.followingStartsPushedSinceCheck, entry.groupChangedSinceCheck,
                    removal.subject, removal.date, removal.followingStartsPushed, removal.cause,
                    entry.watchedSourceBaseline, source.snapshot, member.hostEntryId, member.position,
                    member.contributionMinutes, member.includedInLastCheck, member.joinedSinceLastCheck, member.watchedSourceBaseline,
                    entry.typedItem, entry.itemChangedSinceCheck, itinerary.datesChangedSinceCheck, itinerary.dayMovesSinceCheck > 0,
                    (SELECT cast(function('itinerary_day_move_check_context', saved.tripId, saved.timeZone, saved.lastCheckedAt,
                        saved.datesChangedSinceCheck, saved.dayMovesSinceCheck) AS String)
                     FROM Itinerary saved WHERE saved.tripId = :tripId),
                    entry.stayId, stay.booking, checkIn.timing.date, checkOut.timing.date,
                    entry.alternativeId, entry.alternativeOriginator, alternative.incomingTransfer, alternative.outgoingTransfer),
                step.id.fromEntryId, step.id.position, step.mode, step.minutes, step.distanceKm)
            FROM Itinerary itinerary
            JOIN itinerary.trip trip
            LEFT JOIN ItineraryDay day ON day.itinerary = itinerary
            LEFT JOIN (
                SELECT item.id AS boardId, CAST(NULL AS Long) AS removalId, CAST(NULL AS Long) AS itemEntryId
                FROM TripAttraction item WHERE item.trip.id = :tripId
                UNION ALL
                SELECT CAST(NULL AS Long) AS boardId, removed.id AS removalId, CAST(NULL AS Long) AS itemEntryId
                FROM ItineraryEntryRemoval removed WHERE removed.tripId = :tripId
                UNION ALL
                SELECT CAST(NULL AS Long) AS boardId, CAST(NULL AS Long) AS removalId, typed.id AS itemEntryId
                FROM ItineraryEntry typed WHERE typed.tripId = :tripId AND typed.typedItem.kind IS NOT NULL
            ) subject ON day.date = trip.from
            LEFT JOIN TripAttraction tripAttraction ON tripAttraction.id = subject.boardId
            LEFT JOIN ItineraryEntryRemoval removal ON removal.id = subject.removalId
            LEFT JOIN tripAttraction.attraction attraction
            LEFT JOIN attraction.city city
            LEFT JOIN attraction.main main
            LEFT JOIN attraction.region region
            LEFT JOIN attraction.country country
            LEFT JOIN attraction.informationProvider provider
            LEFT JOIN ItineraryEntry entry ON entry.tripId = trip.id
                AND (entry.attractionId = attraction.id OR entry.id = subject.itemEntryId)
            LEFT JOIN ItineraryTransferStepRow step ON step.id.fromEntryId = entry.id
            LEFT JOIN ItineraryAlternative alternative ON alternative.id = entry.alternativeId
            LEFT JOIN ItineraryStay stay ON stay.id = entry.stayId
            LEFT JOIN ItineraryEntry checkIn ON checkIn.stayId = stay.id AND checkIn.typedItem.kind = CHECK_IN
            LEFT JOIN ItineraryEntry checkOut ON checkOut.stayId = stay.id AND checkOut.typedItem.kind = CHECK_OUT
            LEFT JOIN ItineraryGroupedAttraction member ON member.tripId = trip.id AND member.attractionId = attraction.id
            LEFT JOIN TripAttractionWatchedSource source ON source.tripId = :tripId
                AND source.tripAttractionId = tripAttraction.id AND (entry.id IS NOT NULL OR member.id IS NOT NULL)
            WHERE itinerary.tripId = :tripId
            ORDER BY day.date, tripAttraction.boardPosition, tripAttraction.id, removal.id
            """)
    List<ItineraryTransferReadRow<ItineraryAndBoardRow>> findItineraryAndBoardRowsByTripId(Long tripId);

    default Optional<ItineraryDetails> findDetailsByTripId(Long tripId) {
        var joined = findItineraryAndBoardRowsByTripId(tripId);
        if (joined.isEmpty()) {
            return Optional.empty();
        }
        var itineraryRows = ItineraryTransferReadRow.distinctEntries(joined, ItineraryAndBoardRow::entryId);
        var steps = ItineraryTransferReadRow.stepsByDeparture(joined);

        var firstRow = itineraryRows.getFirst();
        if (firstRow.itineraryDayId() == null) {
            throw new IllegalStateException("Itinerary for trip " + tripId + " has no days");
        }

        var daysById = new LinkedHashMap<Long, ItineraryAndBoardRow>();
        itineraryRows.forEach(row -> daysById.putIfAbsent(row.itineraryDayId(), row));
        var membersByHost = itineraryRows.stream().filter(row -> row.hostEntryId() != null)
                .sorted(Comparator.comparingInt(ItineraryAndBoardRow::memberPosition))
                .collect(Collectors.groupingBy(ItineraryAndBoardRow::hostEntryId));
        return Optional.of(new ItineraryDetails(firstRow.tripId(), firstRow.timeZone(), firstRow.lastCheckedAt(),
                itineraryDaysInDateOrder(itineraryRows, daysById, membersByHost, steps), unscheduledAttractionsInBoardOrder(itineraryRows),
                changeNotices(itineraryRows, firstRow.lastCheckedAt(), membersByHost), firstRow.checkContext(),
                alternativeSummaries(itineraryRows)));
    }

    private static List<ItineraryAlternativeSummary> alternativeSummaries(List<ItineraryAndBoardRow> rows) {
        var byAlternative = rows.stream().filter(row -> row.alternativeId() != null)
                .collect(Collectors.groupingBy(ItineraryAndBoardRow::alternativeId, TreeMap::new, Collectors.toList()));
        if (byAlternative.isEmpty()) {
            return List.of();
        }
        var routeOrder = Comparator
                .comparing((ItineraryAndBoardRow row) -> row.entryTiming().start().toInstant())
                .thenComparingInt(ItineraryAndBoardRow::entryPosition);
        var main = rows.stream().filter(row -> row.entryId() != null && row.alternativeId() == null)
                .sorted(routeOrder).toList();
        return byAlternative.entrySet().stream().map(alternative -> {
            var path = alternative.getValue();
            var first = path.getFirst();
            var period = ItineraryAlternativePeriod.covering(path.stream().map(ItineraryAndBoardRow::entryTiming).toList(),
                    first.incomingBoundary(), first.outgoingBoundary());
            var split = main.stream()
                    .filter(entry -> entry.entryTiming().start().isBefore(period.start())
                            && period.start().isBefore(entry.entryTiming().end()))
                    .findFirst().map(entry -> new Split(entry.entryId(), Split.Position.DURING))
                    .orElseGet(() -> main.stream()
                            .filter(entry -> entry.entryTiming().start().isBefore(period.start())
                                    && !entry.entryTiming().end().isAfter(period.start()))
                            .max(Comparator.comparing((ItineraryAndBoardRow entry) -> entry.entryTiming().end().toInstant())
                                    .thenComparing(routeOrder))
                            .map(entry -> new Split(entry.entryId(), Split.Position.AFTER)).orElse(null));
            var reunion = main.stream().filter(entry -> !entry.entryTiming().start().isBefore(period.end()))
                    .map(ItineraryAndBoardRow::entryId).findFirst().orElse(null);
            return new ItineraryAlternativeSummary(alternative.getKey(), period, split, reunion,
                    first.incomingBoundary(), first.outgoingBoundary());
        }).toList();
    }

    private static List<ChangeNoticeSummary> changeNotices(List<ItineraryAndBoardRow> rows, Instant lastCheckedAt,
            Map<Long, List<ItineraryAndBoardRow>> membersByHost) {
        var hasBeenChecked = lastCheckedAt != null;
        var entries = rows.stream()
                .filter(row -> row.entryId() != null)
                .sorted(Comparator.comparing(ItineraryAndBoardRow::entryPosition))
                .map(row -> row.toChangeNotice(hasBeenChecked, membersByHost.getOrDefault(row.entryId(), List.of())))
                .filter(notice -> !notice.reasons().isEmpty() || !notice.sourceChanges().isEmpty()
                        || !notice.groupedSourceChanges().isEmpty());
        var removals = rows.stream().filter(row -> hasBeenChecked && row.removedSubject() != null)
                .map(ItineraryAndBoardRow::toRemovalNotice);
        var firstDay = rows.getFirst();
        var dateChanges = hasBeenChecked && firstDay.datesChangedSinceCheck()
                ? Stream.of(new ChangeNoticeSummary(null, "Trip dates", firstDay.itineraryDate(),
                        List.of(TRIP_DATES_CHANGED), null, List.of(), List.of()))
                : Stream.<ChangeNoticeSummary>empty();
        var dayMoves = hasBeenChecked && firstDay.dayContentsMovedSinceCheck()
                ? Stream.of(new ChangeNoticeSummary(null, "Day plans", firstDay.itineraryDate(),
                        List.of(DAY_CONTENTS_MOVED), null, List.of(), List.of()))
                : Stream.<ChangeNoticeSummary>empty();
        return Stream.of(entries, removals, dateChanges, dayMoves).flatMap(stream -> stream)
                .sorted(Comparator.comparing(ChangeNoticeSummary::date))
                .toList();
    }

    private static List<ItineraryDetails.Day> itineraryDaysInDateOrder(List<ItineraryAndBoardRow> itineraryRows,
            SequencedMap<Long, ItineraryAndBoardRow> daysById, Map<Long, List<ItineraryAndBoardRow>> membersByHost,
            Map<Long, List<ItineraryTransferStep>> stepsByEntry) {
        var entriesByDate = new HashMap<LocalDate, List<ItineraryAndBoardRow>>();
        for (var row : itineraryRows) {
            if (row.entryId() != null) {
                entriesByDate.computeIfAbsent(row.entryDate(), ignored -> new ArrayList<>()).add(row);
            }
        }
        var nextByAlternative = new HashMap<Long, Long>();
        var days = new ArrayList<ItineraryDetails.Day>(daysById.size());
        for (var day : daysById.sequencedValues().reversed()) {
            var entries = entriesInPathOrder(entriesByDate.getOrDefault(day.itineraryDate(), List.of()),
                    membersByHost, nextByAlternative, stepsByEntry);
            var move = day.dayMove() == null ? null : day.dayMove().forSavedEntries(entries);
            days.add(new ItineraryDetails.Day(day.itineraryDayId(), day.itineraryDate(), day.dayNote(), entries, move));
        }
        return List.copyOf(days.reversed());
    }

    private static List<EntrySummary> entriesInPathOrder(List<ItineraryAndBoardRow> rows,
            Map<Long, List<ItineraryAndBoardRow>> membersByHost, Map<Long, Long> nextByAlternative,
            Map<Long, List<ItineraryTransferStep>> stepsByEntry) {
        var ordered = rows.stream()
                .sorted(Comparator.comparing(ItineraryAndBoardRow::alternativeId,
                                Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparingInt(ItineraryAndBoardRow::entryPosition))
                .toList();
        var entries = new ArrayList<EntrySummary>(ordered.size());
        Long nextMainEntry = null;
        for (var row : ordered.reversed()) {
            Long nextEntry;
            if (row.alternativeId() == null) {
                nextEntry = nextMainEntry;
                nextMainEntry = row.entryId();
            } else {
                nextEntry = nextByAlternative.put(row.alternativeId(), row.entryId());
            }
            entries.add(row.toEntrySummary(nextEntry, membersByHost.getOrDefault(row.entryId(), List.of()),
                    stepsByEntry.getOrDefault(row.entryId(), List.of())));
        }
        return List.copyOf(entries.reversed());
    }

    private static List<UnscheduledAttractionSummary> unscheduledAttractionsInBoardOrder(
            List<ItineraryAndBoardRow> itineraryRows) {
        var unscheduledByPlace = unscheduledAttractionsByBoardPlace(itineraryRows);
        var orderedAttractions = new ArrayList<>(attractionsInBoardColumn(PRIMARY, unscheduledByPlace));
        orderedAttractions.addAll(attractionsInBoardColumn(SECONDARY, unscheduledByPlace));
        return List.copyOf(orderedAttractions);
    }

    private static SequencedMap<String, List<UnscheduledAttractionSummary>> unscheduledAttractionsByBoardPlace(
            List<ItineraryAndBoardRow> itineraryRows) {
        var unscheduledByPlace = new LinkedHashMap<String, List<UnscheduledAttractionSummary>>();
        for (var row : itineraryRows) {
            if (!row.hasBoardAttraction()) {
                continue;
            }

            var place = row.boardPlaceName();
            // Scheduled and ineligible attractions still determine their place's position on the board.
            var unscheduledAtPlace = unscheduledByPlace.computeIfAbsent(place, ignored -> new ArrayList<>());
            if (row.isEligibleForItinerary() && row.entryId() == null && row.hostEntryId() == null) {
                unscheduledAtPlace.add(row.toUnscheduledAttractionSummary(place));
            }
        }
        return unscheduledByPlace;
    }

    private static List<UnscheduledAttractionSummary> attractionsInBoardColumn(
            TripAttractionGroup boardColumn,
            SequencedMap<String, List<UnscheduledAttractionSummary>> unscheduledByPlace) {
        return unscheduledByPlace.sequencedValues().stream()
                .flatMap(List::stream)
                .filter(attraction -> attraction.attractionGroup() == boardColumn)
                .collect(Collectors.toCollection(ArrayList::new));
    }
}
