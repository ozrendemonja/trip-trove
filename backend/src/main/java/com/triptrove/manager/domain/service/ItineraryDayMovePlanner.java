package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryAlternativePeriod;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails.StartChoice;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails.StayChange;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryMovedDayDetails;
import com.triptrove.manager.domain.model.ItineraryMovedDayDetails.ClockChange;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryTimingIssue;
import com.triptrove.manager.domain.model.ItineraryTransfer;
import com.triptrove.manager.domain.model.ItineraryZoneStartChoices;
import com.triptrove.manager.domain.model.ItineraryZoneTimeline;
import lombok.RequiredArgsConstructor;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;
import static com.triptrove.manager.domain.model.ItineraryItemKind.CHECK_IN;
import static com.triptrove.manager.domain.model.ItineraryItemKind.CHECK_OUT;
import static java.time.temporal.ChronoUnit.DAYS;

@RequiredArgsConstructor
final class ItineraryDayMovePlanner {
    private final LocalDate source;
    private final LocalDate target;
    private final Map<Long, String> startOffsets;
    private final List<ItineraryTimingEditSummary> route;

    private final Map<ItineraryEntry, ItineraryTiming> timings = new LinkedHashMap<>();
    private final Map<ItineraryEntry, String> waitsFor = new HashMap<>();
    private final List<StartChoice> choices = new ArrayList<>();
    private final Map<Long, ItineraryMovedDayDetails.StayChange> stays = new LinkedHashMap<>();
    private final Set<Long> usedOffsets = new HashSet<>();
    private boolean unresolvedChoices;

    void map() {
        if (route.stream().anyMatch(this::moves)) {
            var alternatives = route.stream().filter(row -> row.alternativeId() != null)
                    .collect(Collectors.groupingBy(ItineraryTimingEditSummary::alternativeId,
                            LinkedHashMap::new, Collectors.toList()));
            for (var path : alternatives.values()) {
                if (path.stream().map(row -> DAYS.between(row.timing().date(), mappedDate(row))).distinct().count() != 1) {
                    throw new BaseApiException("Only part of an alternative would move by the same number of days",
                            RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_MULTI_DATE_ALTERNATIVE, path.getFirst().name());
                }
            }
            mapStays();

            var initial = ItineraryTiming.requireNamedZone(route.getFirst().itineraryZone());
            var main = mainInNewDayOrder();
            mapPath(main, row -> localStarts(row, initial));
            if (!alternatives.isEmpty()) {
                var timeline = ItineraryZonePlanner.timeline(initial.getId(), ItineraryZonePlanner.withTimings(main, timings));
                for (var path : alternatives.values()) {
                    mapPath(path, row -> alternativeStarts(row, timeline));
                }
                ItineraryAlternativePlanner.requireValid(route, timings, timeline);
            }
            ItineraryZonePlanner.validateStayZones(route, timings);
        }
        if (!usedOffsets.containsAll(startOffsets.keySet())) {
            var unused = startOffsets.entrySet().stream().filter(entry -> !usedOffsets.contains(entry.getKey()))
                    .min(Map.Entry.comparingByKey()).orElseThrow();
            throw new BaseApiException("Offset supplied for a start that does not need a choice",
                    ITINERARY_START_OFFSET_NOT_AVAILABLE, unused.getValue());
        }
    }

    private LocalDate mappedDate(ItineraryTimingEditSummary row) {
        var date = row.timing().date();
        if (date.equals(source)) return target;
        if (date.equals(target)) return source;
        return date;
    }

    private boolean moves(ItineraryTimingEditSummary row) {
        return !row.timing().date().equals(mappedDate(row));
    }

    private List<ItineraryTimingEditSummary> mainInNewDayOrder() {
        var main = route.stream().filter(row -> row.alternativeId() == null).toList();
        var moved = new ArrayDeque<>(main.stream().filter(this::moves)
                .sorted(Comparator.comparing(this::mappedDate)).toList());
        var retained = ItineraryZonePlanner.routeOrder(main.stream().filter(row -> !moves(row)).toList());
        var proposed = new ArrayList<ItineraryTimingEditSummary>(main.size());
        // Keep the chronology of retained journeys, even when they cross the date line backwards.
        for (var row : retained) {
            while (!moved.isEmpty() && mappedDate(moved.getFirst()).isBefore(row.timing().date())) {
                proposed.add(moved.removeFirst());
            }
            proposed.add(row);
        }
        proposed.addAll(moved);
        return proposed;
    }

