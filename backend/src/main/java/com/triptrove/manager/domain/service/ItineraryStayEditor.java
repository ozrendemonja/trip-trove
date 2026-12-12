package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.AttractionToSchedule.RequiredInput;
import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryEntryRemoval;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryRemovalSummary;
import com.triptrove.manager.domain.model.ItineraryStay;
import com.triptrove.manager.domain.model.ItineraryStayPreview;
import com.triptrove.manager.domain.model.ItineraryStayToAdd;
import com.triptrove.manager.domain.model.ItineraryStayToEdit;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryTimingIssue;
import com.triptrove.manager.domain.model.ItineraryTypedItem;
import com.triptrove.manager.domain.model.ItineraryZoneReview;
import com.triptrove.manager.domain.model.ItineraryZoneStartChoices;
import com.triptrove.manager.domain.model.ItineraryZoneTimeline;
import com.triptrove.manager.domain.repo.ItineraryEntryRemovalRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import com.triptrove.manager.domain.repo.ItineraryStayRepo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;
import static com.triptrove.manager.domain.model.ItineraryItemKind.CHECK_IN;
import static com.triptrove.manager.domain.model.ItineraryItemKind.CHECK_OUT;
import static com.triptrove.manager.domain.model.ItineraryStayPreview.Action.*;
import static com.triptrove.manager.domain.model.ItineraryZoneReview.DRAFT_CHECK_IN;
import static com.triptrove.manager.domain.model.ItineraryZoneReview.DRAFT_CHECK_OUT;
import static com.triptrove.manager.domain.service.ItineraryEntryEditor.*;

@Service
@RequiredArgsConstructor
@Transactional
public class ItineraryStayEditor {
    private static final int INITIAL_ENDPOINT_MINUTES = 15;

    private final ItineraryEntryRepo entries;
    private final ItineraryRepo itineraries;
    private final ItineraryStayRepo stays;
    private final ItineraryEntryRemovalRepo removals;

    public void add(long tripId, ItineraryStayToAdd request, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        LocalDate tripStart;
        LocalDate tripEnd;
        String savedZone;
        if (itinerary.isEmpty()) {
            var trip = itineraries.findSummaryByTripId(tripId)
                    .orElseThrow(() -> new BaseApiException("Itinerary not found for trip", RESOURCE_NOT_FOUND, tripId));
            tripStart = trip.tripStart();
            tripEnd = trip.tripEnd();
            savedZone = trip.timeZone();
        } else {
            var first = itinerary.getFirst();
            tripStart = first.tripStart();
            tripEnd = first.tripEnd();
            savedZone = first.itineraryZone();
        }

        var name = request.booking().name();
        var arrival = request.arrival();
        var checkOutDate = checkOutDate(arrival, request.nights(), tripStart, tripEnd, name);
        requireAvailableNights(itinerary, arrival, checkOutDate, null);

        var checkInPath = new ItineraryPath(arrival, request.alternativeId());
        var checkOutPath = ItineraryPath.main(checkOutDate);
        var checkIns = new ArrayList<>(entriesOn(itinerary, checkInPath));
        if (checkInPath.alternativeId() != null) {
            ItineraryEntryEditor.requireExistingAlternative(itinerary, checkInPath.alternativeId());
        }
        var checkOuts = new ArrayList<>(entriesOn(itinerary, checkOutPath));
        int checkInPosition = positionBefore(checkIns, tripId, request.beforeEntryId());
        var zone = savedZone == null && request.timeZone() != null ? request.timeZone().strip() : savedZone;
        requireActualStarts(request, checkIns.isEmpty(), checkOuts.isEmpty(), zone);

        var timeline = ItineraryZonePlanner.timeline(zone, itinerary);
        var checkInTiming = newTiming(checkIns, checkInPosition, arrival, request.checkInStart(), timeline, itinerary,
                "Check-in: " + name, review, DRAFT_CHECK_IN);
        var checkOutTiming = newTiming(checkOuts, 0, checkOutDate, request.checkOutStart(), timeline, itinerary,
                "Check-out: " + name, review, DRAFT_CHECK_OUT);
        var checkIn = newEndpoint(tripId, name, CHECK_IN, checkInTiming, tripStart, tripEnd, zone)
                .onAlternative(checkInPath.alternativeId());
        var checkOut = newEndpoint(tripId, name, CHECK_OUT, checkOutTiming, tripStart, tripEnd, zone);
        checkIns.add(checkInPosition, checkIn);
        checkOuts.addFirst(checkOut);

        var changedDays = Map.<ItineraryPath, List<ItineraryTimingEditSummary>>of(
                checkInPath, checkIns, checkOutPath, checkOuts);
        var disconnected = disconnectedTransfers(itinerary, changedDays);
        var transfers = ItineraryZonePlanner.withoutTransfers(itinerary, disconnected);
        var route = ItineraryZonePlanner.routeOrder(itinerary);
        var proposed = insert(insert(route, checkIns, checkIn, checkInTiming), checkOuts, checkOut, checkOutTiming);
        var timings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        ItineraryZonePlanner.mapRoute(proposed, Map.of(), transfers, zone, review, timings);
        ItineraryZonePlanner.validateStayZone(name, timings.get(checkIn.entry()).zone(), timings.get(checkOut.entry()).zone());

        if (review.confirmsPreview() || !disconnected.isEmpty()) {
            ItineraryStayPreview.requireApproval(review, ADD, name, arrival, request.nights(), null,
                    ItineraryZonePlanner.preview(route, proposed, timings, transfers), disconnected, List.of(), List.of(tripId, request));
        }

        if (savedZone == null) {
            itineraries.getReferenceById(tripId).initializeTimeZone(zone);
        }
        clearTransfers(itinerary, disconnected);
        timings.forEach(ItineraryEntry::changeInheritedTiming);
        changedDays.values().forEach(ItineraryEntryEditor::renumberPathPositions);
        var stay = stays.save(new ItineraryStay(tripId, request.booking()));
        for (var endpoint : List.of(checkIn, checkOut)) {
            endpoint.entry().linkToNewStay(stay.getId());
            endpoint.entry().changePath(endpoint.alternativeId());
            entries.save(endpoint.entry());
        }
    }

