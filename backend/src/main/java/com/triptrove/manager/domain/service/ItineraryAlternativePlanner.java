package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.ItineraryAlternativePeriod;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryZoneTimeline;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

final class ItineraryAlternativePlanner {
    private ItineraryAlternativePlanner() {
    }

    static void requireValid(List<ItineraryTimingEditSummary> route, Map<ItineraryEntry, ItineraryTiming> timings) {
        requireValid(route, timings, null);
    }

    static void requireValid(List<ItineraryTimingEditSummary> route, Map<ItineraryEntry, ItineraryTiming> timings,
                             ItineraryZoneTimeline main) {
        ItineraryAlternativePeriod.requireDisjoint(periods(route, timings, main, null, null, null));
    }

    static void requireValid(List<ItineraryTimingEditSummary> route, ItineraryTiming candidate) {
        var main = ItineraryZonePlanner.timeline(route.getFirst().itineraryZone(), route);
        var periods = periods(route, Map.of(), main, null, null, null);
        var added = ItineraryAlternativePeriod.between(candidate, candidate, 0, 0);
        added.requireFitsZone(List.of(candidate), main);
        periods.add(added);
        ItineraryAlternativePeriod.requireDisjoint(periods);
    }

    static void requireBoundaryEdit(List<ItineraryTimingEditSummary> route, long alternativeId, Direction direction,
                                    ItineraryBoundaryTransfer transfer) {
        ItineraryAlternativePeriod.requireDisjoint(periods(route, Map.of(), null, alternativeId, direction, transfer));
    }

    private static List<ItineraryAlternativePeriod> periods(List<ItineraryTimingEditSummary> route,
            Map<ItineraryEntry, ItineraryTiming> timings, ItineraryZoneTimeline proposedMain,
            Long editedAlternative, Direction direction, ItineraryBoundaryTransfer replacement) {
        var alternatives = route.stream().filter(row -> row.alternativeId() != null)
                .collect(Collectors.groupingBy(ItineraryTimingEditSummary::alternativeId));
        var periods = new ArrayList<ItineraryAlternativePeriod>(alternatives.size());
        if (alternatives.isEmpty()) {
            return periods;
        }
        var main = proposedMain != null ? proposedMain : ItineraryZonePlanner.timeline(route.getFirst().itineraryZone(),
                ItineraryZonePlanner.withTimings(route, timings));
        alternatives.forEach((id, rows) -> {
            var alternative = rows.stream().map(ItineraryTimingEditSummary::alternative)
                    .filter(Objects::nonNull).findFirst().orElseThrow();
            var incoming = id.equals(editedAlternative) && direction == Direction.INCOMING
                    ? replacement : alternative.getIncomingTransfer();
            var outgoing = id.equals(editedAlternative) && direction == Direction.OUTGOING
                    ? replacement : alternative.getOutgoingTransfer();
            var members = rows.stream().map(row -> timings.getOrDefault(row.entry(), row.timing())).toList();
            var period = ItineraryAlternativePeriod.covering(members, incoming, outgoing);
            var member = rows.getFirst();
            period.requireFitsTrip(member.tripStart(), member.tripEnd());
            period.requireFitsZone(members, main);
            periods.add(period);
        });
        return periods;
    }
}
