package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.ITINERARY_END_OUTSIDE_TRIP;
import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.ITINERARY_ENTRY_OVERLAP;
import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;
import static com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.minutesOf;

public record ItineraryAlternativePeriod(OffsetDateTime start, OffsetDateTime end, ZoneId endZone) {
    public static ItineraryAlternativePeriod covering(List<ItineraryTiming> route, ItineraryBoundaryTransfer incoming,
                                                       ItineraryBoundaryTransfer outgoing) {
        var first = route.stream().min(Comparator.comparing(timing -> timing.start().toInstant())).orElseThrow();
        var last = route.stream().max(Comparator.comparing(timing -> timing.end().toInstant())).orElseThrow();
        return between(first, last, minutesOf(incoming), minutesOf(outgoing));
    }

    public static ItineraryAlternativePeriod between(ItineraryTiming first, ItineraryTiming last,
                                                     int incomingMinutes, int outgoingMinutes) {
        var start = first.start().toInstant().atZone(ZoneId.of(first.zone()));
        var end = last.end().toInstant().atZone(last.endZone());
        return new ItineraryAlternativePeriod(start.minusMinutes(incomingMinutes).toOffsetDateTime(),
                end.plusMinutes(outgoingMinutes).toOffsetDateTime(), last.endZone());
    }

    public boolean overlaps(ItineraryAlternativePeriod other) {
        return (start.isBefore(other.end) && other.start.isBefore(end))
                || (start.isEqual(other.start) && end.isEqual(other.end));
    }

    public boolean fitsTrip(LocalDate tripStart, LocalDate tripEnd) {
        return !start.toLocalDate().isBefore(tripStart)
                && ItineraryTiming.endpointFitsTripDates(end, endZone, tripStart, tripEnd);
    }

    public void requireFitsTrip(LocalDate tripStart, LocalDate tripEnd) {
        if (!fitsTrip(tripStart, tripEnd)) {
            throw new BaseApiException("Alternative period extends beyond the trip",
                    ITINERARY_END_OUTSIDE_TRIP, ItineraryTimingIssue.ALTERNATIVE_BOUNDARY);
        }
    }

    public boolean fitsZone(List<ItineraryTiming> route, ItineraryZoneTimeline main) {
        var zone = route.getFirst().zone();
        return route.stream().allMatch(timing -> zone.equals(timing.zone()) && timing.destinationZone() == null)
                && main.staysInZone(start.toInstant(), end.toInstant(), zone);
    }

    public void requireFitsZone(List<ItineraryTiming> route, ItineraryZoneTimeline main) {
        if (!fitsZone(route, main)) {
            throw zoneConflict();
        }
    }

    public static BaseApiException zoneConflict() {
        return new BaseApiException("The alternative cannot replace or contain a zone-changing journey",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ALTERNATIVE_ZONE);
    }

    public static ItineraryAlternativePeriod firstConflict(List<ItineraryAlternativePeriod> periods) {
        var ordered = periods.stream()
                .sorted(Comparator.comparing((ItineraryAlternativePeriod period) -> period.start().toInstant())
                        .thenComparing(period -> period.end().toInstant()))
                .toList();
        ItineraryAlternativePeriod latestEnd = null;
        for (var period : ordered) {
            if (latestEnd != null && period.overlaps(latestEnd)) {
                return period;
            }
            if (latestEnd == null || period.end().isAfter(latestEnd.end())) {
                latestEnd = period;
            }
        }
        return null;
    }

    public static void requireDisjoint(List<ItineraryAlternativePeriod> periods) {
        if (firstConflict(periods) != null) {
            throw new BaseApiException("Alternative periods overlap", ITINERARY_ENTRY_OVERLAP,
                    ItineraryTimingIssue.ALTERNATIVE_PERIOD);
        }
    }
}