    public void update(long tripId, long stayId, ItineraryStayToEdit request, ItineraryZoneReview review) {
        var stay = stays.findByIdAndTripId(stayId, tripId).orElseThrow(() ->
                new BaseApiException("Stay not found in the trip", RESOURCE_NOT_FOUND, stayId, tripId));
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var checkIn = endpoint(itinerary, stayId, CHECK_IN);
        var checkOut = endpoint(itinerary, stayId, CHECK_OUT);
        var arrival = request.arrival();
        var checkOutDate = checkOutDate(arrival, request.nights(), checkIn.tripStart(), checkIn.tripEnd(),
                request.booking().name());
        requireAvailableNights(itinerary, arrival, checkOutDate, stayId);
        var moving = new LinkedHashMap<ItineraryTimingEditSummary, LocalDate>();
        if (changesPosition(itinerary, checkIn, arrival, request.checkInPosition())) {
            moving.put(checkIn, arrival);
        }
        if (changesPosition(itinerary, checkOut, checkOutDate, request.checkOutPosition())) {
            moving.put(checkOut, checkOutDate);
        }
        if (!moving.isEmpty() || review.confirmsPreview()) {
            moveEndpoints(tripId, itinerary, stay, moving, request, review);
        }
        if (stay.replaceBooking(request.booking())) {
            checkIn.entry().markItemChanged();
        }
        checkIn.entry().changeItemDetails(new ItineraryTypedItem(CHECK_IN, null, request.checkInNote()));
        checkOut.entry().changeItemDetails(new ItineraryTypedItem(CHECK_OUT, null, request.checkOutNote()));
    }

    private static boolean changesPosition(List<ItineraryTimingEditSummary> itinerary, ItineraryTimingEditSummary endpoint,
                                           LocalDate date, ItineraryStayToEdit.Position position) {
        if (!date.equals(endpoint.timing().date())) {
            return true;
        }
        if (position == null) {
            return false;
        }
        var day = entriesOn(itinerary, ItineraryPath.of(endpoint));
        var next = day.indexOf(endpoint) + 1;
        return !Objects.equals(position.beforeEntryId(), next < day.size() ? day.get(next).entry().getId() : null);
    }

