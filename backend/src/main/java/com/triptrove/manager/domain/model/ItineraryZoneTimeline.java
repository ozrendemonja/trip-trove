package com.triptrove.manager.domain.model;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;

public record ItineraryZoneTimeline(ZoneId initial, List<Transition> transitions) {
    public record Transition(Instant routeStart, Instant arrival, ZoneId fromZone, ZoneId zone,
                             Instant destinationEntryStart) {
        private boolean bypassedBy(Instant start, Instant end) {
            return !fromZone.equals(zone) && routeStart.isBefore(end)
                    && (arrival.isAfter(start)
                        || (destinationEntryStart != null && !destinationEntryStart.isBefore(start)));
        }
    }

    public static <T> ItineraryZoneTimeline fromMainPath(String initial, List<T> mainPath,
            Function<T, Long> entryId, Function<T, ItineraryTiming> timing, Function<T, ItineraryTransfer> transfer) {
        var timingsById = mainPath.stream().filter(row -> entryId.apply(row) != null)
                .collect(Collectors.toMap(entryId, timing));
        var transitions = mainPath.stream().flatMap(row -> transitionsOf(timing.apply(row), transfer.apply(row), timingsById));
        return new ItineraryZoneTimeline(ItineraryTiming.requireNamedZone(initial),
                transitions.sorted(Comparator.comparing(Transition::arrival)).toList());
    }

    private static Stream<Transition> transitionsOf(ItineraryTiming timing, ItineraryTransfer transfer,
                                                     Map<Long, ItineraryTiming> timingsById) {
        var ownArrival = timing.destinationZone() == null ? Stream.<Transition>empty()
                : Stream.of(new Transition(timing.start().toInstant(), timing.end().toInstant(), ZoneId.of(timing.zone()),
                        timing.endZone(), null));
        if (transfer == null || transfer.destinationZone() == null) {
            return ownArrival;
        }
        var destination = timingsById.get(transfer.toEntryId());
        if (destination == null) {
            throw new IllegalStateException("Missing main-path timing for transfer destination " + transfer.toEntryId());
        }
        // A transfer is shared only if the alternative leaves after its destination entry starts
        // or reunites before its departure entry.
        var transferArrival = Stream.of(new Transition(timing.start().toInstant(),
                timing.end().plusMinutes(transfer.minutes()).toInstant(), timing.endZone(),
                ZoneId.of(transfer.destinationZone()), destination.start().toInstant()));
        return Stream.concat(ownArrival, transferArrival);
    }

    public ZoneId at(Instant instant) {
        var zone = initial;
        for (var transition : transitions) {
            if (transition.arrival().isAfter(instant)) {
                break;
            }
            zone = transition.zone();
        }
        return zone;
    }

    public boolean staysInZone(Instant start, Instant end, String zone) {
        return at(start).getId().equals(zone) && transitions.stream().noneMatch(journey ->
                journey.bypassedBy(start, end));
    }

    public ItineraryTiming resolve(LocalDate date, LocalTime clock, int minutes, String offset, String name,
                                   Predicate<ItineraryTiming> fits) {
        return resolve(date, clock, minutes, offset, name, fits, null, false);
    }

    public ItineraryTiming resolve(LocalDate date, LocalTime clock, int minutes, String offset, String name,
                                   Predicate<ItineraryTiming> fits, Long timeChoiceKey) {
        return resolve(date, clock, minutes, offset, name, fits, timeChoiceKey, false);
    }

    public ItineraryTiming moveToDateKeepingStartTime(LocalDate newDate, ItineraryTiming savedTiming,
                                                      String startOffset, String entryName,
                                                      Predicate<ItineraryTiming> fitsItinerary) {
        return moveToDateKeepingStartTime(newDate, savedTiming, startOffset, entryName, fitsItinerary, null);
    }

    public ItineraryTiming moveToDateKeepingStartTime(LocalDate newDate, ItineraryTiming savedTiming,
            String startOffset, String entryName, Predicate<ItineraryTiming> fitsItinerary, Long timeChoiceKey) {
        return resolve(newDate, savedTiming.startTime(), savedTiming.plannedMinutes(), startOffset, entryName,
                fitsItinerary, timeChoiceKey, true).withDestinationZone(savedTiming.destinationZone());
    }

    private ItineraryTiming resolve(LocalDate date, LocalTime clock, int minutes, String offset, String name,
                                     Predicate<ItineraryTiming> fits, Long timeChoiceKey, boolean offerRepeatedStarts) {
        if (transitions.isEmpty()) {
            return ItineraryTiming.atLocalStart(date, clock, initial, minutes, offset);
        }
        var candidates = new ArrayList<ItineraryTiming>();
        var zones = Stream.concat(Stream.of(initial), transitions.stream().map(Transition::zone)).distinct().toList();
        BaseApiException clockGap = null;
        for (var zone : zones) {
            try {
                var selected = ItineraryTiming.atLocalStart(date, clock, zone, minutes, offset);
                var starts = offerRepeatedStarts && offset == null
                        ? selected.localStartCandidates(date, zone) : List.of(selected);
                starts.stream().filter(start -> at(start.start().toInstant()).equals(zone)).forEach(candidates::add);
            } catch (BaseApiException invalidClock) {
                switch (invalidClock.getErrorCode()) {
                    case ITINERARY_CLOCK_GAP -> clockGap = invalidClock;
                    case ITINERARY_START_OFFSET_NOT_AVAILABLE -> { }
                    default -> throw invalidClock;
                }
            }
        }
        candidates.sort(Comparator.comparing(timing -> timing.start().toInstant()));
        var fitting = candidates.stream().filter(fits).toList();
        if (fitting.size() > 1) {
            throw ItineraryZoneStartChoices.required(timeChoiceKey, name, fitting);
        }
        if (!fitting.isEmpty()) {
            return fitting.getFirst();
        }
        if (!candidates.isEmpty()) {
            return candidates.getFirst();
        }
        if (offset != null) {
            throw new BaseApiException("Offset does not identify a valid position", ITINERARY_START_OFFSET_NOT_AVAILABLE,
                    offset);
        }
        if (clockGap != null) {
            throw clockGap;
        }
        throw new BaseApiException("The local clock lies between the departure and arrival zones", ITINERARY_ENTRY_OVERLAP);
    }
}
