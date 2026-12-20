package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.*;
import com.triptrove.manager.domain.model.ItineraryZonePreview.EntryChange.MappedTiming;
import com.triptrove.manager.domain.model.ItineraryZonePreview.EntryChange.MappedTransfer;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;

final class ItineraryZonePlanner {
    private ItineraryZonePlanner() {
    }

    static List<ItineraryTimingEditSummary> routeOrder(List<ItineraryTimingEditSummary> itinerary) {
        return itinerary.stream()
                .sorted(Comparator.comparing((ItineraryTimingEditSummary entry) -> entry.timing().start().toInstant())
                        .thenComparingInt(entry -> entry.timing().plannedMinutes()))
                .toList();
    }

    static ItineraryZoneTimeline timeline(String initial, List<ItineraryTimingEditSummary> itinerary) {
        return timeline(initial, itinerary, Map.of());
    }

    static ItineraryZoneTimeline timeline(String initial, List<ItineraryTimingEditSummary> itinerary,
                                           Map<ItineraryEntry, ItineraryTransfer> transfers) {
        var main = itinerary.stream().filter(row -> row.alternativeId() == null).toList();
        return ItineraryZoneTimeline.fromMainPath(initial, main, row -> row.entry().getId(),
                ItineraryTimingEditSummary::timing, row -> transfers.getOrDefault(row.entry(), row.entry().getOutgoingTransfer()));
    }

    static void validateInheritedZones(List<ItineraryTimingEditSummary> itinerary,
                                       Map<ItineraryEntry, ItineraryTiming> proposed, String initial) {
        var timeline = timeline(initial, withTimings(itinerary, proposed));
        if (timeline.transitions().isEmpty()) {
            return;
        }
        for (var row : itinerary) {
            var timing = proposed.getOrDefault(row.entry(), row.timing());
            if (!timeline.at(timing.start().toInstant()).getId().equals(timing.zone())) {
                throw new BaseApiException("The proposed clocks leave an entry outside its inherited zone",
                        ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.ZONE_POSITION);
            }
        }
    }

    static List<ItineraryTimingEditSummary> insert(List<ItineraryTimingEditSummary> route,
            ItineraryTimingEditSummary inserted, ItineraryTiming timing,
            ItineraryTimingEditSummary anchor, boolean after) {
        var proposed = new ArrayList<>(route);
        if (anchor != null) {
            proposed.add(route.indexOf(anchor) + (after ? 1 : 0), inserted);
            return proposed;
        }
        var start = timing.start().toInstant();
        int position = 0;
        while (position < route.size() && route.get(position).timing().start().toInstant().compareTo(start) <= 0) {
            position++;
        }
        proposed.add(position, inserted);
        return proposed;
    }

    static boolean removesZone(List<ItineraryTransferRemovalSummary> removed) {
        return removed.stream().anyMatch(removal -> removal.transfer().destinationZone() != null);
    }

    static boolean needsReview(ItineraryTiming timing, List<ItineraryTransferRemovalSummary> disconnected,
                               ItineraryZoneReview review) {
        return review.confirmsPreview() || timing.destinationZone() != null || removesZone(disconnected);
    }

    static boolean choosesZone(ItineraryTransfer transfer) {
        return transfer != null && transfer.destinationZone() != null;
    }

    static void requireNoAlternativeZoneChoice(Long alternativeId, String destinationZone) {
        if (alternativeId != null && destinationZone != null) {
            throw ItineraryAlternativePeriod.zoneConflict();
        }
    }

    static Map<ItineraryEntry, ItineraryTransfer> withoutTransfers(List<ItineraryTimingEditSummary> itinerary,
            List<ItineraryTransferRemovalSummary> removed) {
        var sourceIds = Set.copyOf(removed.stream().map(removal -> removal.transfer().fromEntryId()).toList());
        return withoutTransfersFrom(itinerary, sourceIds);
    }