    private static void moveEndpoints(long tripId, List<ItineraryTimingEditSummary> itinerary, ItineraryStay stay,
            Map<ItineraryTimingEditSummary, LocalDate> moving, ItineraryStayToEdit request, ItineraryZoneReview review) {
        var remaining = itinerary.stream().filter(row -> !moving.containsKey(row)).toList();
        var changedDays = new LinkedHashMap<ItineraryPath, List<ItineraryTimingEditSummary>>();
        var destinationPaths = new LinkedHashMap<ItineraryEntry, ItineraryPath>();
        moving.forEach((row, date) -> {
            var source = ItineraryPath.of(row);
            var destination = source.date().equals(date) ? source : ItineraryPath.main(date);
            destinationPaths.put(row.entry(), destination);
            changedDays.put(source, new ArrayList<>(entriesOn(remaining, source)));
            changedDays.put(destination, new ArrayList<>(entriesOn(remaining, destination)));
        });
        var zone = itinerary.getFirst().itineraryZone();
        var sourceTransfers = disconnectedTransfers(itinerary, changedDays);
        var timeline = ItineraryZonePlanner.timeline(zone, remaining,
                ItineraryZonePlanner.withoutTransfers(itinerary, sourceTransfers));
        var route = ItineraryZonePlanner.routeOrder(itinerary);
        var proposed = ItineraryZonePlanner.routeOrder(remaining);
        var overrides = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        for (var entry : moving.entrySet()) {
            var endpoint = entry.getKey();
            var date = entry.getValue();
            var destination = destinationPaths.get(endpoint.entry());
            var day = changedDays.get(destination);
            var in = endpoint.entry().getTypedItem().kind() == CHECK_IN;
            var position = in ? request.checkInPosition() : request.checkOutPosition();
            var name = (in ? "Check-in: " : "Check-out: ") + endpoint.name();
            int index;
            ItineraryTiming timing;
            if (day.isEmpty() || endpoint.entry().isFixedStart()) {
                timing = moveKeepingClock(endpoint, date, timeline, remaining.stream().filter(destination::sameRoute).toList(),
                        review, name);
                index = chronologicalPosition(day, timing);
            } else {
                index = position == null ? (in ? day.size() : 0) : positionBefore(day, tripId, position.beforeEntryId());
                timing = positionTiming(day, index, date, endpoint.timing().plannedMinutes(), timeline, name);
            }
            var projected = endpoint.withTiming(timing).onAlternative(destination.alternativeId());
            day.add(index, projected);
            proposed = insert(proposed, day, projected, timing);
            overrides.put(endpoint.entry(), timing);
        }

        var disconnected = disconnectedTransfers(itinerary, changedDays);
        var transfers = ItineraryZonePlanner.withoutTransfers(itinerary, disconnected);
        var timings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        ItineraryZonePlanner.mapRoute(proposed, overrides, transfers, zone, review, timings);
        ItineraryStayPreview.requireApproval(review, EDIT, request.booking().name(), request.arrival(), request.nights(), null,
                ItineraryZonePlanner.preview(route, proposed, timings, transfers), disconnected,
                ItineraryBoundaryRemovalPreview.lostBetween(itinerary, proposed),
                List.of(stay.getId(), stay.getBooking(), request, moving.keySet().stream()
                        .map(row -> List.of(row.entry().getId(), row.entry().getTypedItem(), row.entry().isFixedStart())).toList()));

        clearTransfers(itinerary, disconnected);
        timings.forEach((entry, timing) -> {
            if (overrides.containsKey(entry)) {
                entry.changePath(destinationPaths.get(entry).alternativeId());
                entry.moveTo(timing, false);
            } else {
                entry.changeInheritedTiming(timing);
            }
        });
        changedDays.values().forEach(ItineraryEntryEditor::renumberPathPositions);
    }

