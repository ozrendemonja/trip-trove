package com.triptrove.manager.domain.model;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static java.time.temporal.ChronoUnit.DAYS;

public record ItineraryMovedDayDetails(LocalDate fromDate, List<LocalDate> departedDates,
                                      List<ClockChange> clockChanges, List<StayChange> stayChanges) {
    public record ClockChange(long entryId, String name, TimingSnapshot before, TimingSnapshot after, String afterEntry) {
        public record TimingSnapshot(String zone, LocalDate date, LocalTime startTime, Boolean secondStartOccurrence,
                                     int plannedMinutes, String destinationZone) {
            static TimingSnapshot from(ItineraryTiming timing) {
                return new TimingSnapshot(timing.zone(), timing.date(), timing.startTime(), timing.secondStartOccurrence(),
                        timing.plannedMinutes(), timing.destinationZone());
            }

            public ItineraryTiming timing() {
                return new ItineraryTiming(zone, date, startTime, secondStartOccurrence, plannedMinutes, destinationZone);
            }
        }

        public static ClockChange between(long entryId, String name, ItineraryTiming before, ItineraryTiming after,
                                          String afterEntry) {
            return new ClockChange(entryId, name, TimingSnapshot.from(before), TimingSnapshot.from(after), afterEntry);
        }

        private ClockChange following(ClockChange earlier) {
            if (earlier == null || !earlier.after.equals(before)) {
                return this;
            }
            var follows = !startChanged() ? earlier.afterEntry : afterEntry;
            return new ClockChange(entryId, name, earlier.before, after, follows);
        }

        private boolean needsRecheck() {
            return after.secondStartOccurrence() != null || !before.zone().equals(after.zone())
                    || startChanged() || endChanged();
        }

        public boolean startChanged() {
            return !before.startTime().equals(after.startTime());
        }

        public boolean endChanged() {
            var previousEnd = before.timing().end();
            var end = after.timing().end();
            return !previousEnd.toLocalTime().equals(end.toLocalTime())
                    || DAYS.between(before.date(), previousEnd.toLocalDate()) != DAYS.between(after.date(), end.toLocalDate());
        }
    }

    public record StayChange(long stayId, String name, LocalDate previousArrival, long previousNights,
                             LocalDate arrival, long nights) {
        public static StayChange between(long stayId, String name, LocalDate previousArrival, LocalDate previousDeparture,
                                        LocalDate arrival, LocalDate departure) {
            return new StayChange(stayId, name, previousArrival, DAYS.between(previousArrival, previousDeparture),
                    arrival, DAYS.between(arrival, departure));
        }

        private StayChange following(StayChange earlier) {
            return earlier != null && earlier.arrival.equals(previousArrival) && earlier.nights == previousNights
                    ? new StayChange(stayId, name, earlier.previousArrival, earlier.previousNights, arrival, nights)
                    : this;
        }

        private boolean needsRecheck() {
            return !arrival.equals(previousArrival) || nights != previousNights;
        }
    }

    ItineraryMovedDayDetails continuing(ItineraryMovedDayDetails earlier, LocalDate destination) {
        var origin = earlier == null ? fromDate : earlier.fromDate;
        if (origin.equals(destination)) return null;

        var departed = earlier == null ? departedDates
                : Stream.concat(earlier.departedDates.stream(), departedDates.stream()).distinct().toList();
        var previousClocks = earlier == null ? Map.<Long, ClockChange>of() : earlier.clockChanges.stream()
                .collect(Collectors.toMap(ClockChange::entryId, Function.identity()));
        var previousStays = earlier == null ? Map.<Long, StayChange>of() : earlier.stayChanges.stream()
                .collect(Collectors.toMap(StayChange::stayId, Function.identity()));
        var clocks = clockChanges.stream().map(change -> change.following(previousClocks.get(change.entryId)))
                .filter(ClockChange::needsRecheck).toList();
        var stays = stayChanges.stream().map(change -> change.following(previousStays.get(change.stayId)))
                .filter(StayChange::needsRecheck).toList();
        return new ItineraryMovedDayDetails(origin, departed, clocks, stays);
    }

    public ItineraryMovedDayDetails forSavedEntries(List<ItineraryDetails.EntrySummary> entries) {
        var timings = entries.stream().collect(Collectors.toMap(
                ItineraryDetails.EntrySummary::entryId, entry -> ClockChange.TimingSnapshot.from(entry.timing())));
        var stays = entries.stream().filter(TypedItineraryEntrySummary.class::isInstance)
                .map(TypedItineraryEntrySummary.class::cast)
                .map(TypedItineraryEntrySummary::stay).filter(Objects::nonNull).distinct()
                .collect(Collectors.toMap(ItineraryStayDetails::stayId, Function.identity()));
        return new ItineraryMovedDayDetails(fromDate, departedDates,
                clockChanges.stream().filter(change -> change.after().equals(timings.get(change.entryId()))).toList(),
                stayChanges.stream().filter(change -> {
                    var stay = stays.get(change.stayId());
                    return stay != null && change.arrival().equals(stay.arrivalDate()) && change.nights() == stay.nights();
                }).toList());
    }
}