    static Map<ItineraryEntry, ItineraryTransfer> withoutTransfersFrom(List<ItineraryTimingEditSummary> itinerary,
            Set<Long> sourceIds) {
        var overrides = new HashMap<ItineraryEntry, ItineraryTransfer>();
        itinerary.stream().map(ItineraryTimingEditSummary::entry)
                .filter(entry -> sourceIds.contains(entry.getId()))
                .forEach(entry -> overrides.put(entry, null));
        return overrides;
    }

    static Map<ItineraryEntry, ItineraryTiming> plan(List<ItineraryTimingEditSummary> original,
            List<ItineraryTimingEditSummary> proposed, Map<ItineraryEntry, ItineraryTiming> timingOverrides,
            Map<ItineraryEntry, ItineraryTransfer> transfers, String previousInitial, String initial,
            ItineraryZoneReview review, String operation) {
        return plan(original, proposed, timingOverrides, transfers, previousInitial, initial, review, operation, List.of());
    }

    static Map<ItineraryEntry, ItineraryTiming> plan(List<ItineraryTimingEditSummary> original,
            List<ItineraryTimingEditSummary> proposed, Map<ItineraryEntry, ItineraryTiming> timingOverrides,
            Map<ItineraryEntry, ItineraryTransfer> transfers, String previousInitial, String initial,
            ItineraryZoneReview review, String operation, List<ItineraryTimingEditSummary> preserveClocks) {
        if (!preserveClocks.isEmpty()) {
            // A start moved into a free gap must not push an unlocked neighbour.
            var explicit = new HashMap<>(timingOverrides);
            preserveClocks.forEach(row -> explicit.put(row.entry(), row.timing()));
            timingOverrides = explicit;
        }
        var timings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        try {
            mapRoute(proposed, timingOverrides, transfers, initial, review, timings);
            for (var row : preserveClocks) {
                if (!row.timing().end().toLocalDateTime().equals(timings.get(row.entry()).end().toLocalDateTime())) {
                    throw new BaseApiException("Remapping would change a retained end clock",
                            ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.ENTRY, row.name());
                }
            }
        } catch (BaseApiException conflict) {
            switch (conflict.getErrorCode()) {
                case ITINERARY_CLOCK_GAP, ITINERARY_END_OUTSIDE_TRIP, ITINERARY_ENTRY_OVERLAP, ITINERARY_START_DATE_CHANGE -> {
                    var context = new ArrayList<>(conflict.getContext());
                    context.add(new ItineraryZonePreview(null, previousInitial, initial,
                            preview(original, proposed, timings, transfers)));
                    var blocked = new BaseApiException("The itinerary zone proposal is blocked", conflict.getErrorCode(),
                            context.toArray());
                    blocked.initCause(conflict);
                    throw blocked;
                }
                default -> throw conflict;
            }
        }
        var changes = preview(original, proposed, timings, transfers);
        ItineraryZonePreview.requireApproval(review, operation, previousInitial, initial, changes);
        return timings;
    }

    static void mapRoute(List<ItineraryTimingEditSummary> proposed, Map<ItineraryEntry, ItineraryTiming> timingOverrides,
                         Map<ItineraryEntry, ItineraryTransfer> transfers, String initial, ItineraryZoneReview review,
                         Map<ItineraryEntry, ItineraryTiming> timings) {
        var main = proposed.stream().filter(row -> row.alternativeId() == null).toList();
        mapTimings(main, timingOverrides, transfers, ItineraryTiming.requireNamedZone(initial), review, timings);
        var alternatives = proposed.stream().filter(row -> row.alternativeId() != null)
                .collect(Collectors.groupingBy(ItineraryTimingEditSummary::alternativeId, LinkedHashMap::new,
                        Collectors.toList()));
        ItineraryZoneTimeline inherited = null;
        if (!alternatives.isEmpty()) {
            inherited = timeline(initial, withTimings(main, timings), transfers);
            for (var path : alternatives.values()) {
                var first = path.getFirst();
                var start = timingOverrides.getOrDefault(first.entry(), first.timing()).start().toInstant();
                mapTimings(path, timingOverrides, transfers, inherited.at(start), review, timings);
            }
        }
        validateStayZones(proposed, timings);
        if (inherited != null) {
            ItineraryAlternativePlanner.requireValid(proposed, timings, inherited);
        }
    }

