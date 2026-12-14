package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

public record ItinerarySummary(LocalDate tripStart, LocalDate tripEnd, String timeZone, List<ItineraryDaySummary> days) {
    private static final Comparator<ItinerarySchedulingEntrySummary> FIXED_START_FIRST =
            Comparator.comparing(ItinerarySchedulingEntrySummary::fixedStart, Comparator.reverseOrder());
    private static final Comparator<ItinerarySchedulingEntrySummary> EARLIEST_START_FIRST =
            Comparator.comparing(entry -> entry.timing().start().toInstant());
    private static final Comparator<ItinerarySchedulingEntrySummary> LOWEST_POSITION_FIRST =
            Comparator.comparingInt(ItinerarySchedulingEntrySummary::position);

    public Optional<ItineraryDaySummary> findDay(LocalDate date) {
        return days.stream().filter(day -> day.date().equals(date)).findFirst();
    }

    public boolean isAlreadyScheduled(long attractionId) {
        return entries().anyMatch(entry -> Objects.equals(entry.attractionId(), attractionId));
    }

    public boolean hasAlternative(long alternativeId) {
        return entries().anyMatch(entry -> Objects.equals(entry.alternativeId(), alternativeId));
    }

    public List<ItineraryTransferRemovalSummary> transfersToRemoveForInsertionAt(
            ItineraryDaySummary day, Long alternativeId, int position) {
        var next = day.entries().stream().filter(entry -> entry.position() == position).findFirst();
        if (next.isEmpty() && alternativeId != null) {
            next = entries().filter(entry -> alternativeId.equals(entry.alternativeId()))
                    .filter(entry -> entry.timing().date().isAfter(day.date()))
                    .min(Comparator.comparing((ItinerarySchedulingEntrySummary entry) -> entry.timing().date())
                            .thenComparingInt(ItinerarySchedulingEntrySummary::position));
        }
        return next.stream().flatMap(to -> (alternativeId == null ? day.entries().stream()
                        : entries().filter(entry -> alternativeId.equals(entry.alternativeId())))
                .filter(from -> ItineraryTransfer.between(from.outgoingTransfer(), to.entryId()) != null)
                .map(from -> new ItineraryTransferRemovalSummary(from.entryId(), from.name(), to.name(), from.outgoingTransfer())))
                .toList();
    }

    public Optional<ItinerarySchedulingEntrySummary> findOverlap(ItineraryTiming proposedInterval, Long alternativeId) {
        // A conflict with a fixed start must name that entry, so fixed starts come first.
        return entries()
                .filter(entry -> Objects.equals(alternativeId, entry.alternativeId())
                        && proposedInterval.overlaps(entry.timing()))
                .min(FIXED_START_FIRST
                        .thenComparing(EARLIEST_START_FIRST)
                        .thenComparing(LOWEST_POSITION_FIRST));
    }

    public void requireAlternativeCanInclude(Long alternativeId, ItineraryTiming timing, ItineraryZoneTimeline main) {
        var alternatives = entries().filter(entry -> entry.alternativeId() != null)
                .collect(Collectors.groupingBy(ItinerarySchedulingEntrySummary::alternativeId));
        var periods = new ArrayList<ItineraryAlternativePeriod>(alternatives.size() + 1);
        alternatives.forEach((id, route) -> {
            var first = route.getFirst();
            var timings = new ArrayList<>(route.stream().map(ItinerarySchedulingEntrySummary::timing).toList());
            if (id.equals(alternativeId)) {
                timings.add(timing);
            }
            var period = ItineraryAlternativePeriod.covering(timings, first.incomingBoundary(), first.outgoingBoundary());
            period.requireFitsTrip(tripStart, tripEnd);
            period.requireFitsZone(timings, main);
            periods.add(period);
        });
        if (alternativeId == null) {
            var period = ItineraryAlternativePeriod.between(timing, timing, 0, 0);
            period.requireFitsZone(List.of(timing), main);
            periods.add(period);
        }
        ItineraryAlternativePeriod.requireDisjoint(periods);
    }

    public ItineraryZoneTimeline zoneTimeline(String initialZone) {
        var main = entries().filter(entry -> entry.alternativeId() == null).toList();
        return ItineraryZoneTimeline.fromMainPath(initialZone, main, ItinerarySchedulingEntrySummary::entryId,
                ItinerarySchedulingEntrySummary::timing, ItinerarySchedulingEntrySummary::outgoingTransfer);
    }

    public boolean overlapsZoneTransferOnAnotherDay(ItineraryTiming candidate) {
        return entries().anyMatch(entry -> {
            var transfer = entry.outgoingTransfer();
            if (transfer == null || transfer.destinationZone() == null || entry.timing().date().equals(candidate.date())) {
                return false;
            }
            var departure = entry.timing().end();
            return candidate.start().isBefore(departure.plusMinutes(transfer.minutes()))
                    && departure.isBefore(candidate.end());
        });
    }

    private Stream<ItinerarySchedulingEntrySummary> entries() {
        return days.stream().flatMap(day -> day.entries().stream());
    }
}