    public void remove(long tripId, ItineraryRemovalSummary selected, ItineraryZoneReview review) {
        var stay = selected.stay();
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var checkIn = endpoint(itinerary, stay.getId(), CHECK_IN);
        var checkOut = endpoint(itinerary, stay.getId(), CHECK_OUT);
        var arrival = checkIn.timing().date();
        var departure = checkOut.timing().date();
        var name = stay.getBooking().name();
        var remaining = itinerary.stream().filter(row -> row != checkIn && row != checkOut).toList();
        var checkInPath = ItineraryPath.of(checkIn);
        var checkOutPath = ItineraryPath.of(checkOut);
        var disconnected = disconnectedTransfers(itinerary, Map.of(checkInPath, entriesOn(remaining, checkInPath),
                checkOutPath, entriesOn(remaining, checkOutPath)));
        var transfers = ItineraryZonePlanner.withoutTransfers(itinerary, disconnected);
        var route = ItineraryZonePlanner.routeOrder(itinerary);
        var proposed = ItineraryZonePlanner.routeOrder(remaining);
        var timings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        ItineraryZonePlanner.mapRoute(proposed, Map.of(), transfers, checkIn.itineraryZone(), review, timings);
        var notes = new ItineraryStayPreview.RemovedNotes(stay.getBooking().note(), checkIn.entry().getTypedItem().note(),
                checkOut.entry().getTypedItem().note());
        ItineraryStayPreview.requireApproval(review, REMOVE, name, arrival, Math.toIntExact(ChronoUnit.DAYS.between(arrival, departure)),
                notes, ItineraryZonePlanner.preview(route, proposed, timings, transfers), disconnected,
                ItineraryBoundaryRemovalPreview.lostBetween(itinerary, proposed),
                List.of(stay.getId(), stay.getBooking()));

        clearTransfers(remaining, disconnected);
        timings.forEach(ItineraryEntry::changeInheritedTiming);
        if (selected.lastCheckedAt() != null) {
            removals.save(new ItineraryEntryRemoval(tripId, arrival, "Stay: " + name, false, ItineraryEntryRemoval.Cause.ITINERARY));
        }
        entries.delete(checkIn.entry());
        entries.delete(checkOut.entry());
        stays.delete(stay);
    }

    private static ItineraryTimingEditSummary endpoint(List<ItineraryTimingEditSummary> itinerary, long stayId,
                                                        ItineraryItemKind kind) {
        return itinerary.stream().filter(row -> Objects.equals(row.entry().getStayId(), stayId)
                        && row.entry().getTypedItem().kind() == kind)
                .findFirst().orElseThrow(() -> new IllegalStateException("Stay " + stayId + " has no " + kind + " endpoint"));
    }

    private static ItineraryTiming moveKeepingClock(ItineraryTimingEditSummary endpoint, LocalDate date,
            ItineraryZoneTimeline timeline, List<ItineraryTimingEditSummary> remaining, ItineraryZoneReview review, String name) {
        var id = endpoint.entry().getId();
        var offset = review.offsetFor(id);
        if (!timeline.transitions().isEmpty()) {
            return timeline.moveToDateKeepingStartTime(date, endpoint.timing(), offset, name,
                    candidate -> remaining.stream().noneMatch(row -> candidate.overlaps(row.timing())), id);
        }
        var choices = endpoint.timing().localStartsOn(date, timeline.initial());
        if (choices.size() == 1) {
            return choices.getFirst();
        }
        if (offset == null) {
            throw ItineraryZoneStartChoices.required(id, name, choices);
        }
        return choices.stream().filter(choice -> choice.hasStartOffset(offset)).findFirst().orElseThrow(() ->
                new BaseApiException("The selected start offset is not available", ITINERARY_START_OFFSET_NOT_AVAILABLE, offset));
    }

    private static int chronologicalPosition(List<ItineraryTimingEditSummary> day, ItineraryTiming timing) {
        var start = timing.start();
        for (int index = 0; index < day.size(); index++) {
            var other = day.get(index).timing();
            if (other.start().isAfter(start) || (other.start().isEqual(start) && other.plannedMinutes() > 0)) {
                return index;
            }
        }
        return day.size();
    }

    private static LocalDate checkOutDate(LocalDate arrival, int nights, LocalDate tripStart, LocalDate tripEnd, String name) {
        if (nights < 1) {
            throw new IllegalArgumentException("A stay requires at least one night: " + nights);
        }
        validateDayInTrip(arrival, tripStart, tripEnd);
        if (nights > ChronoUnit.DAYS.between(arrival, tripEnd)) {
            throw new BaseApiException("The stay would check out after the trip", ITINERARY_END_OUTSIDE_TRIP,
                    ItineraryTimingIssue.STAY, name, tripEnd);
        }
        return arrival.plusDays(nights);
    }