    static List<ItineraryTimingEditSummary> withTimings(List<ItineraryTimingEditSummary> rows,
                                                       Map<ItineraryEntry, ItineraryTiming> timings) {
        return rows.stream().map(row -> row.withTiming(timings.getOrDefault(row.entry(), row.timing()))).toList();
    }

    static void validateStayZones(List<ItineraryTimingEditSummary> proposed, Map<ItineraryEntry, ItineraryTiming> timings) {
        var zonesByStay = new HashMap<Long, String>();
        for (var row : proposed) {
            var stayId = row.entry().getStayId();
            if (stayId != null) {
                var zone = timings.getOrDefault(row.entry(), row.timing()).zone();
                var previous = zonesByStay.putIfAbsent(stayId, zone);
                if (previous != null) {
                    validateStayZone(row.name(), previous, zone);
                }
            }
        }
    }

    static void validateStayZone(String name, String checkInZone, String checkOutZone) {
        if (!checkInZone.equals(checkOutZone)) {
            throw new BaseApiException("The stay endpoints inherit different zones", ITINERARY_ENTRY_OVERLAP,
                    ItineraryTimingIssue.STAY_ZONE, name);
        }
    }

    private static void mapTimings(List<ItineraryTimingEditSummary> proposed,
            Map<ItineraryEntry, ItineraryTiming> timingOverrides, Map<ItineraryEntry, ItineraryTransfer> transfers,
            ZoneId zone, ItineraryZoneReview review, Map<ItineraryEntry, ItineraryTiming> timings) {
        ItineraryTimingEditSummary previous = null;
        ItineraryTiming lastTiming = null;
        ItineraryTransfer incoming = null;
        Instant earliest = null;

        for (var row : proposed) {
            var entry = row.entry();
            var desired = timingOverrides.getOrDefault(entry, row.timing());
            var timing = inZone(row, desired, zone, review);
            timings.put(entry, timing);
            if (earliest != null && timing.start().toInstant().isBefore(earliest)) {
                if (entry.isFixedStart() || timingOverrides.containsKey(entry)
                        || entry.getId() == null || (row.alternativeId() == null && !timing.date().equals(lastTiming.date()))) {
                    if (incoming != null && incoming.minutes() > 0) {
                        throw new BaseApiException("The retained transfer conflicts with the zone proposal",
                                ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.TRANSFER,
                                incoming.minutes(), previous.name(), row.name());
                    }
                    var issue = entry.isFixedStart() ? ItineraryTimingIssue.FIXED_START : ItineraryTimingIssue.ENTRY;
                    throw new BaseApiException("The proposed zone would change route order", ITINERARY_ENTRY_OVERLAP,
                            issue, row.name());
                }
                timing = timing.withStartAt(earliest);
                timings.put(entry, timing);
                if (!timing.date().equals(desired.date())) {
                    throw new BaseApiException("Zone propagation would change the start date", ITINERARY_START_DATE_CHANGE,
                            row.name(), desired.date());
                }
            }
            if (!timing.fitsTripDates(row.tripStart(), row.tripEnd())) {
                if (timing.end().toLocalDate().isBefore(row.tripStart())) {
                    throw new BaseApiException("The proposed zone puts an arrival before the trip", ITINERARY_END_OUTSIDE_TRIP,
                            ItineraryTimingIssue.END_BEFORE_TRIP, row.name(), row.tripStart());
                }
                throw new BaseApiException("The proposed zone puts an endpoint outside the trip", ITINERARY_END_OUTSIDE_TRIP,
                        ItineraryTimingIssue.ENTRY, row.name(), row.tripEnd());
            }
            if (incoming != null && !Objects.equals(incoming.toEntryId(), entry.getId())) {
                throw new BaseApiException("A retained transfer would span other entries", ITINERARY_ENTRY_OVERLAP,
                        ItineraryTimingIssue.TRANSFER, incoming.minutes(), previous.name(), row.name());
            }
            previous = row;
            lastTiming = timing;
            incoming = transfers.getOrDefault(entry, entry.getOutgoingTransfer());
            earliest = timing.end().toInstant().plusSeconds(incoming == null ? 0 : incoming.minutes() * 60L);
            zone = choosesZone(incoming) ? ZoneId.of(incoming.destinationZone()) : timing.endZone();
            if (choosesZone(incoming)
                    && !ItineraryTiming.endpointFitsTripDates(earliest.atZone(zone).toOffsetDateTime(), zone,
                            row.tripStart(), row.tripEnd())) {
                var targetId = incoming.toEntryId();
                throw new BaseApiException("Transfer arrival falls outside the trip", ITINERARY_ENTRY_OVERLAP,
                        ItineraryTimingIssue.TRANSFER, incoming.minutes(), row.name(),
                        proposed.stream().filter(target -> Objects.equals(target.entry().getId(), targetId))
                                .findFirst().orElseThrow().name());
            }
        }

    }