    private void mapPath(List<ItineraryTimingEditSummary> path,
                         Function<ItineraryTimingEditSummary, List<ItineraryTiming>> firstStarts) {
        ItineraryTimingEditSummary previous = null;
        ItineraryTiming last = null;
        ZoneId zone = null;
        for (var row : path) {
            var proposed = resolve(row, zone == null ? firstStarts.apply(row) : localStarts(row, zone));
            var name = ItineraryZonePlanner.previewName(row);
            if (previous != null) {
                var transfer = ItineraryTransfer.between(previous.entry().getOutgoingTransfer(), row.entry().getId());
                var earliest = ItineraryTransfer.arrivalAfter(last.end(), transfer);
                if (proposed.start().isBefore(earliest)) {
                    proposed = waitForPredecessor(row, proposed, previous, last, earliest, name);
                }
            }
            if (!proposed.fitsTripDates(row.tripStart(), row.tripEnd())) {
                if (proposed.end().toLocalDate().isBefore(row.tripStart())) {
                    throw new BaseApiException("Moving the journey would arrive before the trip", ITINERARY_END_OUTSIDE_TRIP,
                            ItineraryTimingIssue.END_BEFORE_TRIP, name, row.tripStart());
                }
                throw new BaseApiException("Moving the entry would end outside the trip", ITINERARY_END_OUTSIDE_TRIP,
                        ItineraryTimingIssue.ENTRY, name, row.tripEnd());
            }
            timings.put(row.entry(), proposed);
            var outgoing = row.entry().getOutgoingTransfer();
            zone = proposed.endZone();
            if (ItineraryZonePlanner.choosesZone(outgoing)) {
                zone = ZoneId.of(outgoing.destinationZone());
                var arrival = ItineraryTransfer.arrivalAfter(proposed.end(), outgoing).atZoneSameInstant(zone).toOffsetDateTime();
                if (!ItineraryTiming.endpointFitsTripDates(arrival, zone, row.tripStart(), row.tripEnd())) {
                    throw new BaseApiException("Moving the transfer would arrive outside the trip", ITINERARY_END_OUTSIDE_TRIP,
                            ItineraryTimingIssue.ENTRY, name, row.tripEnd());
                }
            }
            previous = row;
            last = proposed;
        }
    }

    private ItineraryTiming waitForPredecessor(ItineraryTimingEditSummary row, ItineraryTiming proposed,
            ItineraryTimingEditSummary previous, ItineraryTiming last, OffsetDateTime earliest, String name) {
        var date = proposed.date();
        var afterOvernight = moves(row) && !moves(previous) && last.date().isBefore(date);
        if (!last.date().equals(date) && !afterOvernight) {
            throw new BaseApiException("The move would overlap a different day's plans", ITINERARY_ENTRY_OVERLAP,
                    ItineraryTimingIssue.MOVE_ENTRY, name);
        }
        if (row.entry().isFixedStart()) {
            throw new BaseApiException("The day move would push a locked start", ITINERARY_ENTRY_OVERLAP,
                    ItineraryTimingIssue.MOVE_FIXED_START, name);
        }
        var pushed = proposed.withStartAt(earliest.toInstant());
        if (!pushed.date().equals(date)) {
            throw new BaseApiException("Waiting would change an entry's start date", ITINERARY_START_DATE_CHANGE,
                    name, date);
        }
        waitsFor.put(row.entry(), ItineraryZonePlanner.previewName(previous));
        return pushed;
    }

    private List<ItineraryTiming> localStarts(ItineraryTimingEditSummary row, ZoneId zone) {
        var date = mappedDate(row);
        try {
            return row.timing().localStartsOn(date, zone);
        } catch (BaseApiException exception) {
            if (exception.getErrorCode() != ITINERARY_CLOCK_GAP) throw exception;
            throw new BaseApiException("A mapped day contains a nonexistent local clock", ITINERARY_CLOCK_GAP,
                    ItineraryTimingIssue.DATE_SHIFT, ItineraryZonePlanner.previewName(row), row.timing().startTime(), zone, date);
        }
    }

    private List<ItineraryTiming> alternativeStarts(ItineraryTimingEditSummary row, ItineraryZoneTimeline timeline) {
        var zones = Stream.concat(Stream.of(timeline.initial()), timeline.transitions().stream()
                .map(ItineraryZoneTimeline.Transition::zone)).distinct().toList();
        if (zones.size() == 1) return localStarts(row, zones.getFirst());
        var candidates = new ArrayList<ItineraryTiming>();
        BaseApiException gap = null;
        for (var zone : zones) {
            try {
                localStarts(row, zone).stream().filter(timing -> timeline.at(timing.start().toInstant()).equals(zone))
                        .forEach(candidates::add);
            } catch (BaseApiException exception) {
                if (exception.getErrorCode() != ITINERARY_CLOCK_GAP) throw exception;
                gap = exception;
            }
        }
        if (!candidates.isEmpty()) {
            candidates.sort(Comparator.comparing(timing -> timing.start().toInstant()));
            return candidates;
        }
        if (gap != null) throw gap;
        throw ItineraryAlternativePeriod.zoneConflict();
    }

