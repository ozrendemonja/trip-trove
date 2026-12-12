package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.*;
import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.AttractionToSchedule.RequiredInput;
import com.triptrove.manager.domain.repo.ItineraryAlternativeRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import com.triptrove.manager.domain.repo.TripAttractionRepo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;

@Service
@RequiredArgsConstructor
public class ItinerarySchedulingImpl implements ItineraryScheduling {
    private final ItineraryRepo itineraries;
    private final ItineraryEntryRepo entries;
    private final TripAttractionRepo tripAttractions;
    private final ItineraryAlternativeRepo alternatives;

    @Override
    @Transactional
    public void scheduleAttractionOnDay(Long tripId, LocalDate date, AttractionToSchedule attraction, ItineraryZoneReview review) {
        var attractionId = attraction.attractionId();

        var itinerary = itineraries.findSummaryByTripId(tripId)
                .orElseThrow(() -> new BaseApiException("Itinerary not found for trip", RESOURCE_NOT_FOUND, tripId));
        var tripAttraction = tripAttractions.findSchedulingSummaryByTripIdAndAttractionId(tripId, attractionId)
                .orElseThrow(() -> new BaseApiException("Attraction not found in trip", RESOURCE_NOT_FOUND, attractionId, tripId));
        var alternativeId = attraction.alternativeId();
        var day = itinerary.findDay(date)
                .orElseThrow(() -> new BaseApiException("No itinerary day for the selected date",
                        ITINERARY_DAY_NOT_IN_TRIP, date)).onAlternative(alternativeId);
        var itineraryTimeZone = itinerary.timeZone() == null && attraction.timeZone() != null
                ? attraction.timeZone().strip() : itinerary.timeZone();

        tripAttraction.requireEligible(false);
        if (alternativeId != null) {
            if (!itinerary.hasAlternative(alternativeId)) {
                throw new BaseApiException("The selected alternative is not part of the trip",
                        RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ALTERNATIVE_CHANGED);
            }
            if (!tripAttraction.ifPassingBy()) {
                throw new BaseApiException("This attraction cannot join an alternative", RESOURCE_HAS_DEPENDENCIES,
                        ItineraryDependency.ALTERNATIVE_MEMBER);
            }
        }
        if (tripAttraction.groupedUnderEntryId() != null || itinerary.isAlreadyScheduled(attractionId)) {
            throw new BaseApiException("The attraction already has an itinerary placement", ITINERARY_ATTRACTION_ALREADY_SCHEDULED);
        }
        var visitDurationMinutes = tripAttraction.resolveVisitDurationMinutes(attraction.visitDuration());
        validateStartAndTimeZone(attraction.start(), itineraryTimeZone);

        var offset = attraction.startOffset() == null ? review.offsetFor(null) : attraction.startOffset();
        var canOriginate = alternativeId == null && tripAttraction.ifPassingBy();
        var main = itinerary.zoneTimeline(itineraryTimeZone);
        var proposedInterval = main.resolve(date, attraction.start(), visitDurationMinutes, offset, tripAttraction.name(),
                        timing -> timing.fitsTripDates(itinerary.tripStart(), itinerary.tripEnd())
                                && (canOriginate || itinerary.findOverlap(timing, alternativeId).isEmpty())
                                && (alternativeId != null || !itinerary.overlapsZoneTransferOnAnotherDay(timing)));
        if (canOriginate && itinerary.findOverlap(proposedInterval, alternativeId).isPresent()
                && proposedInterval.fitsTripDates(itinerary.tripStart(), itinerary.tripEnd())) {
            itinerary.requireAlternativeCanInclude(null, proposedInterval, main);
            ItineraryAlternativePreview.requireConfirmation(review, tripAttraction.name(), proposedInterval, List.of());
            if (attraction.visitDuration() != null) {
                tripAttractions.correctSchedulingDuration(tripAttraction.tripAttractionId(), attraction.visitDuration());
            }
            var originator = new ItineraryEntry(tripId, attractionId, 1, proposedInterval);
            originator.startAlternative(alternatives.save(new ItineraryAlternative(tripId)).getId());
            entries.save(originator);
            return;
        }
        ItineraryAlternativePreview.rejectUnavailableAlternative(review);
        validateProposedIntervalFitsItinerary(proposedInterval, itinerary, alternativeId);
        if (alternativeId != null) {
            itinerary.requireAlternativeCanInclude(alternativeId, proposedInterval, main);
        }

        var lastPosition = day.lastPosition();
        var position = day.firstPositionAfter(proposedInterval).orElse(lastPosition + 1);
        // The unchanged visits bound every retained transfer. Only the transfer across the insertion can be lost.
        var disconnectedTransfers = itinerary.transfersToRemoveForInsertionAt(day, alternativeId, position);
        var scheduled = new ItineraryEntry(tripId, attractionId, position, proposedInterval);
        scheduled.changePath(alternativeId);
        if (review.confirmsPreview() || ItineraryZonePlanner.removesZone(disconnectedTransfers)) {
            var route = ItineraryZonePlanner.routeOrder(entries.findTimingEditSummariesByTripId(tripId));
            var nextId = day.entries().stream().filter(entry -> entry.position() == position)
                    .map(ItinerarySchedulingEntrySummary::entryId).findFirst().orElse(null);
            var anchor = route.stream().filter(row -> Objects.equals(row.entry().getId(), nextId))
                    .findFirst().orElse(null);
            var added = new ItineraryTimingEditSummary(scheduled, tripAttraction.name(), null,
                    itinerary.tripStart(), itinerary.tripEnd(), itineraryTimeZone, 0, 0);
            var proposed = ItineraryZonePlanner.insert(route, added, proposedInterval, anchor, false);
            var timings = ItineraryZonePlanner.plan(route, proposed, Map.of(),
                    ItineraryZonePlanner.withoutTransfers(route, disconnectedTransfers), itineraryTimeZone,
                    itineraryTimeZone, review, "schedule:" + tripId + ":" + date + ":" + attraction);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            ItineraryTransferRemovalSummary.requireListed(disconnectedTransfers, attraction.transfersToRemove());
        }

        if (itinerary.timeZone() == null) {
            itineraries.getReferenceById(tripId).initializeTimeZone(itineraryTimeZone);
        }
        if (attraction.visitDuration() != null) {
            tripAttractions.correctSchedulingDuration(tripAttraction.tripAttractionId(), attraction.visitDuration());
        }
        for (var removal : disconnectedTransfers) {
            var transfer = removal.transfer();
            if (entries.disconnectTransfer(tripId, transfer.fromEntryId(), transfer.toEntryId()) != 1) {
                throw new IllegalStateException("Could not disconnect listed transfer " + transfer.fromEntryId());
            }
        }
        makeRoomForInsertion(tripId, day.date(), alternativeId, position, lastPosition);
        entries.save(scheduled);
    }