    private static ItineraryTiming inZone(ItineraryTimingEditSummary row, ItineraryTiming desired,
                                          ZoneId zone, ItineraryZoneReview review) {
        var candidates = desired.localStartsOn(desired.date(), zone);
        if (candidates.size() == 1) {
            return candidates.getFirst();
        }
        var choiceKey = ItineraryZoneReview.timeChoiceKey(row.entry());
        var offset = review.offsetFor(choiceKey);
        if (offset == null) {
            throw ItineraryZoneStartChoices.required(choiceKey, previewName(row), candidates);
        }
        return candidates.stream().filter(candidate -> candidate.hasStartOffset(offset)).findFirst()
                .orElseThrow(() -> new BaseApiException("Offset does not resolve a proposed zone correction",
                        ITINERARY_START_OFFSET_NOT_AVAILABLE, offset));
    }

    static List<ItineraryZonePreview.EntryChange> preview(List<ItineraryTimingEditSummary> original,
            List<ItineraryTimingEditSummary> proposed, Map<ItineraryEntry, ItineraryTiming> timings,
            Map<ItineraryEntry, ItineraryTransfer> transfers) {
        var changes = new ArrayList<ItineraryZonePreview.EntryChange>();
        var originalEntries = Set.copyOf(original.stream().map(ItineraryTimingEditSummary::entry).toList());
        for (var row : proposed) {
            var entry = row.entry();
            var after = timings.get(entry);
            if (after == null) {
                continue;
            }
            var before = originalEntries.contains(entry) ? entry.getTiming() : null;
            var beforeTransfer = before == null ? null : entry.getOutgoingTransfer();
            var afterTransfer = transfers.getOrDefault(entry, entry.getOutgoingTransfer());
            if (!Objects.equals(before, after) || !Objects.equals(beforeTransfer, afterTransfer)) {
                changes.add(new ItineraryZonePreview.EntryChange(entry.getId(), previewName(row),
                        before == null ? null : MappedTiming.from(before), MappedTiming.from(after),
                        before == null ? null : MappedTransfer.from(before, beforeTransfer),
                        MappedTransfer.from(after, afterTransfer)));
            }
        }
        var retainedEntries = Set.copyOf(proposed.stream().map(ItineraryTimingEditSummary::entry).toList());
        for (var removed : original) {
            if (!retainedEntries.contains(removed.entry())) {
                changes.add(new ItineraryZonePreview.EntryChange(removed.entry().getId(), previewName(removed),
                        MappedTiming.from(removed.timing()), null,
                        MappedTransfer.from(removed.timing(), removed.entry().getOutgoingTransfer()), null));
            }
        }
        return List.copyOf(changes);
    }

    static String previewName(ItineraryTimingEditSummary row) {
        var typedItem = row.entry().getTypedItem();
        if (typedItem != null && typedItem.kind().isStayEndpoint()) {
            return (typedItem.kind() == ItineraryItemKind.CHECK_IN ? "Check-in: " : "Check-out: ") + row.name();
        }
        return row.name();
    }
}
