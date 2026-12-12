package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.ItineraryAlternativePeriod;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

final class ItineraryAlternativePlanner {
    private ItineraryAlternativePlanner() {
    }

    static void requireValid(List<ItineraryTimingEditSummary> route, Map<ItineraryEntry, ItineraryTiming> timings) {
        requireValid(route, timings, null, null, null);
    }

    static void requireValid(List<ItineraryTimingEditSummary> route, ItineraryTiming candidate) {
        var periods = periods(route, Map.of(), null, null, null);
        periods.add(ItineraryAlternativePeriod.between(candidate, candidate, 0, 0));
        ItineraryAlternativePeriod.requireDisjoint(periods);
    }

    static void requireBoundaryEdit(List<ItineraryTimingEditSummary> route, long alternativeId, Direction direction,
                                    ItineraryBoundaryTransfer transfer) {
        requireValid(route, Map.of(), alternativeId, direction, transfer);
    }

    private static void requireValid(List<ItineraryTimingEditSummary> route, Map<ItineraryEntry, ItineraryTiming> timings,
                                     Long editedAlternative, Direction direction, ItineraryBoundaryTransfer replacement) {
        ItineraryAlternativePeriod.requireDisjoint(periods(route, timings, editedAlternative, direction, replacement));
    }

    private static List<ItineraryAlternativePeriod> periods(List<ItineraryTimingEditSummary> route,
            Map<ItineraryEntry, ItineraryTiming> timings, Long editedAlternative, Direction direction,
            ItineraryBoundaryTransfer replacement) {
        var alternatives = route.stream().filter(row -> row.alternativeId() != null)
                .collect(Collectors.groupingBy(ItineraryTimingEditSummary::alternativeId));
        var periods = new ArrayList<ItineraryAlternativePeriod>(alternatives.size());
        alternatives.forEach((id, rows) -> {
            var alternative = rows.stream().map(ItineraryTimingEditSummary::alternative)
                    .filter(Objects::nonNull).findFirst().orElseThrow();
            var incoming = id.equals(editedAlternative) && direction == Direction.INCOMING
                    ? replacement : alternative.getIncomingTransfer();
            var outgoing = id.equals(editedAlternative) && direction == Direction.OUTGOING
                    ? replacement : alternative.getOutgoingTransfer();
            var period = ItineraryAlternativePeriod.covering(rows.stream()
                    .map(row -> timings.getOrDefault(row.entry(), row.timing())).toList(), incoming, outgoing);
            var member = rows.getFirst();
            period.requireFitsTrip(member.tripStart(), member.tripEnd());
            periods.add(period);
        });
        return periods;
    }
}