    private void validateStartAndTimeZone(LocalTime requestedStart, String itineraryTimeZone) {
        var required = new ArrayList<RequiredInput>();
        if (requestedStart == null) {
            required.add(RequiredInput.START);
        }
        if (itineraryTimeZone == null || itineraryTimeZone.isBlank()) {
            required.add(RequiredInput.TIME_ZONE);
        }
        if (!required.isEmpty()) {
            throw new BaseApiException(ITINERARY_INPUT_REQUIRED, new MissingInputs(List.copyOf(required)));
        }
    }

    private void validateProposedIntervalFitsItinerary(ItineraryTiming proposedInterval, ItinerarySummary itinerary,
                                                        Long alternativeId) {
        if (!proposedInterval.fitsTripDates(itinerary.tripStart(), itinerary.tripEnd())) {
            throw new BaseApiException("Proposed interval would extend past the trip", ITINERARY_END_OUTSIDE_TRIP,
                    itinerary.tripEnd());
        }
        itinerary.findOverlap(proposedInterval, alternativeId).ifPresent(entry -> {
            if (entry.fixedStart()) {
                throw new BaseApiException("Proposed interval overlaps a fixed entry", ITINERARY_ENTRY_OVERLAP,
                        ItineraryTimingIssue.SCHEDULING_FIXED_START, entry.name());
            }
            throw new BaseApiException("Proposed interval overlaps a saved entry", ITINERARY_ENTRY_OVERLAP);
        });
        if (alternativeId == null && itinerary.overlapsZoneTransferOnAnotherDay(proposedInterval)) {
            throw new BaseApiException("Proposed interval overlaps a transfer on another day", ITINERARY_ENTRY_OVERLAP);
        }
    }

    private void makeRoomForInsertion(Long tripId, LocalDate date, Long alternativeId, int position, int lastPosition) {
        if (position <= lastPosition) {
            // Move the suffix past the current tail before shifting it back, so unique positions never collide.
            var offset = lastPosition - position + 2;
            entries.shiftPositionsFrom(tripId, date, alternativeId, position, offset);
            entries.shiftPositionsFrom(tripId, date, alternativeId, position + offset, 1 - offset);
        }
    }
}