    private static void requireAvailableNights(List<ItineraryTimingEditSummary> itinerary, LocalDate arrival,
                                               LocalDate checkOutDate, Long editedStayId) {
        var checkOutDates = new LinkedHashMap<Long, LocalDate>();
        for (var row : itinerary) {
            if (row.entry().getStayId() != null && row.entry().getTypedItem().kind() == CHECK_OUT) {
                checkOutDates.put(row.entry().getStayId(), row.timing().date());
            }
        }
        for (var row : itinerary) {
            var stayId = row.entry().getStayId();
            if (stayId == null || Objects.equals(stayId, editedStayId) || row.entry().getTypedItem().kind() != CHECK_IN) {
                continue;
            }
            var existingArrival = row.timing().date();
            var existingCheckOut = checkOutDates.get(stayId);
            if (existingCheckOut == null) {
                throw new IllegalStateException("Stay " + stayId + " has no check-out endpoint");
            }
            if (existingArrival.isBefore(checkOutDate) && arrival.isBefore(existingCheckOut)) {
                var night = existingArrival.isAfter(arrival) ? existingArrival : arrival;
                throw new BaseApiException("The stay overlaps a saved stay night", ITINERARY_ENTRY_OVERLAP,
                        ItineraryTimingIssue.STAY_NIGHT, night, row.name());
            }
        }
    }

    private static void requireActualStarts(ItineraryStayToAdd request, boolean emptyCheckIn, boolean emptyCheckOut,
                                             String zone) {
        if ((!emptyCheckIn && request.checkInStart() != null) || (!emptyCheckOut && request.checkOutStart() != null)) {
            throw new BaseApiException("The chosen positions now supply the stay start clocks",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ITEM_POSITION_CHANGED);
        }
        var missing = new ArrayList<RequiredInput>();
        if (emptyCheckIn && request.checkInStart() == null) {
            missing.add(RequiredInput.CHECK_IN_START);
        }
        if (emptyCheckOut && request.checkOutStart() == null) {
            missing.add(RequiredInput.CHECK_OUT_START);
        }
        if (zone == null || zone.isBlank()) {
            missing.add(RequiredInput.TIME_ZONE);
        }
        if (!missing.isEmpty()) {
            throw new BaseApiException(ITINERARY_INPUT_REQUIRED, ItineraryTimingIssue.STAY, new MissingInputs(missing));
        }
    }

    private static int positionBefore(List<ItineraryTimingEditSummary> day, long tripId, Long beforeEntryId) {
        return beforeEntryId == null ? day.size() : day.indexOf(findEntry(day, tripId, beforeEntryId));
    }

    private static ItineraryTiming newTiming(List<ItineraryTimingEditSummary> day, int position, LocalDate date,
            LocalTime start, ItineraryZoneTimeline timeline, List<ItineraryTimingEditSummary> itinerary, String name,
            ItineraryZoneReview review, long choiceKey) {
        if (day.isEmpty()) {
            return timeline.resolve(date, start, INITIAL_ENDPOINT_MINUTES, review.offsetFor(choiceKey), name,
                    candidate -> itinerary.stream().filter(entry -> entry.alternativeId() == null)
                            .noneMatch(entry -> candidate.overlaps(entry.timing())), choiceKey);
        }
        return positionTiming(day, position, date, INITIAL_ENDPOINT_MINUTES, timeline, name);
    }

    private static ItineraryTiming positionTiming(List<ItineraryTimingEditSummary> day, int position, LocalDate date,
            int minutes, ItineraryZoneTimeline timeline, String name) {
        var instant = position == 0 ? day.getFirst().timing().start().minusMinutes(minutes).toInstant()
                : day.get(position - 1).timing().end().toInstant();
        var proposed = ItineraryTiming.atInstant(instant, timeline.at(instant), minutes);
        if (!proposed.date().equals(date)) {
            throw new BaseApiException("The chosen position gives an off-date start", ITINERARY_START_DATE_CHANGE,
                    ItineraryTimingIssue.MOVE_ENTRY, name, date);
        }
        return proposed;
    }

    private static ItineraryTimingEditSummary newEndpoint(long tripId, String name, ItineraryItemKind kind,
            ItineraryTiming timing, LocalDate tripStart, LocalDate tripEnd, String zone) {
        var entry = ItineraryEntry.forTypedItem(tripId, new ItineraryTypedItem(kind, null, null), 1, timing, false);
        return new ItineraryTimingEditSummary(entry, name, null, tripStart, tripEnd, zone, 0, 0);
    }

    private static List<ItineraryTimingEditSummary> insert(List<ItineraryTimingEditSummary> route,
            List<ItineraryTimingEditSummary> day, ItineraryTimingEditSummary endpoint, ItineraryTiming timing) {
        var position = day.indexOf(endpoint);
        var anchor = position > 0 ? day.get(position - 1) : day.size() == 1 ? null : day.get(1);
        return ItineraryZonePlanner.insert(route, endpoint, timing, anchor, position > 0);
    }
}
