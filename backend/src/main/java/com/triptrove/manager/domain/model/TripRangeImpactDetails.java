package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.TripRangeChange.Occurrence;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;
import static com.triptrove.manager.domain.model.TripRangeIntent.KEEP_DATES;
import static com.triptrove.manager.domain.model.TripRangeIntent.SHIFT;
import static java.time.temporal.ChronoUnit.DAYS;

public record TripRangeImpactDetails(LocalDate currentFromDate, LocalDate currentToDate,
                                     TripRangeIntent intent, boolean intentRequired, long dayOffset,
                                     List<DayMapping> movedDays, List<Blocker> blockers, String confirmation,
                                     Map<LocalDate, List<ItineraryMovedDayDetails.StayChange>> shiftedStays) {
    public record DayMapping(LocalDate fromDate, LocalDate toDate, String note, List<EntryMapping> entries) {
        public record EntryMapping(long entryId, String name, ItineraryTiming before, ItineraryTiming after,
                                   List<String> startOffsets) {
        }
    }

    public record Blocker(LocalDate date, Kind kind, String content, String clock, String timeZone) {
        public Blocker(LocalDate date, Kind kind, String content) {
            this(date, kind, content, null, null);
        }

        public enum Kind {
            DAY_NOTE, ENTRY, OVERNIGHT_ENTRY, CLOCK_GAP, FIXED_START, START_OFF_DATE, END_OUTSIDE_TRIP, OVERLAP, ZONE_POSITION,
            ALTERNATIVE_BOUNDARY, ALTERNATIVE_PERIOD_OVERLAP, ALTERNATIVE_ZONE
        }

        private BaseApiException toException(LocalDate tripEnd) {
            return switch (kind) {
                case DAY_NOTE -> new BaseApiException("Proposed trip dates omit the day note on " + date,
                        RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRIP_DATES_WITH_DAY_NOTE, date);
                case ENTRY, OVERNIGHT_ENTRY, ALTERNATIVE_BOUNDARY -> new BaseApiException("Proposed trip dates omit occupied time on " + date,
                        RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRIP_DATES, date, content);
                case CLOCK_GAP -> new BaseApiException("Mapped start " + clock + " falls in a gap on " + date,
                        ITINERARY_CLOCK_GAP, ItineraryTimingIssue.DATE_SHIFT, content, clock, timeZone, date);
                case FIXED_START -> new BaseApiException("Date shift would push a fixed start on " + date,
                        ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.DATE_SHIFT_FIXED_START, content, date);
                case START_OFF_DATE -> new BaseApiException("Date shift would push a start off " + date,
                        ITINERARY_START_DATE_CHANGE, ItineraryTimingIssue.DATE_SHIFT, content, date);
                case END_OUTSIDE_TRIP -> new BaseApiException("Shifted entry would end outside the trip",
                        ITINERARY_END_OUTSIDE_TRIP, ItineraryTimingIssue.DATE_SHIFT, content, tripEnd);
                case OVERLAP -> new BaseApiException("Shifted entry overlaps an entry on another date",
                        ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.DATE_SHIFT, content, date);
                case ZONE_POSITION -> new BaseApiException("Shifted entry would lose its inherited zone on " + date,
                        ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.DATE_SHIFT_ZONE_POSITION, content, date);
                case ALTERNATIVE_PERIOD_OVERLAP -> new BaseApiException("Shifted alternative periods overlap",
                        ITINERARY_ENTRY_OVERLAP, ItineraryTimingIssue.ALTERNATIVE_PERIOD);
                case ALTERNATIVE_ZONE -> ItineraryAlternativePeriod.zoneConflict();
            };
        }
    }

    public static TripRangeImpactDetails mapDays(List<ItineraryDateContentSummary> rows, TripRangeChange change) {
        var current = rows.getFirst();
        var from = change.from();
        var to = change.to();
        boolean equalLength = DAYS.between(from, to) == DAYS.between(current.tripFrom(), current.tripTo());
        boolean nonContainingRange = (from.isBefore(current.tripFrom()) && to.isBefore(current.tripTo()))
                || (from.isAfter(current.tripFrom()) && to.isAfter(current.tripTo()));
        boolean intentRequired = nonContainingRange && !equalLength;
        var intent = intentRequired ? change.intent() : nonContainingRange ? SHIFT : KEEP_DATES;
        if ((change.intent() != null && change.intent() != intent)
                || (intent != SHIFT && !change.occurrences().isEmpty())) {
            throw reviewChanged();
        }
        var blockers = new LinkedHashSet<Blocker>();
        long offset = intent == SHIFT ? DAYS.between(current.tripFrom(), from) : 0;
        var movedDays = intent == SHIFT ? mapShift(rows, change, offset, blockers) : List.<DayMapping>of();
        if (intent == KEEP_DATES) {
            findCalendarDateBlockers(rows, change, blockers);
            findAlternativePeriodBlockers(rows, Map.of(), change, blockers, null);
        }
        var confirmation = intent != null && (intent == SHIFT || intentRequired)
                && blockers.isEmpty() && !hasUnresolvedStarts(movedDays)
                ? confirmationFor(rows, change, intent, movedDays)
                : null;
        return new TripRangeImpactDetails(current.tripFrom(), current.tripTo(), intent, intentRequired, offset, movedDays,
                blockers.stream().sorted(Comparator.comparing(Blocker::date)).toList(), confirmation,
                intent == SHIFT && confirmation != null ? shiftedStays(rows, offset) : Map.of());
    }

    private static Map<LocalDate, List<ItineraryMovedDayDetails.StayChange>> shiftedStays(
            List<ItineraryDateContentSummary> rows, long offset) {
        var byStay = rows.stream().filter(row -> row.stayId() != null)
                .collect(Collectors.groupingBy(ItineraryDateContentSummary::stayId, LinkedHashMap::new, Collectors.toList()));
        var byDate = new HashMap<LocalDate, List<ItineraryMovedDayDetails.StayChange>>();
        for (var endpoints : byStay.values()) {
            var checkIn = endpoints.stream().filter(row -> row.itemKind() == ItineraryItemKind.CHECK_IN).findFirst().orElseThrow();
            var checkOut = endpoints.stream().filter(row -> row.itemKind() == ItineraryItemKind.CHECK_OUT).findFirst().orElseThrow();
            var arrival = checkIn.date();
            var departure = checkOut.date();
            var change = ItineraryMovedDayDetails.StayChange.between(checkIn.stayId(), checkIn.stayName(),
                    arrival, departure, arrival.plusDays(offset), departure.plusDays(offset));
            byDate.computeIfAbsent(arrival, ignored -> new ArrayList<>()).add(change);
            byDate.computeIfAbsent(departure, ignored -> new ArrayList<>()).add(change);
        }
        return byDate;
    }

    Map<LocalDate, ItineraryMovedDayDetails> movedDayNotices() {
        return movedDays.stream().collect(Collectors.toMap(DayMapping::fromDate, day -> {
            var clocks = day.entries().stream().map(entry -> ItineraryMovedDayDetails.ClockChange.between(
                    entry.entryId(), entry.name(), entry.before(), entry.after(), null)).toList();
            return new ItineraryMovedDayDetails(day.fromDate(), List.of(day.fromDate()), clocks,
                    shiftedStays.getOrDefault(day.fromDate(), List.of()));
        }));
    }

    private static List<DayMapping> mapShift(List<ItineraryDateContentSummary> rows, TripRangeChange change,
                                             long offset, Set<Blocker> blockers) {
        var firstTrimmedDate = change.to().plusDays(1);
        var afterMappedRange = rows.getFirst().tripTo().plusDays(offset + 1);
        var trimmedDates = firstTrimmedDate.isBefore(afterMappedRange)
                ? firstTrimmedDate.datesUntil(afterMappedRange).toList()
                : List.<LocalDate>of();
        var contentByDay = rows.stream().filter(row -> row.dayNote() != null || row.timing() != null)
                .collect(Collectors.groupingBy(ItineraryDateContentSummary::date, LinkedHashMap::new, Collectors.toList()));
        var usedChoices = new HashSet<Long>();
        var earliestAlternativeStarts = new HashMap<Long, OffsetDateTime>();
        var movedDays = contentByDay.entrySet().stream()
                .map(day -> mapShiftedDay(day.getKey(), day.getKey().plusDays(offset), day.getValue(), change,
                        trimmedDates, blockers, usedChoices, earliestAlternativeStarts))
                .toList();
        if (!usedChoices.containsAll(change.occurrences().keySet())) {
            throw reviewChanged();
        }
        if (blockers.isEmpty() && !hasUnresolvedStarts(movedDays)) {
            findOverlapsBetweenMappedDays(rows, movedDays, blockers);
            var shifted = movedDays.stream().flatMap(day -> day.entries().stream())
                    .collect(Collectors.toMap(DayMapping.EntryMapping::entryId, DayMapping.EntryMapping::after));
            if (!shifted.isEmpty()) {
                var mainPath = rows.stream().filter(row -> row.timing() != null && row.alternativeId() == null).toList();
                var main = ItineraryZoneTimeline.fromMainPath(rows.getFirst().initialZone(), mainPath,
                        ItineraryDateContentSummary::entryId, row -> shifted.get(row.entryId()),
                        ItineraryDateContentSummary::outgoingTransfer);
                findInheritedZoneBlockers(rows, shifted, main, blockers);
                findAlternativePeriodBlockers(rows, shifted, change, blockers, main);
            }
        }
        return movedDays;
    }

    private static void findAlternativePeriodBlockers(List<ItineraryDateContentSummary> rows,
            Map<Long, ItineraryTiming> shifted, TripRangeChange change, Set<Blocker> blockers, ItineraryZoneTimeline main) {
        var alternatives = rows.stream().filter(row -> row.alternativeId() != null)
                .collect(Collectors.groupingBy(ItineraryDateContentSummary::alternativeId, LinkedHashMap::new, Collectors.toList()));
        var periods = new ArrayList<ItineraryAlternativePeriod>();
        var subjects = new HashMap<ItineraryAlternativePeriod, String>();
        for (var route : alternatives.values()) {
            var member = route.getFirst();
            var timings = route.stream().map(row -> shifted.getOrDefault(row.entryId(), row.timing())).toList();
            var period = ItineraryAlternativePeriod.covering(timings,
                    member.incomingBoundary(), member.outgoingBoundary());
            if ((member.incomingBoundary() != null || member.outgoingBoundary() != null)
                    && !period.fitsTrip(change.from(), change.to())) {
                var date = period.start().toLocalDate().isBefore(change.from())
                        ? period.start().toLocalDate() : period.end().toLocalDate();
                blockers.add(new Blocker(date, Blocker.Kind.ALTERNATIVE_BOUNDARY, member.entryName()));
            }
            if (main != null && !period.fitsZone(timings, main)) {
                blockers.add(new Blocker(period.start().toLocalDate(), Blocker.Kind.ALTERNATIVE_ZONE, member.entryName()));
            }
            periods.add(period);
            subjects.put(period, member.entryName());
        }
        if (!shifted.isEmpty()) {
            var conflict = ItineraryAlternativePeriod.firstConflict(periods);
            if (conflict != null) {
                blockers.add(new Blocker(conflict.start().toLocalDate(), Blocker.Kind.ALTERNATIVE_PERIOD_OVERLAP,
                        subjects.get(conflict)));
            }
        }
    }

    private static DayMapping mapShiftedDay(LocalDate original, LocalDate target,
                                             List<ItineraryDateContentSummary> rows, TripRangeChange change,
                                             List<LocalDate> trimmedDates, Set<Blocker> blockers, Set<Long> usedChoices,
                                             Map<Long, OffsetDateTime> earliestAlternativeStarts) {
        var note = rows.getFirst().dayNote();
        var trimmed = outside(target, change.from(), change.to());
        if (trimmed && note != null) {
            blockers.add(new Blocker(target, Blocker.Kind.DAY_NOTE, note));
        }

        var entries = rows.stream().filter(row -> row.timing() != null).toList();
        var mapped = new ArrayList<DayMapping.EntryMapping>(entries.size());
        for (var entry : entries) {
            if (trimmed) {
                blockers.add(new Blocker(target, Blocker.Kind.ENTRY, entry.entryName()));
                mapped.add(new DayMapping.EntryMapping(entry.entryId(), entry.entryName(), entry.timing(), null, List.of()));
            } else {
                mapped.add(resolveProposal(entry, target, change.occurrences(), blockers, usedChoices));
            }
        }
        if (mapped.stream().allMatch(entry -> entry.after() != null)) {
            propagateShiftedStarts(target, change, entries, mapped, trimmedDates, blockers, earliestAlternativeStarts);
        }
        return new DayMapping(original, target, note, List.copyOf(mapped));
    }

    private static DayMapping.EntryMapping resolveProposal(ItineraryDateContentSummary entry, LocalDate target,
            Map<Long, Occurrence> chosenOccurrences, Set<Blocker> blockers, Set<Long> usedChoices) {
        var before = entry.timing();
        List<ItineraryTiming> candidates;
        try {
            candidates = before.localStartsOn(target, ZoneId.of(before.zone()));
        } catch (BaseApiException exception) {
            if (exception.getErrorCode() != ITINERARY_CLOCK_GAP) {
                throw exception;
            }
            blockers.add(new Blocker(target, Blocker.Kind.CLOCK_GAP, entry.entryName(), before.startTime().toString(),
                    before.zone()));
            return new DayMapping.EntryMapping(entry.entryId(), entry.entryName(), before, null, List.of());
        }
        if (candidates.size() == 1) {
            return new DayMapping.EntryMapping(entry.entryId(), entry.entryName(), before, candidates.getFirst(), List.of());
        }
        var offsets = candidates.stream().map(timing -> timing.start().getOffset().getId()).toList();
        var occurrence = chosenOccurrences.get(entry.entryId());
        if (occurrence == null) {
            return new DayMapping.EntryMapping(entry.entryId(), entry.entryName(), before, null, offsets);
        }
        usedChoices.add(entry.entryId());
        return new DayMapping.EntryMapping(entry.entryId(), entry.entryName(), before,
                occurrence == Occurrence.SECOND ? candidates.getLast() : candidates.getFirst(), offsets);
    }

    private static void propagateShiftedStarts(LocalDate target, TripRangeChange change,
            List<ItineraryDateContentSummary> entries, List<DayMapping.EntryMapping> mapped,
            List<LocalDate> trimmedDates, Set<Blocker> blockers, Map<Long, OffsetDateTime> earliestAlternativeStarts) {
        OffsetDateTime previousMainEnd = null;
        ItineraryTransfer mainTransfer = null;
        for (int i = 0; i < mapped.size(); i++) {
            var entry = mapped.get(i);
            var source = entries.get(i);
            var timing = entry.after();
            var alternativeId = source.alternativeId();
            var requiredStart = alternativeId != null ? earliestAlternativeStarts.get(alternativeId)
                    : previousMainEnd == null ? null : ItineraryTransfer.arrivalAfter(previousMainEnd,
                            ItineraryTransfer.between(mainTransfer, entry.entryId()));
            if (requiredStart != null && timing.start().isBefore(requiredStart)) {
                if (source.fixedStart()) {
                    blockers.add(new Blocker(target, Blocker.Kind.FIXED_START, entry.name()));
                    return;
                }
                timing = timing.withStartAt(requiredStart.toInstant());
                mapped.set(i, new DayMapping.EntryMapping(entry.entryId(), entry.name(), entry.before(), timing,
                        entry.startOffsets()));
            }
            if (!timing.date().equals(target)) {
                blockers.add(new Blocker(target, Blocker.Kind.START_OFF_DATE, entry.name()));
                return;
            }
            if (!timing.fitsTripDates(change.from(), change.to())) {
                if (timing.end().toLocalDate().isBefore(change.from())) {
                    blockers.add(new Blocker(timing.end().toLocalDate(), Blocker.Kind.OVERNIGHT_ENTRY, entry.name()));
                } else if (!markOvernightBlockers(trimmedDates, timing, entry.name(), blockers)) {
                    blockers.add(new Blocker(target, Blocker.Kind.END_OUTSIDE_TRIP, entry.name()));
                }
            }
            var outgoing = source.outgoingTransfer();
            if (alternativeId == null) {
                previousMainEnd = timing.end();
                mainTransfer = outgoing;
            } else {
                earliestAlternativeStarts.put(alternativeId, ItineraryTransfer.arrivalAfter(timing.end(), outgoing));
            }
            findTransferArrivalBlocker(change, timing, outgoing, entry.name(), blockers);
        }
    }

    private static void findOverlapsBetweenMappedDays(List<ItineraryDateContentSummary> rows, List<DayMapping> movedDays,
                                                     Set<Blocker> blockers) {
        var entries = movedDays.stream().flatMap(day -> day.entries().stream())
                .sorted(Comparator.comparing(entry -> entry.after().start().toInstant())).toList();
        var alternatives = new HashMap<Long, Long>();
        rows.stream().filter(row -> row.entryId() != null)
                .forEach(row -> alternatives.put(row.entryId(), row.alternativeId()));
        var latestEndByPath = new HashMap<Long, DayMapping.EntryMapping>();
        for (var entry : entries) {
            var alternativeId = alternatives.get(entry.entryId());
            var latestEnd = latestEndByPath.get(alternativeId);
            if (latestEnd != null && entry.after().overlaps(latestEnd.after())) {
                blockers.add(new Blocker(entry.after().date(), Blocker.Kind.OVERLAP, entry.name()));
            }
            if (latestEnd == null || entry.after().end().isAfter(latestEnd.after().end())) {
                latestEndByPath.put(alternativeId, entry);
            }
        }
    }

    private static void findInheritedZoneBlockers(List<ItineraryDateContentSummary> rows, Map<Long, ItineraryTiming> shifted,
            ItineraryZoneTimeline timeline, Set<Blocker> blockers) {
        if (!timeline.transitions().isEmpty()) {
            for (var row : rows) {
                var timing = shifted.get(row.entryId());
                if (timing != null && row.alternativeId() == null
                        && !timeline.at(timing.start().toInstant()).getId().equals(timing.zone())) {
                    blockers.add(new Blocker(timing.date(), Blocker.Kind.ZONE_POSITION, row.entryName()));
                }
            }
        }
    }

    private static boolean hasUnresolvedStarts(List<DayMapping> movedDays) {
        return movedDays.stream().flatMap(day -> day.entries().stream())
                .anyMatch(entry -> entry.after() == null && !entry.startOffsets().isEmpty());
    }

    private static void findCalendarDateBlockers(List<ItineraryDateContentSummary> rows, TripRangeChange change,
                                                   Set<Blocker> blockers) {
        var current = rows.getFirst();
        var removed = current.tripFrom().datesUntil(current.tripTo().plusDays(1))
                .filter(date -> outside(date, change.from(), change.to()))
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (removed.isEmpty()) {
            return;
        }
        for (var row : rows) {
            if (removed.contains(row.date())) {
                if (row.dayNote() != null) {
                    blockers.add(new Blocker(row.date(), Blocker.Kind.DAY_NOTE, row.dayNote()));
                }
                if (row.timing() != null) {
                    blockers.add(new Blocker(row.date(), Blocker.Kind.ENTRY, row.entryName()));
                }
            }
            if (row.timing() != null && !row.timing().fitsTripDates(change.from(), change.to())) {
                var arrivalDate = row.timing().end().toLocalDate();
                if (arrivalDate.isBefore(change.from()) && !removed.contains(row.date())) {
                    blockers.add(new Blocker(arrivalDate, Blocker.Kind.OVERNIGHT_ENTRY, row.entryName()));
                }
                markOvernightBlockers(removed, row.timing(), row.entryName(), blockers);
            }
            if (!removed.contains(row.date())) {
                findTransferArrivalBlocker(change, row.timing(), row.outgoingTransfer(), row.entryName(), blockers);
            }
        }
    }

    private static void findTransferArrivalBlocker(TripRangeChange change, ItineraryTiming timing,
            ItineraryTransfer transfer, String name, Set<Blocker> blockers) {
        if (transfer != null && transfer.destinationZone() != null) {
            var zone = ZoneId.of(transfer.destinationZone());
            var arrival = ItineraryTransfer.arrivalAfter(timing.end(), transfer)
                    .atZoneSameInstant(zone).toOffsetDateTime();
            if (!ItineraryTiming.endpointFitsTripDates(arrival, zone, change.from(), change.to())) {
                blockers.add(new Blocker(arrival.toLocalDate(), Blocker.Kind.OVERNIGHT_ENTRY, name));
            }
        }
    }

    private static boolean markOvernightBlockers(Iterable<LocalDate> removed, ItineraryTiming timing,
                                                  String name, Set<Blocker> blockers) {
        var end = timing.end();
        var zone = timing.endZone();
        boolean occupiesRemovedDate = false;
        for (var date : removed) {
            if (date.isAfter(timing.date()) && !date.isAfter(end.toLocalDate())) {
                var dayStart = date.atStartOfDay(zone);
                if (dayStart.toLocalDate().equals(date) && end.toInstant().isAfter(dayStart.toInstant())) {
                    blockers.add(new Blocker(date, Blocker.Kind.OVERNIGHT_ENTRY, name));
                    occupiesRemovedDate = true;
                }
            }
        }
        return occupiesRemovedDate;
    }

    private static String confirmationFor(List<ItineraryDateContentSummary> rows, TripRangeChange change,
                                            TripRangeIntent intent, List<DayMapping> movedDays) {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is required for date confirmation", exception);
        }
        var current = rows.getFirst();
        appendTo(digest, current.tripFrom(), current.tripTo(), current.initialZone(), change.from(), change.to(), intent);
        for (var row : rows) {
            appendTo(digest, row.dayId(), row.date(), row.dayNote(), row.entryId(), row.entryName(), row.fixedStart(),
                    row.timing(), row.outgoingTransfer());
            if (row.alternativeId() != null) {
                appendTo(digest, row.alternativeId());
                if (row.incomingBoundary() != null || row.outgoingBoundary() != null) {
                    appendTo(digest, row.incomingBoundary(), row.outgoingBoundary());
                }
            }
        }
        movedDays.forEach(day -> day.entries().forEach(entry -> appendTo(digest, entry.entryId(),
                change.occurrences().get(entry.entryId()), entry.after().start(), entry.after().end())));
        return HexFormat.of().formatHex(digest.digest());
    }

    private static void appendTo(MessageDigest digest, Object... parts) {
        var size = ByteBuffer.allocate(Integer.BYTES);
        for (var part : parts) {
            var bytes = Objects.toString(part, "").getBytes(StandardCharsets.UTF_8);
            digest.update(size.clear().putInt(bytes.length).array());
            digest.update(bytes);
        }
    }

    private static BaseApiException reviewChanged() {
        return new BaseApiException("The reviewed date change is no longer applicable",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRIP_DATES_REVIEW_CHANGED);
    }

    public void requireConfirmed(TripRangeChange change) {
        if (intent == null) {
            throw new BaseApiException("A mixed date change needs explicit intent",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRIP_DATES_INTENT_REQUIRED);
        }
        if (!blockers.isEmpty()) {
            throw blockers.getFirst().toException(change.to());
        }
        if (hasUnresolvedStarts(movedDays)) {
            throw new BaseApiException("The date shift has unconfirmed repeated starts",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRIP_DATES_OCCURRENCE_REQUIRED);
        }
        if (!Objects.equals(confirmation, change.confirmation())) {
            throw reviewChanged();
        }
    }

    private static boolean outside(LocalDate date, LocalDate from, LocalDate to) {
        return date.isBefore(from) || date.isAfter(to);
    }
}