    private ItineraryTiming resolve(ItineraryTimingEditSummary row, List<ItineraryTiming> candidates) {
        if (candidates.size() == 1) return candidates.getFirst();
        var id = row.entry().getId();
        choices.add(new StartChoice(id, ItineraryZonePlanner.previewName(row), mappedDate(row), row.timing().startTime().toString(),
                candidates.stream().map(ItineraryZoneStartChoices.Option::from).toList()));
        var offset = startOffsets.get(id);
        if (offset == null) {
            unresolvedChoices = true;
            // Preview dependent choices only; an unresolved plan cannot be saved.
            return candidates.getFirst();
        }
        usedOffsets.add(id);
        return candidates.stream().filter(timing -> timing.hasStartOffset(offset)).findFirst()
                .orElseThrow(() -> new BaseApiException("Offset does not resolve this day move", ITINERARY_START_OFFSET_NOT_AVAILABLE, offset));
    }

    private void mapStays() {
        var checkOuts = new HashMap<Long, ItineraryTimingEditSummary>();
        var checkIns = new ArrayList<ItineraryTimingEditSummary>();
        for (var row : route) {
            var stayId = row.entry().getStayId();
            if (stayId != null) {
                var kind = row.entry().getTypedItem().kind();
                if (kind == CHECK_IN) checkIns.add(row);
                if (kind == CHECK_OUT) checkOuts.put(stayId, row);
            }
        }
        LocalDate previousCheckOut = null;
        String previousName = null;
        for (var arrival : checkIns.stream().sorted(Comparator.comparing(this::mappedDate)).toList()) {
            var stayId = arrival.entry().getStayId();
            var departure = checkOuts.get(stayId);
            if (departure == null) throw new IllegalStateException("Stay " + stayId + " has no check-out");
            var from = mappedDate(arrival);
            var to = mappedDate(departure);
            if (!from.isBefore(to)) {
                throw new BaseApiException("Moving the stay endpoint would leave no nights", RESOURCE_HAS_DEPENDENCIES,
                        ItineraryDependency.DAY_MOVE_STAY_ORDER, arrival.name());
            }
            if (previousCheckOut != null && from.isBefore(previousCheckOut)) {
                throw new BaseApiException("The move overlaps another stay's nights", ITINERARY_ENTRY_OVERLAP,
                        ItineraryTimingIssue.STAY_NIGHT, from, previousName);
            }
            if (moves(arrival) || moves(departure)) {
                var before = arrival.timing().date();
                stays.put(stayId, ItineraryMovedDayDetails.StayChange.between(stayId, arrival.name(),
                        before, departure.timing().date(), from, to));
            }
            previousCheckOut = to;
            previousName = arrival.name();
        }
    }

    boolean hasUnresolvedChoices() {
        return unresolvedChoices;
    }

    boolean requiresConfirmation() {
        return !choices.isEmpty() || !stays.isEmpty() || timings.entrySet().stream()
                .anyMatch(entry -> !entry.getKey().getTiming().zone().equals(entry.getValue().zone()));
    }

    ItineraryDayMoveDetails details(boolean swap, boolean blocked) {
        var adjusted = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        if (!blocked && !unresolvedChoices) {
            timings.forEach((entry, after) -> {
                var before = entry.getTiming();
                if (!before.startTime().equals(after.startTime()) || !before.zone().equals(after.zone())) {
                    adjusted.put(entry, after);
                }
            });
        }
        var reviewedStays = stays.values().stream().map(change -> new StayChange(change.name(),
                change.previousArrival(), change.previousNights(), change.arrival(), change.nights())).toList();
        return new ItineraryDayMoveDetails(swap, blocked, List.copyOf(choices), reviewedStays,
                ItineraryZonePlanner.preview(route, route, adjusted, Map.of()), null);
    }

    List<?> reviewBaseline() {
        return route.stream().flatMap(row -> Stream.of(row.entry().getId(), row.name(), row.timing(), row.entry().isFixedStart(),
                row.entry().getOutgoingTransfer(), row.entry().getStayId(), row.alternativeId(),
                row.alternative() == null ? null : row.alternative().getIncomingTransfer(),
                row.alternative() == null ? null : row.alternative().getOutgoingTransfer(),
                timings.get(row.entry()), startOffsets.get(row.entry().getId()))).toList();
    }

    ItineraryMovedDayDetails noticeFrom(LocalDate date) {
        var contents = route.stream().filter(row -> row.timing().date().equals(date)).toList();
        var clocks = contents.stream()
                .map(row -> ClockChange.between(row.entry().getId(), ItineraryZonePlanner.previewName(row),
                        row.timing(), timings.get(row.entry()), waitsFor.get(row.entry())))
                .toList();
        var stayChanges = contents.stream().map(row -> stays.get(row.entry().getStayId())).filter(Objects::nonNull).toList();
        return new ItineraryMovedDayDetails(date, List.of(date), clocks, stayChanges);
    }

    void apply() {
        timings.forEach((entry, after) -> {
            var before = entry.getTiming();
            if (!before.date().equals(after.date())) {
                entry.retimeForMove(after);
            } else if (!before.equals(after)) {
                entry.changeInheritedTiming(after);
            }
        });
    }
}
