package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.AttractionCategory;
import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.AttractionToSchedule.RequiredInput;
import com.triptrove.manager.domain.model.ItineraryAlternative;
import com.triptrove.manager.domain.model.ItineraryAlternativePeriod;
import com.triptrove.manager.domain.model.ItineraryAlternativePreview;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryEntryRemoval;
import com.triptrove.manager.domain.model.ItineraryGroupedAttraction;
import com.triptrove.manager.domain.model.ItineraryGroupedAttractionEditSummary;
import com.triptrove.manager.domain.model.ItineraryItemFit;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryItemLength;
import com.triptrove.manager.domain.model.ItineraryItemToAdd;
import com.triptrove.manager.domain.model.ItineraryMoveStartChoices;
import com.triptrove.manager.domain.model.ItineraryRemoval;
import com.triptrove.manager.domain.model.ItineraryRemovalSummary;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryTimingIssue;
import com.triptrove.manager.domain.model.ItineraryTransfer;
import com.triptrove.manager.domain.model.ItineraryTransferRemovalSummary;
import com.triptrove.manager.domain.model.ItineraryTransferSummary;
import com.triptrove.manager.domain.model.ItineraryTypedItem;
import com.triptrove.manager.domain.model.ItineraryZoneReview;
import com.triptrove.manager.domain.model.ItineraryZoneStartChoices;
import com.triptrove.manager.domain.model.ItineraryZoneTimeline;
import com.triptrove.manager.domain.model.SchedulingSummary;
import com.triptrove.manager.domain.model.VisitDuration;
import com.triptrove.manager.domain.repo.ItineraryAlternativeRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRemovalRepo;
import com.triptrove.manager.domain.repo.ItineraryGroupedAttractionRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import com.triptrove.manager.domain.repo.TripAttractionRepo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.IntFunction;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.*;
import static com.triptrove.manager.domain.model.ItineraryTransfer.arrivalAfter;

@Service
@RequiredArgsConstructor
@Transactional
public class ItineraryEntryEditor {
    private final ItineraryEntryRepo entries;
    private final ItineraryRepo itineraries;
    private final ItineraryEntryRemovalRepo removals;
    private final ItineraryGroupedAttractionRepo groupedAttractions;
    private final TripAttractionRepo tripAttractions;
    private final ItineraryStayEditor stayEditor;
    private final ItineraryAlternativeRepo alternatives;

    public void correctInitialZone(long tripId, String requestedZone, ItineraryZoneReview review) {
        var zone = ItineraryTiming.requireNamedZone(requestedZone.strip()).getId();
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        if (itinerary.isEmpty()) {
            if (itineraries.changeInitialZone(tripId, zone) == 0) {
                throw new BaseApiException("Itinerary not found for trip", RESOURCE_NOT_FOUND, tripId);
            }
            return;
        }
        var previous = itinerary.getFirst().itineraryZone();
        if (Objects.equals(previous, zone)) {
            return;
        }
        var route = ItineraryZonePlanner.routeOrder(itinerary);
        var timings = ItineraryZonePlanner.plan(route, route, Map.of(), Map.of(), previous, zone, review,
                "initial:" + tripId);
        itineraries.changeInitialZone(tripId, zone);
        timings.forEach(ItineraryEntry::changeInheritedTiming);
    }

    public void addItem(long tripId, ItineraryItemToAdd request, ItineraryZoneReview review) {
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

        var date = request.date();
        validateDayInTrip(date, tripStart, tripEnd);
        var after = request.afterEntryId() == null ? null : findEntry(itinerary, tripId, request.afterEntryId());
        var before = request.beforeEntryId() == null ? null : findEntry(itinerary, tripId, request.beforeEntryId());
        var path = new ItineraryPath(date, before != null ? before.alternativeId() : after == null ? null : after.alternativeId());
        var day = entriesOn(itinerary, path);
        boolean followsEarlierDate = after != null && path.alternativeId() != null && after.timing().date().isBefore(date);
        boolean needsStart = before == null && (after == null
                || (followsEarlierDate && !after.timing().end().toLocalDate().equals(date)));
        var position = itemInsertionPosition(itinerary, path, day, tripId, request, before, after, followsEarlierDate, needsStart);
        var zoneName = savedZone == null && request.timeZone() != null ? request.timeZone().strip() : savedZone;
        requireItemTimingInputs(request.start(), needsStart, zoneName);
        var name = request.item().displayName();
        ItineraryZonePlanner.requireNoAlternativeZoneChoice(path.alternativeId(), request.length().destinationZone());
        var anchor = before != null ? before : after;
        ItineraryTiming timing;
        if (before != null) {
            if (request.length().plannedMinutes() == null) {
                throw new IllegalArgumentException("A prepended item needs planned minutes");
            }
            timing = timingBefore(before, request.length().plannedMinutes());
        } else {
            var startTiming = needsStart
                    ? ItineraryZonePlanner.timeline(zoneName, itinerary).resolve(date, request.start(), 0, review.offsetFor(null),
                            name, candidate -> itinerary.stream().filter(path::sameRoute)
                                    .noneMatch(entry -> candidate.overlaps(entry.timing())))
                    : ItineraryTiming.atInstant(after.timing().end().toInstant(), after.timing().endZone(), 0);
            timing = request.length().fromStart(startTiming);
        }
        requirePositivePlannedMinutes(name, timing.plannedMinutes());
        var item = ItineraryEntry.forTypedItem(tripId, request.item(), position + 1, timing, request.fixedStart());
        item.changePath(path.alternativeId());
        var summary = new ItineraryTimingEditSummary(item, name, null, tripStart, tripEnd, zoneName, 0, 0);
        var proposedDay = new ArrayList<>(day);
        proposedDay.add(position, summary);

        var disconnected = disconnectedTransfers(itinerary, Map.of(path, proposedDay));
        if (ItineraryZonePlanner.needsReview(timing, disconnected, review)) {
            validateKeepsStartDate(summary, timing, date, ItineraryTimingIssue.ENTRY);
            var route = ItineraryZonePlanner.routeOrder(itinerary);
            var proposed = ItineraryZonePlanner.insert(route, summary, timing, anchor, before == null);
            var timings = ItineraryZonePlanner.plan(route, proposed, Map.of(),
                    ItineraryZonePlanner.withoutTransfers(itinerary, disconnected), savedZone, zoneName, review,
                    "add:" + tripId + ":" + request);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            var route = timingPath(itinerary, path, proposedDay);
            var otherDays = otherMainPathDays(itinerary, path);
            var pushedTimings = planItemTiming(request.item().kind(), timing.plannedMinutes(), minutes -> {
                var candidate = before == null ? timing.withPlannedMinutes(minutes) : timingBefore(before, minutes);
                var pushed = validateAndPushFollowingEntries(route, summary, candidate, date, otherDays,
                        ItineraryTimingIssue.ENTRY);
                checkAlternativeInsertion(itinerary, summary.withTiming(candidate), pushed);
                return pushed;
            });
            ItineraryTransferRemovalSummary.requireListed(disconnected, request.transfersToRemoveAtInsertionPoint());
            pushedTimings.forEach(ItineraryEntry::changeTiming);
        }

        if (savedZone == null) {
            itineraries.getReferenceById(tripId).initializeTimeZone(zoneName);
        }
        clearTransfers(itinerary, disconnected);
        renumberPathPositions(proposedDay);
        entries.save(item);
    }

    private static ItineraryTiming timingBefore(ItineraryTimingEditSummary before, int minutes) {
        var start = before.timing().start().toInstant().minusSeconds(60L * minutes);
        return ItineraryTiming.atInstant(start, ZoneId.of(before.timing().zone()), minutes);
    }

    private static int itemInsertionPosition(List<ItineraryTimingEditSummary> itinerary, ItineraryPath path,
            List<ItineraryTimingEditSummary> day, long tripId, ItineraryItemToAdd request,
            ItineraryTimingEditSummary before, ItineraryTimingEditSummary after, boolean followsEarlierDate, boolean needsStart) {
        if (before != null) {
            if (before.alternativeId() == null || day.isEmpty() || day.getFirst() != before) {
                throw new BaseApiException("The insertion anchor is not the first entry of an alternative on the selected date",
                        RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ITEM_POSITION_CHANGED);
            }
            return 0;
        }
        if (day.isEmpty() && request.afterEntryId() == null) {
            return 0;
        }
        if (after == null || (request.start() != null && !needsStart)) {
            throw new BaseApiException("The selected day now determines the new item's start",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ITEM_POSITION_CHANGED);
        }
        if (!followsEarlierDate) {
            return day.indexOf(findEntry(day, tripId, request.afterEntryId())) + 1;
        }
        var previous = itinerary.reversed().stream().filter(path::sameRoute)
                .filter(entry -> entry.timing().date().isBefore(path.date())).findFirst().orElseThrow();
        if (previous != after) {
            throw new BaseApiException("The selected anchor no longer precedes the new item on its alternative",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ITEM_POSITION_CHANGED);
        }
        return 0;
    }

    private static void requireItemTimingInputs(LocalTime start, boolean needsStart, String zoneName) {
        var missing = new ArrayList<RequiredInput>();
        if (needsStart && start == null) {
            missing.add(RequiredInput.START);
        }
        if (zoneName == null || zoneName.isBlank()) {
            missing.add(RequiredInput.TIME_ZONE);
        }
        if (!missing.isEmpty()) {
            throw new BaseApiException(ITINERARY_INPUT_REQUIRED, ItineraryTimingIssue.TYPED_ITEM, new MissingInputs(missing));
        }
    }

    private static Map<ItineraryEntry, ItineraryTiming> planItemTiming(ItineraryItemKind kind, int requestedMinutes,
            IntFunction<Map<ItineraryEntry, ItineraryTiming>> plan) {
        try {
            return plan.apply(requestedMinutes);
        } catch (BaseApiException conflict) {
            if (kind != ItineraryItemKind.MEAL || !isTimingFitConflict(conflict)) {
                throw conflict;
            }
            // The start is unchanged and longer lengths can only push following entries later.
            int fits = 0;
            int tooLong = requestedMinutes;
            while (tooLong - fits > 1) {
                int candidate = fits + (tooLong - fits) / 2;
                try {
                    plan.apply(candidate);
                    fits = candidate;
                } catch (BaseApiException shorterConflict) {
                    if (!isTimingFitConflict(shorterConflict)) {
                        throw shorterConflict;
                    }
                    tooLong = candidate;
                }
            }
            var context = Stream.concat(conflict.getContext().stream(), Stream.of(new ItineraryItemFit(fits))).toArray();
            throw new BaseApiException("The requested meal does not fit", conflict.getErrorCode(), context);
        }
    }

    private static boolean isTimingFitConflict(BaseApiException conflict) {
        return switch (conflict.getErrorCode()) {
            case ITINERARY_ENTRY_OVERLAP, ITINERARY_START_DATE_CHANGE, ITINERARY_END_OUTSIDE_TRIP -> true;
            default -> false;
        };
    }

    public void updateItem(long tripId, long entryId, String name, int minutes, boolean fixedStart, String note) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var updated = findEntry(itinerary, tripId, entryId);
        var item = updated.entry().getTypedItem();
        if (item == null || item.kind() == ItineraryItemKind.TRANSPORT || item.kind().isStayEndpoint()) {
            throw new BaseApiException("Named item not found in trip", RESOURCE_NOT_FOUND, entryId, tripId);
        }
        applyItemEdit(itinerary, updated, new ItineraryTypedItem(item.kind(), name, note),
                updated.timing().withPlannedMinutes(minutes), fixedStart);
    }

    public void updateTransport(long tripId, long entryId, ItineraryTypedItem replacement, ItineraryItemLength length,
                                boolean fixedStart, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var updated = findEntry(itinerary, tripId, entryId);
        var item = updated.entry().getTypedItem();
        if (item == null || item.kind() != ItineraryItemKind.TRANSPORT) {
            throw new BaseApiException("Transport item not found in trip", RESOURCE_NOT_FOUND, entryId, tripId);
        }
        var saved = updated.timing();
        var timing = length.fromStart(saved);
        ItineraryZonePlanner.requireNoAlternativeZoneChoice(updated.alternativeId(), timing.destinationZone());
        if (!timing.equals(saved) && (review.confirmsPreview()
                || saved.destinationZone() != null || timing.destinationZone() != null)) {
            requirePositivePlannedMinutes(updated.name(), timing.plannedMinutes());
            var route = ItineraryZonePlanner.routeOrder(itinerary);
            var zone = updated.itineraryZone();
            var timings = ItineraryZonePlanner.plan(route, route, Map.of(updated.entry(), timing), Map.of(), zone, zone,
                    review, "transport:" + tripId + ":" + entryId + ":" + replacement + ":" + fixedStart);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
            updated.entry().changeItemDetails(replacement);
            updated.entry().changeFixedStart(fixedStart);
        } else {
            applyItemEdit(itinerary, updated, replacement, timing, fixedStart);
        }
    }

    private static void applyItemEdit(List<ItineraryTimingEditSummary> itinerary, ItineraryTimingEditSummary updated,
                                      ItineraryTypedItem replacement, ItineraryTiming timing, boolean fixedStart) {
        var entry = updated.entry();
        var minutes = timing.plannedMinutes();
        if (entry.getTiming().plannedMinutes() != minutes) {
            requirePositivePlannedMinutes(updated.name(), minutes);
            var pushedTimings = planItemTiming(replacement.kind(), minutes,
                    candidate -> planTimingChange(itinerary, updated, timing.withPlannedMinutes(candidate)));
            entry.changeTiming(timing);
            pushedTimings.forEach(ItineraryEntry::changeTiming);
        }
        entry.changeItemDetails(replacement);
        entry.changeFixedStart(fixedStart);
    }

    public void updateGroupedAttractionContribution(long tripId, long hostEntryId, long attractionId, int minutes) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var host = findEntry(itinerary, tripId, hostEntryId);
        requireGroupHost(host.entry());
        var grouped = findGroupedAttraction(tripId, hostEntryId, attractionId);
        var member = grouped.member();
        if (member.contributionMinutes() == minutes) {
            return;
        }
        if (host.sharesTimeWith(grouped)) {
            throw separateMemberDuration(host.entry());
        }
        var visitDuration = grouped.visitDuration();
        if (visitDuration == null) {
            throw new BaseApiException("No valid source duration for grouped attraction", ITINERARY_PLANNED_LENGTH_NOT_ALLOWED,
                    ItineraryTimingIssue.MISSING_GROUPED_VISIT_DURATION, grouped.name());
        }
        if (!visitDuration.contains(minutes)) {
            throw new BaseApiException("Replacement contribution outside member source range",
                    ITINERARY_PLANNED_LENGTH_NOT_ALLOWED, ItineraryTimingIssue.GROUP_CONTRIBUTION,
                    grouped.name(), visitDuration);
        }
        applyNewTiming(itinerary, host, hostTimingWithContribution(host, minutes - member.contributionMinutes()));
        member.changeContributionMinutes(minutes);
        host.entry().markGroupChanged();
    }

    public void reorderGroupedAttractions(long tripId, long hostEntryId, List<Long> attractionIds) {
        var host = entries.findByIdAndTripId(hostEntryId, tripId)
                .orElseThrow(() -> entryNotFound(tripId, hostEntryId));
        requireGroupHost(host);
        var members = groupedAttractions.findAllByTripIdAndHostEntryIdOrderByPosition(tripId, hostEntryId);
        var savedOrder = members.stream().map(ItineraryGroupedAttraction::getAttractionId).toList();
        if (attractionIds.equals(savedOrder)) {
            return;
        }
        requireSameMembers(savedOrder, attractionIds);
        var byAttractionId = members.stream()
                .collect(Collectors.toMap(ItineraryGroupedAttraction::getAttractionId, Function.identity()));
        for (int i = 0; i < attractionIds.size(); i++) {
            byAttractionId.get(attractionIds.get(i)).setPosition(i + 1);
        }
        host.markGroupChanged();
    }

    private static void requireSameMembers(List<Long> saved, List<Long> requested) {
        if (saved.size() != requested.size() || !Set.copyOf(saved).equals(Set.copyOf(requested))) {
            throw groupEditChanged("The requested members do not match the saved group");
        }
    }

    private static BaseApiException groupEditChanged(String diagnostic) {
        return new BaseApiException(diagnostic, RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.GROUP_EDIT_CHANGED);
    }

    public void moveGroupedAttraction(long tripId, long hostEntryId, long attractionId, long destinationEntryId) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var sourceHost = findEntry(itinerary, tripId, hostEntryId);
        var destination = findEntry(itinerary, tripId, destinationEntryId);
        requireGroupHost(sourceHost.entry());
        requireGroupHost(destination.entry());
        if (sourceHost == destination) {
            return;
        }
        var grouped = findGroupedAttraction(tripId, hostEntryId, attractionId);
        requireMemberCategory(destination.entry(), grouped.category());
        var sharesTime = destination.willShareTimeWith(grouped.category());
        if (sourceHost.sharesTimeWith(grouped) != sharesTime) {
            throw memberTimingChange(sharesTime ? destination.entry() : sourceHost.entry());
        }
        if (destination.alternativeId() != null) {
            requireAlternativeAttraction(findAttractionToJoin(tripId, attractionId).ifPassingBy());
        }

        var member = grouped.member();
        if (!sharesTime) {
            var contribution = member.contributionMinutes();
            var shortenedHost = sourceHost.withTiming(timingWithoutContribution(sourceHost.entry(), contribution));
            var destinationTiming = hostTimingWithContribution(destination, contribution);
            var proposedTimings = planTimingChange(withTimingProposal(itinerary, shortenedHost), destination, destinationTiming);
            proposedTimings.putIfAbsent(sourceHost.entry(), shortenedHost.timing());
            proposedTimings.put(destination.entry(), destinationTiming);
            proposedTimings.forEach(ItineraryEntry::changeTiming);
        }
        sourceHost.entry().markGroupChanged();
        destination.entry().markGroupChanged();
        member.moveToHost(destinationEntryId, destination.lastMemberPosition() + 1);
    }

    public void extractGroupedAttraction(long tripId, long hostEntryId, long attractionId, LocalDate date,
                                         Long alternativeId, Long beforeEntryId, LocalTime start,
                                         List<ItineraryTransferSummary> transfersToRemoveAtInsertionPoint,
                                         ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var host = findEntry(itinerary, tripId, hostEntryId);
        requireGroupHost(host.entry());
        validateDayInTrip(date, host.tripStart(), host.tripEnd());
        var grouped = findGroupedAttraction(tripId, hostEntryId, attractionId);
        if (host.sharesTimeWith(grouped)) {
            throw memberTimingChange(host.entry());
        }
        var member = grouped.member();
        var shortenedHost = host.withTiming(timingWithoutContribution(host.entry(), member.contributionMinutes()));
        var proposedItinerary = withTimingProposal(itinerary, shortenedHost);
        var path = new ItineraryPath(date, alternativeId);
        var day = entriesOn(proposedItinerary, path);
        if (alternativeId != null) {
            requireExistingAlternative(itinerary, alternativeId);
            requireAlternativeAttraction(findAttractionToJoin(tripId, attractionId).ifPassingBy());
        }
        var position = beforeEntryId == null ? day.size() : day.indexOf(findEntry(day, tripId, beforeEntryId));
        var timing = extractionTiming(proposedItinerary, shortenedHost.itineraryZone(), grouped.name(), day,
                path, position, start, member.contributionMinutes(), review);
        var extracted = ItineraryEntry.fromGroup(tripId, member, position + 1, timing);
        extracted.changePath(path.alternativeId());
        var extractedSummary = new ItineraryTimingEditSummary(extracted, grouped.name(), null, host.tripStart(),
                host.tripEnd(), host.itineraryZone(), 0, 0);
        var proposedDay = new ArrayList<>(day);
        proposedDay.add(position, extractedSummary);

        var disconnected = disconnectedTransfers(itinerary, Map.of(path, proposedDay));
        if (review.confirmsPreview() || ItineraryZonePlanner.removesZone(disconnected)) {
            validateKeepsStartDate(extractedSummary, timing, date, ItineraryTimingIssue.MOVE_ENTRY);
            var zone = host.itineraryZone();
            var route = ItineraryZonePlanner.routeOrder(proposedItinerary);
            var anchor = day.isEmpty() ? null : position == 0 ? day.getFirst() : day.get(position - 1);
            var proposed = ItineraryZonePlanner.insert(route, extractedSummary, timing, anchor, position != 0);
            var timings = ItineraryZonePlanner.plan(itinerary, proposed, Map.of(),
                    ItineraryZonePlanner.withoutTransfers(route, disconnected), zone, zone, review,
                    "extract:" + tripId + ":" + hostEntryId + ":" + attractionId + ":" + beforeEntryId);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
            host.entry().markGroupChanged();
        } else {
            var route = timingPath(proposedItinerary, path, proposedDay);
            var pushedTimings = validateMoveAndPushFollowingEntries(route, extractedSummary, timing, date,
                    otherMainPathDays(proposedItinerary, path));
            checkAlternativeInsertion(proposedItinerary, extractedSummary, pushedTimings);
            ItineraryTransferRemovalSummary.requireListed(disconnected, transfersToRemoveAtInsertionPoint);
            var pushesFollowingStarts = !pushedTimings.isEmpty();
            var newHostTiming = pushedTimings.remove(host.entry());
            changeGroupTiming(host.entry(), newHostTiming == null ? shortenedHost.timing() : newHostTiming);
            extracted.moveTo(timing, pushesFollowingStarts);
            pushedTimings.forEach(ItineraryEntry::retimeForMove);
        }

        clearTransfers(itinerary, disconnected);
        renumberPathPositions(proposedDay);
        groupedAttractions.delete(member);
        entries.save(extracted);
    }

    private static ItineraryTiming extractionTiming(List<ItineraryTimingEditSummary> itinerary, String initialZone,
            String name, List<ItineraryTimingEditSummary> day, ItineraryPath path, int position, LocalTime start, int minutes,
            ItineraryZoneReview review) {
        var date = path.date();
        var timeline = ItineraryZonePlanner.timeline(initialZone, itinerary);
        if (day.isEmpty()) {
            if (start == null) {
                throw new BaseApiException(ITINERARY_INPUT_REQUIRED, new MissingInputs(List.of(RequiredInput.START)));
            }
            return timeline.resolve(date, start, minutes, review.offsetFor(null), name,
                    candidate -> itinerary.stream().filter(entry -> entry.alternativeId() == null)
                            .noneMatch(entry -> candidate.overlaps(entry.timing())));
        }
        if (start != null) {
            throw groupEditChanged("The requested extraction position already determines the start");
        }
        if (position > 0) {
            var previous = day.get(position - 1).timing();
            return ItineraryTiming.atInstant(previous.end().toInstant(), previous.endZone(), minutes);
        }
        var first = day.getFirst();
        var route = timingPath(itinerary, path, day);
        var routePosition = route.indexOf(first);
        if (routePosition > 0) {
            var arrival = arrivalOnDate(route.get(routePosition - 1).timing(), null, date);
            if (arrival != null) {
                return ItineraryTiming.atInstant(arrival.toInstant(), arrival.getZone(), minutes);
            }
        }
        var anchor = first.timing().start().minusMinutes(minutes).toInstant();
        return ItineraryTiming.atInstant(anchor, timeline.at(anchor), minutes);
    }

    private ItineraryGroupedAttractionEditSummary findGroupedAttraction(long tripId, long hostEntryId, long attractionId) {
        return groupedAttractions.findEditSummaryByTripIdAndHostEntryIdAndAttractionId(tripId, hostEntryId, attractionId)
                .orElseThrow(() -> groupEditChanged("The attraction is no longer grouped on the requested entry"));
    }

    private static List<ItineraryTimingEditSummary> withTimingProposal(
            List<ItineraryTimingEditSummary> itinerary, ItineraryTimingEditSummary proposed) {
        return itinerary.stream().map(summary -> summary.entry() == proposed.entry() ? proposed : summary)
                .toList();
    }

    private static ItineraryTiming timingWithoutContribution(ItineraryEntry host, int contribution) {
        var saved = host.getTiming();
        return saved.withPlannedMinutes(saved.plannedMinutes() - contribution);
    }

    private static void changeGroupTiming(ItineraryEntry host, ItineraryTiming timing) {
        host.changeTiming(timing);
        host.markGroupChanged();
    }

    public void joinAttraction(long tripId, long hostEntryId, long attractionId, Long sourceEntryId,
                               VisitDuration visitDuration, List<ItineraryTransferSummary> transfersToRemoveWithSourceEntry,
                               String boundaryApproval, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var host = findEntry(itinerary, tripId, hostEntryId);
        requireGroupHost(host.entry());
        var attraction = findAttractionToJoin(tripId, attractionId);
        requireMemberCategory(host.entry(), attraction.category());
        var sourceEntry = findSourceEntry(itinerary, attractionId);

        validateNotAlreadyGrouped(attraction);
        validateSourceEntryCanJoin(sourceEntry, host);
        validateSourceEntryMatchesRequest(sourceEntry, sourceEntryId);
        attraction.requireEligible(sourceEntry != null);
        if (host.alternativeId() != null) {
            requireAlternativeAttraction(attraction.ifPassingBy());
        }

        if (sourceEntry == null) {
            ItineraryBoundaryRemovalPreview.requireApproval(List.of(), boundaryApproval, List.of());
            joinUnscheduledAttraction(tripId, itinerary, host, attractionId, attraction, visitDuration,
                    transfersToRemoveWithSourceEntry);
        } else {
            joinScheduledAttraction(tripId, itinerary, host, sourceEntry, visitDuration,
                    transfersToRemoveWithSourceEntry, boundaryApproval, review);
        }
    }

    private SchedulingSummary findAttractionToJoin(long tripId, long attractionId) {
        return tripAttractions.findSchedulingSummaryByTripIdAndAttractionId(tripId, attractionId)
                .orElseThrow(() -> new BaseApiException("Attraction not found in trip", RESOURCE_NOT_FOUND,
                        attractionId, tripId));
    }

    private static ItineraryTimingEditSummary findSourceEntry(List<ItineraryTimingEditSummary> itinerary,
                                                              long attractionId) {
        // An unscheduled attraction has no source entry.
        return itinerary.stream().filter(entry -> Objects.equals(entry.entry().getAttractionId(), attractionId)).findFirst()
                .orElse(null);
    }

    private static void requireGroupHost(ItineraryEntry entry) {
        if (entry.getTypedItem() != null && !entry.isMeal()) {
            throw new BaseApiException("Only a meal or attraction can host members", ITINERARY_GROUP_JOIN_NOT_ALLOWED,
                    ItineraryTimingIssue.TYPED_ITEM);
        }
    }

    private static void requireMemberCategory(ItineraryEntry host, AttractionCategory category) {
        if (host.isMeal() && !category.isFoodOrDrink()) {
            throw new BaseApiException("The board attraction is not food or drink", ITINERARY_GROUP_JOIN_NOT_ALLOWED,
                    ItineraryTimingIssue.MEAL_MEMBER);
        }
    }

    private static BaseApiException separateMemberDuration(ItineraryEntry host) {
        return new BaseApiException("A shared-time member cannot have a duration of its own",
                ITINERARY_PLANNED_LENGTH_NOT_ALLOWED,
                host.isMeal() ? ItineraryTimingIssue.MEAL_MEMBER : ItineraryTimingIssue.VENUE_MEMBER);
    }

    private static BaseApiException memberTimingChange(ItineraryEntry sharedHost) {
        return new BaseApiException("The requested operation crosses timed and timeless membership",
                ITINERARY_GROUP_JOIN_NOT_ALLOWED,
                sharedHost.isMeal() ? ItineraryTimingIssue.MEAL_MEMBER_TIMING : ItineraryTimingIssue.VENUE_MEMBER);
    }

    private static void validateNotAlreadyGrouped(SchedulingSummary attraction) {
        if (attraction.groupedUnderEntryId() != null) {
            throw new BaseApiException("Attraction is already grouped", ITINERARY_ATTRACTION_ALREADY_SCHEDULED);
        }
    }

    private static void validateSourceEntryCanJoin(ItineraryTimingEditSummary sourceEntry,
                                                   ItineraryTimingEditSummary host) {
        if (sourceEntry == host || (sourceEntry != null && sourceEntry.lastMemberPosition() > 0)) {
            throw new BaseApiException("A host cannot join itself or take its members into another group",
                    ITINERARY_GROUP_JOIN_NOT_ALLOWED);
        }
    }

    private static void validateSourceEntryMatchesRequest(ItineraryTimingEditSummary savedSourceEntry,
                                                          Long requestedSourceEntryId) {
        var savedSourceEntryId = savedSourceEntry == null ? null : savedSourceEntry.entry().getId();
        if (!Objects.equals(requestedSourceEntryId, savedSourceEntryId)) {
            throw new BaseApiException("The requested source entry does not match the saved one",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.GROUP_JOIN_CHANGED);
        }
    }

    private void joinUnscheduledAttraction(long tripId, List<ItineraryTimingEditSummary> itinerary,
                                           ItineraryTimingEditSummary host, long attractionId,
                                           SchedulingSummary attraction, VisitDuration visitDuration,
                                           List<ItineraryTransferSummary> transfersToRemoveWithSourceEntry) {
        ItineraryTransferRemovalSummary.requireListed(List.of(), transfersToRemoveWithSourceEntry);
        if (host.willShareTimeWith(attraction.category())) {
            if (visitDuration != null) {
                throw separateMemberDuration(host.entry());
            }
            addGroupedAttraction(tripId, attractionId, host, 0, null);
            return;
        }
        var resolved = attraction.resolveVisitDuration(visitDuration);
        var contribution = resolved.maximumMinutes();
        applyNewTiming(itinerary, host, hostTimingWithContribution(host, contribution));
        if (visitDuration != null) {
            tripAttractions.correctSchedulingDuration(attraction.tripAttractionId(), resolved);
        }
        addGroupedAttraction(tripId, attractionId, host, contribution, null);
    }

    private void joinScheduledAttraction(long tripId, List<ItineraryTimingEditSummary> itinerary,
                                         ItineraryTimingEditSummary host, ItineraryTimingEditSummary sourceEntry,
                                         VisitDuration visitDuration,
                                         List<ItineraryTransferSummary> transfersToRemoveWithSourceEntry,
                                         String boundaryApproval, ItineraryZoneReview review) {
        if (visitDuration != null) {
            throw new IllegalArgumentException("A scheduled source cannot supply a visit duration correction");
        }
        var transfersOfSourceEntry = transfersOfSourceEntry(itinerary, sourceEntry);
        var contribution = host.willShareTimeWith(sourceEntry.category()) ? 0 : sourceEntry.timing().plannedMinutes();
        var itineraryWithoutSourceEntry = itinerary.stream().filter(entry -> entry != sourceEntry).toList();
        ItineraryBoundaryRemovalPreview.requireApproval(
                ItineraryBoundaryRemovalPreview.lostBetween(itinerary, itineraryWithoutSourceEntry),
                boundaryApproval, transfersOfSourceEntry);
        var hostTiming = hostTimingWithContribution(host, contribution);
        if (review.confirmsPreview() || ItineraryZonePlanner.removesZone(transfersOfSourceEntry)) {
            var route = ItineraryZonePlanner.routeOrder(itinerary);
            var retained = route.stream().filter(row -> row != sourceEntry).toList();
            var zone = host.itineraryZone();
            var timings = ItineraryZonePlanner.plan(route, retained, Map.of(host.entry(), hostTiming),
                    ItineraryZonePlanner.withoutTransfers(route, transfersOfSourceEntry), zone, zone, review,
                    "join:" + tripId + ":" + host.entry().getId() + ":" + sourceEntry.entry().getId());
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            ItineraryTransferRemovalSummary.requireListed(transfersOfSourceEntry, transfersToRemoveWithSourceEntry);
            applyNewTiming(itineraryWithoutSourceEntry, host, hostTiming);
        }
        clearTransfers(itineraryWithoutSourceEntry, transfersOfSourceEntry);
        // Delete the source entry only after the grouped attraction copies its check state and watched-source baseline.
        addGroupedAttraction(tripId, sourceEntry.entry().getAttractionId(), host, contribution,
                sourceEntry.entry().getId());
        entries.delete(sourceEntry.entry());
    }

    private static List<ItineraryTransferRemovalSummary> transfersOfSourceEntry(
            List<ItineraryTimingEditSummary> itinerary, ItineraryTimingEditSummary sourceEntry) {
        var path = ItineraryPath.of(sourceEntry);
        var dayWithoutSourceEntry = entriesOn(itinerary, path).stream().filter(entry -> entry != sourceEntry).toList();
        return disconnectedTransfers(itinerary, Map.of(path, dayWithoutSourceEntry));
    }

    private static ItineraryTiming hostTimingWithContribution(ItineraryTimingEditSummary host, int contribution) {
        var timing = host.entry().getTiming();
        var plannedMinutes = (long) timing.plannedMinutes() + contribution;
        if (plannedMinutes > Integer.MAX_VALUE) {
            throw new BaseApiException("Grouped length exceeds the supported elapsed minutes",
                    ITINERARY_END_OUTSIDE_TRIP, ItineraryTimingIssue.ENTRY, host.name(), host.tripEnd());
        }
        return timing.withPlannedMinutes((int) plannedMinutes);
    }

    private void addGroupedAttraction(long tripId, long attractionId, ItineraryTimingEditSummary host,
                                      int contribution, Long sourceEntryId) {
        var hostEntryId = host.entry().getId();
        var position = host.lastMemberPosition() + 1;
        var added = entries.addGroupedAttraction(tripId, attractionId, hostEntryId, position, contribution,
                sourceEntryId);
        if (added != 1) {
            throw new IllegalStateException("Could not join attraction " + attractionId + " to entry " + hostEntryId);
        }
    }

    public void updateItineraryEntryFixedStart(long tripId, long entryId, boolean fixed) {
        entries.findByIdAndTripId(entryId, tripId)
                .orElseThrow(() -> entryNotFound(tripId, entryId))
                .changeFixedStart(fixed);
    }

    public void updateItineraryEntryStart(long tripId, long entryId, LocalTime clock,
                                          List<ItineraryTransferSummary> transfersToRemove, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var editedEntry = findEntry(itinerary, tripId, entryId);
        var savedTiming = editedEntry.entry().getTiming();
        var path = ItineraryPath.of(editedEntry);
        var day = entriesOn(itinerary, path);
        var preceding = day.subList(0, day.indexOf(editedEntry));
        var transferGap = earlierZoneTransferGap(preceding, savedTiming, clock);
        var newTiming = transferGap < 0
                ? resolveEditedStart(itinerary, preceding, editedEntry, clock, review)
                : ItineraryTiming.atLocalStart(path.date(), clock, preceding.get(transferGap - 1).timing().endZone(),
                        savedTiming.plannedMinutes(), review.offsetFor(entryId)).withDestinationZone(savedTiming.destinationZone());
        if (newTiming.start().equals(savedTiming.start())) {
            if (!editedEntry.entry().isAlternativeOriginator()) {
                ItineraryAlternativePreview.rejectUnavailableAlternative(review);
            }
            return;
        }
        if (transferGap < 0 && editedEntry.alternativeId() == null && editedEntry.entry().getAttractionId() != null
                && editedEntry.alternativeEligible()) {
            var overlapsMainPath = itinerary.stream().filter(row -> row != editedEntry && row.alternativeId() == null)
                    .anyMatch(row -> newTiming.overlaps(row.timing()));
            if (overlapsMainPath) {
                validateFitsTripDates(editedEntry, newTiming);
                ItineraryAlternativePlanner.requireValid(itinerary, newTiming);
                var transfers = transfersOfSourceEntry(itinerary, editedEntry);
                if (ItineraryZonePlanner.removesZone(transfers)) {
                    throw ItineraryAlternativePeriod.zoneConflict();
                }
                ItineraryAlternativePreview.requireConfirmation(review, editedEntry.name(), newTiming, transfers);
                var alternativeId = alternatives.save(new ItineraryAlternative(tripId)).getId();
                clearTransfers(itinerary, transfers);
                editedEntry.entry().changeInheritedTiming(newTiming);
                editedEntry.entry().startAlternative(alternativeId);
                return;
            }
        }
        ItineraryAlternativePreview.rejectUnavailableAlternative(review);
        var before = transferGap >= 0 ? preceding.get(transferGap) : preceding.stream()
                .filter(row -> newTiming.start().isBefore(row.timing().end())).findFirst().orElse(null);
        if (before != null) {
            var reordered = proposeDayOrderForMove(day, editedEntry, before.entry().getId(), tripId);
            applyEarlierStart(itinerary, reordered, editedEntry, before, newTiming, transfersToRemove, review);
            return;
        }
        ItineraryTransferRemovalSummary.requireListed(List.of(), transfersToRemove);
        applyEditedTiming(tripId, itinerary, editedEntry, newTiming, review);
    }

    private static int earlierZoneTransferGap(List<ItineraryTimingEditSummary> preceding, ItineraryTiming saved,
                                              LocalTime clock) {
        if (!clock.isBefore(saved.startTime())) {
            return -1;
        }
        // Inserting between these neighbours removes the journey. Its destination keeps its local
        // clock, not its old instant, so both ends of the gap are now in the departure zone.
        var start = saved.date().atTime(clock);
        for (int i = 1; i < preceding.size(); i++) {
            var from = preceding.get(i - 1);
            var to = preceding.get(i);
            if (ItineraryZonePlanner.choosesZone(transferBetween(from, to))
                    && !start.isBefore(from.timing().end().toLocalDateTime())
                    && clock.isBefore(to.timing().startTime())) {
                return i;
            }
        }
        return -1;
    }

    private static ItineraryTiming resolveEditedStart(List<ItineraryTimingEditSummary> itinerary,
            List<ItineraryTimingEditSummary> preceding, ItineraryTimingEditSummary edited, LocalTime clock,
            ItineraryZoneReview review) {
        var saved = edited.timing();
        if (preceding.isEmpty() || !clock.isBefore(saved.startTime()) || edited.alternativeId() != null) {
            return saved.withLocalStart(clock);
        }
        var timeline = ItineraryZonePlanner.timeline(edited.itineraryZone(), itinerary);
        if (timeline.transitions().isEmpty()) {
            return saved.withLocalStart(clock);
        }
        var entryId = edited.entry().getId();
        return timeline.resolve(saved.date(), clock, saved.plannedMinutes(), review.offsetFor(entryId), edited.name(),
                        candidate -> itinerary.stream().filter(row -> row != edited && row.alternativeId() == null)
                                .noneMatch(row -> candidate.overlaps(row.timing())), entryId)
                .withDestinationZone(saved.destinationZone());
    }

    private static void applyEarlierStart(List<ItineraryTimingEditSummary> itinerary,
            List<ItineraryTimingEditSummary> reordered, ItineraryTimingEditSummary edited, ItineraryTimingEditSummary before,
            ItineraryTiming timing, List<ItineraryTransferSummary> transfersToRemove, ItineraryZoneReview review) {
        var path = ItineraryPath.of(edited);
        var disconnected = disconnectedTransfers(itinerary, Map.of(path, reordered));
        var zone = edited.itineraryZone();
        if (ItineraryZonePlanner.needsReview(timing, disconnected, review)) {
            var route = ItineraryZonePlanner.routeOrder(itinerary);
            var remaining = route.stream().filter(row -> row != edited).toList();
            var proposed = ItineraryZonePlanner.insert(remaining, edited, timing, before, false);
            var transfers = ItineraryZonePlanner.withoutTransfers(itinerary, disconnected);
            var timings = ItineraryZonePlanner.plan(route, proposed, Map.of(edited.entry(), timing), transfers,
                    zone, zone, review, "earlier-start:" + edited.entry().getId() + ":" + disconnected, remaining);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            if (timing.overlaps(before.timing())) {
                throw conflictWith(before, before.entry().isFixedStart()
                        ? ItineraryTimingIssue.FIXED_START : ItineraryTimingIssue.ENTRY);
            }
            validateStartsAfterPreviousEntry(timingPath(itinerary, path, reordered), edited, timing, ItineraryTimingIssue.ENTRY);
            validateNewTiming(edited, timing, path.date(), otherMainPathDays(itinerary, path), ItineraryTimingIssue.ENTRY);
            var changes = Map.of(edited.entry(), timing);
            ItineraryZonePlanner.validateInheritedZones(itinerary, changes, zone);
            ItineraryZonePlanner.validateStayZones(itinerary, changes);
            ItineraryAlternativePlanner.requireValid(itinerary, changes);
            ItineraryTransferRemovalSummary.requireListed(disconnected, transfersToRemove);
            edited.entry().changeInheritedTiming(timing);
        }
        clearTransfers(itinerary, disconnected);
        edited.entry().markMoved();
        renumberPathPositions(reordered);
    }

    public void updateItineraryEntryEnd(long tripId, long entryId, LocalDate date, LocalTime clock,
                                        ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var editedEntry = findEntry(itinerary, tripId, entryId);
        var savedTiming = editedEntry.entry().getTiming();
        var newTiming = savedTiming.withLocalEnd(date, clock);
        if (newTiming.plannedMinutes() == savedTiming.plannedMinutes()) {
            return;
        }
        validatePlannedLengthChange(editedEntry, newTiming.plannedMinutes());
        applyEditedTiming(tripId, itinerary, editedEntry, newTiming, review);
    }

    public void updateItineraryEntryPlannedLength(long tripId, long entryId, int minutes, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var editedEntry = findEntry(itinerary, tripId, entryId);
        var savedTiming = editedEntry.entry().getTiming();
        var newTiming = savedTiming.withPlannedMinutes(minutes);
        if (newTiming.plannedMinutes() == savedTiming.plannedMinutes()) {
            return;
        }
        validatePlannedLengthChange(editedEntry, newTiming.plannedMinutes());
        applyEditedTiming(tripId, itinerary, editedEntry, newTiming, review);
    }

    private static void applyEditedTiming(long tripId, List<ItineraryTimingEditSummary> itinerary,
                                          ItineraryTimingEditSummary edited, ItineraryTiming timing,
                                          ItineraryZoneReview review) {
        if (review.confirmsPreview() || timing.destinationZone() != null) {
            var zone = edited.itineraryZone();
            var route = ItineraryZonePlanner.routeOrder(itinerary);
            var timings = ItineraryZonePlanner.plan(route, route, Map.of(edited.entry(), timing), Map.of(), zone, zone,
                    review, "timing:" + tripId + ":" + edited.entry().getId());
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            var updates = planTimingChange(itinerary, edited, timing);
            updates.put(edited.entry(), timing);
            ItineraryZonePlanner.validateInheritedZones(itinerary, updates, edited.itineraryZone());
            updates.forEach(ItineraryEntry::changeTiming);
        }
    }

    public void updateTransfer(long tripId, long fromEntryId, ItineraryTransfer transfer, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var from = findEntry(itinerary, tripId, fromEntryId);
        var timing = from.entry().getTiming();
        var path = ItineraryPath.of(from);
        var route = timingPath(itinerary, path, entriesOn(itinerary, path));
        requireNextEntry(route, from, transfer.toEntryId());
        ItineraryZonePlanner.requireNoAlternativeZoneChoice(path.alternativeId(), transfer.destinationZone());
        var saved = from.entry().getOutgoingTransfer();
        if (Objects.equals(saved, transfer)) {
            return;
        }
        if (!review.confirmsPreview() && transfer.sameJourney(saved)) {
            entries.saveOutgoingTransfer(from.entry(), transfer);
            return;
        }
        if (review.confirmsPreview() || ItineraryZonePlanner.choosesZone(saved) || ItineraryZonePlanner.choosesZone(transfer)) {
            applyTransferZonePlan(itinerary, from, transfer, tripId, review);
            return;
        }
        var pushed = pushFollowingEntries(route, from, timing, otherMainPathDays(itinerary, path),
                ItineraryTimingIssue.ENTRY, transfer);
        ItineraryAlternativePlanner.requireValid(itinerary, pushed);
        entries.saveOutgoingTransfer(from.entry(), transfer);
        pushed.forEach(ItineraryEntry::changeTiming);
    }

    public void replaceAlternativeBoundary(long tripId, long alternativeId, Direction direction,
                                           ItineraryBoundaryTransfer replacement) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var path = itinerary.stream()
                .filter(row -> Objects.equals(row.alternativeId(), alternativeId)).toList();
        if (path.isEmpty()) {
            throw new BaseApiException("Alternative not found in trip", RESOURCE_NOT_FOUND, alternativeId, tripId);
        }
        var first = path.getFirst();
        var last = path.getLast();
        var alternative = first.alternative();
        ItineraryAlternativePlanner.requireBoundaryEdit(itinerary, alternativeId, direction, replacement);
        if (alternative.replaceTransfer(direction, replacement)) {
            (direction == Direction.INCOMING ? first : last).entry().markTransferChanged();
        }
    }

    public void removeTransfer(long tripId, long fromEntryId, long toEntryId, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var from = findEntry(itinerary, tripId, fromEntryId);
        var path = ItineraryPath.of(from);
        requireNextEntry(timingPath(itinerary, path, entriesOn(itinerary, path)), from, toEntryId);
        if (from.entry().getOutgoingTransfer() == null) {
            return;
        }
        if (review.confirmsPreview() || ItineraryZonePlanner.choosesZone(from.entry().getOutgoingTransfer())) {
            applyTransferZonePlan(itinerary, from, null, tripId, review);
        } else {
            from.entry().clearOutgoingTransfer();
        }
    }

    private void applyTransferZonePlan(List<ItineraryTimingEditSummary> itinerary, ItineraryTimingEditSummary from,
                                       ItineraryTransfer replacement, long tripId, ItineraryZoneReview review) {
        var route = ItineraryZonePlanner.routeOrder(itinerary);
        var transfers = new HashMap<ItineraryEntry, ItineraryTransfer>();
        transfers.put(from.entry(), replacement);
        var zone = from.itineraryZone();
        var timings = ItineraryZonePlanner.plan(route, route, Map.of(), transfers, zone, zone, review,
                "transfer:" + tripId + ":" + from.entry().getId() + ":" + replacement);
        if (replacement == null) {
            from.entry().clearOutgoingTransfer();
        } else {
            entries.saveOutgoingTransfer(from.entry(), replacement);
        }
        timings.forEach(ItineraryEntry::changeInheritedTiming);
    }

    private static void requireNextEntry(List<ItineraryTimingEditSummary> day, ItineraryTimingEditSummary from,
                                         long toEntryId) {
        var next = day.indexOf(from) + 1;
        if (next == day.size() || day.get(next).entry().getId() != toEntryId) {
            throw new BaseApiException("Transfer endpoints are not consecutive on their itinerary path",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.TRANSFER_NEIGHBOURS_CHANGED,
                    from.entry().getId(), toEntryId);
        }
    }

    public void moveEntry(long tripId, long entryId, LocalDate date, Long alternativeId, Long beforeEntryId, String startOffset,
                          List<ItineraryTransferSummary> transfersToRemove, String boundaryApproval, ItineraryZoneReview review) {
        var itinerary = entries.findTimingEditSummariesByTripId(tripId);
        var entryForMove = findEntry(itinerary, tripId, entryId);
        if (entryForMove.entry().getStayId() != null && !entryForMove.timing().date().equals(date)) {
            throw new BaseApiException("A stay endpoint cannot independently change dates", RESOURCE_HAS_DEPENDENCIES,
                    ItineraryDependency.STAY_DATES);
        }
        validateDayInTrip(date, entryForMove.tripStart(), entryForMove.tripEnd());
        var path = new ItineraryPath(date, alternativeId);
        var entriesOfDay = entriesOn(itinerary, path);
        if (alternativeId != null) {
            requireExistingAlternative(itinerary, alternativeId);
            requireAlternativeAttraction(entryForMove.alternativeEligible());
            ItineraryZonePlanner.requireNoAlternativeZoneChoice(alternativeId, entryForMove.timing().destinationZone());
        }
        var proposedDayOrder = proposeDayOrderForMove(entriesOfDay, entryForMove, beforeEntryId, tripId);
        if (proposedDayOrder.equals(entriesOfDay)) {
            ItineraryBoundaryRemovalPreview.requireApproval(List.of(), boundaryApproval, List.of());
            ItineraryTransferRemovalSummary.requireListed(List.of(), transfersToRemove);
            return; // The same position keeps the interval, including free time before and after it.
        }
        applyMove(itinerary, proposedDayOrder, entryForMove, path, startOffset, transfersToRemove, boundaryApproval, review);
    }

    static void requireExistingAlternative(List<ItineraryTimingEditSummary> itinerary, long alternativeId) {
        if (itinerary.stream().noneMatch(row -> Objects.equals(row.alternativeId(), alternativeId))) {
            throw new BaseApiException("The selected alternative is not part of the trip",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ALTERNATIVE_CHANGED);
        }
    }

    private static void requireAlternativeAttraction(boolean eligible) {
        if (!eligible) {
            throw new BaseApiException("The attraction or one of its grouped members cannot join an alternative",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.ALTERNATIVE_MEMBER);
        }
    }

    public void removeGroupedAttraction(long tripId, long hostEntryId, long attractionId) {
        var host = entries.findByIdAndTripId(hostEntryId, tripId)
                .orElseThrow(() -> entryNotFound(tripId, hostEntryId));
        requireGroupHost(host);
        var member = findGroupedAttraction(tripId, hostEntryId, attractionId).member();
        removeMember(host, member);
    }

    private void removeMember(ItineraryEntry host, ItineraryGroupedAttraction member) {
        changeGroupTiming(host, timingWithoutContribution(host, member.contributionMinutes()));
        groupedAttractions.delete(member);
    }

    public void removeEntry(long tripId, long entryId, List<ItineraryTransferSummary> transfersToRemove,
                            List<Long> groupedAttractionIdsToRemove, String boundaryApproval, ItineraryZoneReview review) {
        var entryForRemoval = entries.findRemovalSummaryByTripIdAndEntryId(tripId, entryId)
                .orElseThrow(() -> entryNotFound(tripId, entryId));
        if (entryForRemoval.stay() != null) {
            stayEditor.remove(tripId, entryForRemoval, review);
            return;
        }
        remove(tripId, entryForRemoval, ItineraryEntryRemoval.Cause.ITINERARY, transfersToRemove,
                groupedAttractionIdsToRemove, boundaryApproval, review);
    }

    public void unscheduleAttraction(long tripId, long attractionId, ItineraryRemoval itineraryRemoval,
                                     ItineraryEntryRemoval.Cause cause) {
        var entryForRemoval = entries.findRemovalSummaryByTripIdAndEntryId(tripId, itineraryRemoval.entryId())
                .orElseThrow(() -> boardRemovalChanged(tripId, attractionId));
        if (Objects.equals(entryForRemoval.entry().getAttractionId(), attractionId)) {
            remove(tripId, entryForRemoval, cause, itineraryRemoval.transfersToRemove(),
                    itineraryRemoval.groupedAttractionIdsToRemove(), itineraryRemoval.boundaryApproval(), itineraryRemoval.zoneReview());
            return;
        }
        if (!entryForRemoval.hasGroupedAttractions()) {
            throw boardRemovalChanged(tripId, attractionId);
        }
        var grouped = groupedAttractions.findEditSummaryByTripIdAndHostEntryIdAndAttractionId(
                    tripId, itineraryRemoval.entryId(), attractionId)
                .orElseThrow(() -> boardRemovalChanged(tripId, attractionId));
        requireSameMembers(List.of(), itineraryRemoval.groupedAttractionIdsToRemove());
        ItineraryBoundaryRemovalPreview.requireApproval(List.of(), itineraryRemoval.boundaryApproval(), List.of());
        ItineraryTransferRemovalSummary.requireListed(List.of(), itineraryRemoval.transfersToRemove());
        removeMember(entryForRemoval.entry(), grouped.member());
    }

    private static BaseApiException boardRemovalChanged(long tripId, long attractionId) {
        return new BaseApiException("The board's itinerary removal no longer matches the itinerary",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.BOARD_REMOVAL_CHANGED, tripId, attractionId);
    }

    private void remove(long tripId, ItineraryRemovalSummary entryForRemoval, ItineraryEntryRemoval.Cause cause,
                        List<ItineraryTransferSummary> transfersToRemove, List<Long> groupedAttractionIdsToRemove,
                        String boundaryApproval, ItineraryZoneReview review) {
        var groupedIds = entryForRemoval.hasGroupedAttractions()
                ? groupedAttractions.findAttractionIdsByTripIdAndHostEntryId(tripId, entryForRemoval.entry().getId())
                : List.<Long>of();
        requireSameMembers(groupedIds, groupedAttractionIdsToRemove);
        var disconnected = entryForRemoval.transferRemovals();
        ItineraryBoundaryRemovalPreview.requireApproval(
                ItineraryBoundaryRemovalPreview.forPath(entryForRemoval.emptiedAlternative()), boundaryApproval, disconnected);
        if (ItineraryZonePlanner.needsReview(entryForRemoval.entry().getTiming(), disconnected, review)) {
            var route = ItineraryZonePlanner.routeOrder(entries.findTimingEditSummariesByTripId(tripId));
            var retained = route.stream().filter(row -> row.entry() != entryForRemoval.entry()).toList();
            var zone = route.getFirst().itineraryZone();
            var timings = ItineraryZonePlanner.plan(route, retained, Map.of(),
                    ItineraryZonePlanner.withoutTransfers(route, disconnected), zone, zone, review,
                    "remove:" + tripId + ":" + entryForRemoval.entry().getId() + ":" + groupedIds + ":" + cause);
            timings.forEach(ItineraryEntry::changeInheritedTiming);
        } else {
            ItineraryTransferRemovalSummary.requireListed(disconnected, transfersToRemove);
        }
        if (entryForRemoval.incomingTransferFromEntry() != null) {
            entryForRemoval.incomingTransferFromEntry().clearOutgoingTransfer();
        }
        if (entryForRemoval.lastCheckedAt() != null) {
            removals.save(new ItineraryEntryRemoval(tripId, entryForRemoval.entry().getTiming().date(),
                    entryForRemoval.subject(), entryForRemoval.entry().isFollowingStartsPushedSinceCheck(), cause));
        }
        entries.delete(entryForRemoval.entry());
    }

    static void validateDayInTrip(LocalDate date, LocalDate tripStart, LocalDate tripEnd) {
        if (date.isBefore(tripStart) || date.isAfter(tripEnd)) {
            throw new BaseApiException("No itinerary day for the destination", ITINERARY_DAY_NOT_IN_TRIP, date);
        }
    }

    private static List<ItineraryTimingEditSummary> proposeDayOrderForMove(
            List<ItineraryTimingEditSummary> entriesOfDay, ItineraryTimingEditSummary entryForMove, Long beforeEntryId,
            long tripId) {
        var proposedDayOrder = new ArrayList<>(entriesOfDay);
        proposedDayOrder.remove(entryForMove);
        var newPosition = beforeEntryId == null
                ? proposedDayOrder.size()
                : proposedDayOrder.indexOf(findEntry(proposedDayOrder, tripId, beforeEntryId));
        proposedDayOrder.add(newPosition, entryForMove);
        return proposedDayOrder;
    }

    private static void applyMove(List<ItineraryTimingEditSummary> itinerary,
                                  List<ItineraryTimingEditSummary> proposedDayOrder,
                                  ItineraryTimingEditSummary entryForMove, ItineraryPath path, String startOffset,
                                  List<ItineraryTransferSummary> transfersToRemove, String boundaryApproval, ItineraryZoneReview review) {
        var date = path.date();
        var disconnected = transfersDisconnectedByMove(itinerary, proposedDayOrder, entryForMove, path);
        var remaining = itinerary.stream().filter(row -> row != entryForMove).toList();
        var entriesOfOtherDays = otherMainPathDays(remaining, path);
        var destinationRoute = timingPath(remaining, path, proposedDayOrder);
        Function<ItineraryTiming, ItineraryTiming> adjustStart = path.alternativeId() != null && proposedDayOrder.size() == 1
                ? timing -> waitForPrecedingAlternativeEntry(destinationRoute, entryForMove, timing) : Function.identity();
        var relocated = entryForMove.onAlternative(path.alternativeId());
        ItineraryBoundaryRemovalPreview.requireApproval(ItineraryBoundaryRemovalPreview.lostBetween(itinerary,
                Stream.concat(remaining.stream(), Stream.of(relocated)).toList()), boundaryApproval, disconnected);
        var transfers = ItineraryZonePlanner.withoutTransfers(itinerary, disconnected);
        var zone = entryForMove.itineraryZone();
        var timeline = ItineraryZonePlanner.timeline(zone, remaining, transfers);
        var startOptions = startOccurrencesAtNewPosition(proposedDayOrder, destinationRoute, entryForMove, date, timeline,
                remaining.stream().filter(path::sameRoute).toList(),
                startOffset == null ? review.offsetFor(null) : startOffset);
        if (ItineraryZonePlanner.needsReview(entryForMove.timing(), disconnected, review)) {
            var newTiming = adjustStart.apply(reviewedMoveStart(entryForMove, startOptions, startOffset, review));
            validateKeepsStartDate(entryForMove, newTiming, date, ItineraryTimingIssue.MOVE_ENTRY);
            var route = ItineraryZonePlanner.routeOrder(remaining);
            var position = proposedDayOrder.indexOf(entryForMove);
            var anchor = position > 0 ? proposedDayOrder.get(position - 1)
                    : proposedDayOrder.size() == 1 ? null : proposedDayOrder.get(1);
            var proposed = ItineraryZonePlanner.insert(route, relocated, newTiming,
                    anchor, position > 0);
            var timings = ItineraryZonePlanner.plan(ItineraryZonePlanner.routeOrder(itinerary), proposed,
                    Map.of(entryForMove.entry(), newTiming), transfers, zone, zone, review,
                    "move:" + entryForMove.entry().getId() + ":" + path + ":" + position);
            var movedTiming = timings.remove(entryForMove.entry());
            entryForMove.entry().changePath(path.alternativeId());
            entryForMove.entry().moveTo(movedTiming, timings.entrySet().stream()
                    .anyMatch(change -> !change.getKey().getTiming().startTime().equals(change.getValue().startTime())));
            timings.forEach(ItineraryEntry::changeInheritedTiming);
            clearTransfers(itinerary, disconnected);
            renumberPathPositions(proposedDayOrder);
            return;
        }
        var newTiming = chooseStartOccurrence(destinationRoute, entryForMove, date, entriesOfOtherDays,
                startOptions, startOffset, adjustStart);
        if (entryForMove.entry().getStayId() != null) {
            ItineraryZonePlanner.validateStayZones(itinerary, Map.of(entryForMove.entry(), newTiming));
        }
        var pushedTimings = validateMoveAndPushFollowingEntries(destinationRoute, entryForMove, newTiming, date,
                entriesOfOtherDays);
        checkAlternativeInsertion(remaining, relocated.withTiming(newTiming), pushedTimings);
        ItineraryTransferRemovalSummary.requireListed(disconnected, transfersToRemove);
        clearTransfers(itinerary, disconnected);

        // Change timings and positions only after every check passes, so a rejected move changes nothing.
        entryForMove.entry().changePath(path.alternativeId());
        entryForMove.entry().moveTo(newTiming, !pushedTimings.isEmpty());
        pushedTimings.forEach(ItineraryEntry::retimeForMove);
        renumberPathPositions(proposedDayOrder);
    }

    private static ItineraryTiming reviewedMoveStart(ItineraryTimingEditSummary moved, List<ItineraryTiming> options,
                                                    String startOffset, ItineraryZoneReview review) {
        var offset = startOffset == null ? review.offsetFor(moved.entry().getId()) : startOffset;
        if (offset != null) {
            return requireStartOffset(options, offset);
        }
        if (options.size() > 1) {
            throw ItineraryZoneStartChoices.required(moved.entry().getId(), moved.name(), options);
        }
        return options.getFirst();
    }

    private static List<ItineraryTransferRemovalSummary> transfersDisconnectedByMove(List<ItineraryTimingEditSummary> itinerary,
            List<ItineraryTimingEditSummary> proposedDayOrder, ItineraryTimingEditSummary moved, ItineraryPath path) {
        var source = ItineraryPath.of(moved);
        var changedDays = new HashMap<ItineraryPath, List<ItineraryTimingEditSummary>>();
        changedDays.put(path, proposedDayOrder);
        if (!path.equals(source)) {
            changedDays.put(source, entriesOn(itinerary, source).stream()
                    .filter(entry -> !entry.equals(moved)).toList());
        }
        return disconnectedTransfers(itinerary, changedDays);
    }

    static List<ItineraryTransferRemovalSummary> disconnectedTransfers(List<ItineraryTimingEditSummary> itinerary,
            Map<ItineraryPath, List<ItineraryTimingEditSummary>> changedDays) {
        var neighbours = new HashMap<Long, Long>();
        changedDays.forEach((path, rows) -> {
            if (path.alternativeId() == null) {
                connectNeighbours(neighbours, rows);
            }
        });
        var alternatives = changedDays.keySet().stream().map(ItineraryPath::alternativeId)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        alternatives.forEach(id -> connectNeighbours(neighbours, alternativeRoute(itinerary, id, changedDays)));
        var byId = itinerary.stream().collect(Collectors.toMap(entry -> entry.entry().getId(), Function.identity()));
        var disconnected = new ArrayList<ItineraryTransferRemovalSummary>();
        for (var from : itinerary) {
            var transfer = from.entry().getOutgoingTransfer();
            if (transfer != null && (alternatives.contains(from.alternativeId()) || changedDays.containsKey(ItineraryPath.of(from)))
                    && !Objects.equals(neighbours.get(from.entry().getId()), transfer.toEntryId())) {
                disconnected.add(new ItineraryTransferRemovalSummary(from.entry().getId(), from.name(),
                        byId.get(transfer.toEntryId()).name(), transfer));
            }
        }
        return disconnected;
    }

    static void clearTransfers(List<ItineraryTimingEditSummary> remaining,
            List<ItineraryTransferRemovalSummary> disconnected) {
        var departureIds = disconnected.stream().map(removal -> removal.transfer().fromEntryId())
                .collect(Collectors.toSet());
        remaining.stream().map(ItineraryTimingEditSummary::entry)
                .filter(entry -> departureIds.contains(entry.getId()))
                .forEach(ItineraryEntry::clearOutgoingTransfer);
    }

    private static void connectNeighbours(Map<Long, Long> neighbours, List<ItineraryTimingEditSummary> path) {
        for (int i = 1; i < path.size(); i++) {
            neighbours.put(path.get(i - 1).entry().getId(), path.get(i).entry().getId());
        }
    }

    private static ItineraryTiming chooseStartOccurrence(List<ItineraryTimingEditSummary> entriesOfDay,
            ItineraryTimingEditSummary entryForMove, LocalDate date, List<ItineraryTimingEditSummary> entriesOfOtherDays,
            List<ItineraryTiming> startOccurrences, String startOffset, Function<ItineraryTiming, ItineraryTiming> adjustStart) {
        if (startOffset != null) {
            return adjustStart.apply(requireStartOffset(startOccurrences, startOffset));
        }
        if (startOccurrences.size() == 1) {
            return adjustStart.apply(startOccurrences.getFirst());
        }
        // Only ask about occurrences that can keep the saved clock without waiting.
        var fittingOccurrences = startOccurrences.stream()
                .filter(occurrence -> fitsItinerary(entriesOfDay, entryForMove, occurrence, date, entriesOfOtherDays))
                .toList();
        return switch (fittingOccurrences.size()) {
            case 0 -> adjustStart.apply(startOccurrences.getFirst());
            case 1 -> fittingOccurrences.getFirst();
            default -> throw new BaseApiException("More than one start occurrence fits the proposed move",
                    ITINERARY_MOVE_START_CHOICE_REQUIRED, new ItineraryMoveStartChoices(fittingOccurrences.stream()
                            .map(occurrence -> occurrence.start().getOffset().getId()).toList()));
        };
    }

    private static ItineraryTiming requireStartOffset(List<ItineraryTiming> occurrences, String offset) {
        return occurrences.stream().filter(occurrence -> occurrence.hasStartOffset(offset)).findFirst()
                .orElseThrow(() -> new BaseApiException("Requested offset does not resolve the proposed move",
                        ITINERARY_START_OFFSET_NOT_AVAILABLE, offset));
    }

    private static List<ItineraryTiming> startOccurrencesAtNewPosition(List<ItineraryTimingEditSummary> entriesOfDay,
            List<ItineraryTimingEditSummary> destinationRoute, ItineraryTimingEditSummary entryForMove,
            LocalDate date, ItineraryZoneTimeline timeline,
            List<ItineraryTimingEditSummary> remaining, String offset) {
        var savedTiming = entryForMove.entry().getTiming();
        if (entriesOfDay.size() == 1) {
            if (timeline.transitions().isEmpty()) {
                return savedTiming.localStartsOn(date, timeline.initial());
            }
            return List.of(timeline.moveToDateKeepingStartTime(date, savedTiming, offset, entryForMove.name(),
                    candidate -> remaining.stream().noneMatch(entry -> candidate.overlaps(entry.timing()))));
        }
        var position = entriesOfDay.indexOf(entryForMove);
        if (entryForMove.entry().isFixedStart()) {
            var anchor = position == 0 ? entriesOfDay.get(1).timing().start().minusNanos(1)
                    : entriesOfDay.get(position - 1).timing().end();
            return savedTiming.localStartsOn(date, timeline.at(anchor.toInstant()));
        }
        if (position == 0) {
            var routePosition = destinationRoute.indexOf(entryForMove);
            if (routePosition > 0) {
                var previous = destinationRoute.get(routePosition - 1);
                var arrival = arrivalOnDate(previous.timing(), transferBetween(previous, entryForMove), date);
                if (arrival != null) {
                    return List.of(savedTiming.withStartAt(arrival.toInstant(), arrival.getZone()));
                }
            }
            var next = entriesOfDay.get(1);
            var transfer = transferBetween(entryForMove, next);
            var minutes = (long) savedTiming.plannedMinutes() + (transfer == null ? 0 : transfer.minutes());
            var instant = next.timing().start().minusMinutes(minutes).toInstant();
            return List.of(savedTiming.withStartAt(instant, timeline.at(instant)));
        }
        var previous = entriesOfDay.get(position - 1);
        var arrival = arrivalAfter(previous.entry().getTiming().end(), transferBetween(previous, entryForMove));
        return List.of(savedTiming.withStartAt(arrival.toInstant(), timeline.at(arrival.toInstant())));
    }

    private static ZonedDateTime arrivalOnDate(ItineraryTiming previous, ItineraryTransfer transfer, LocalDate date) {
        var arrival = arrivalAfter(previous.end(), transfer).toInstant().atZone(previous.endZone());
        return arrival.toLocalDate().equals(date) ? arrival : null;
    }

    private static boolean fitsItinerary(List<ItineraryTimingEditSummary> entriesOfDay,
                                         ItineraryTimingEditSummary entryForMove, ItineraryTiming newTiming,
                                         LocalDate date, List<ItineraryTimingEditSummary> entriesOfOtherDays) {
        try {
            validateMoveAndPushFollowingEntries(entriesOfDay, entryForMove, newTiming, date, entriesOfOtherDays);
            return true;
        } catch (BaseApiException conflict) {
            return false;
        }
    }

    private static ItineraryTiming waitForPrecedingAlternativeEntry(List<ItineraryTimingEditSummary> route,
            ItineraryTimingEditSummary moved, ItineraryTiming proposed) {
        int position = route.indexOf(moved);
        if (position == 0) {
            return proposed;
        }
        var previous = route.get(position - 1);
        var arrival = arrivalAfter(previous.timing().end(), transferBetween(previous, moved));
        if (!proposed.start().isBefore(arrival)) {
            return proposed;
        }
        if (moved.entry().isFixedStart()) {
            throw conflictWith(moved, ItineraryTimingIssue.MOVE_FIXED_START);
        }
        return proposed.withStartAt(arrival.toInstant());
    }

    private static Map<ItineraryEntry, ItineraryTiming> validateMoveAndPushFollowingEntries(
            List<ItineraryTimingEditSummary> entriesOfDay, ItineraryTimingEditSummary entryForMove,
            ItineraryTiming newTiming, LocalDate date, List<ItineraryTimingEditSummary> entriesOfOtherDays) {
        return validateAndPushFollowingEntries(entriesOfDay, entryForMove, newTiming, date, entriesOfOtherDays,
                ItineraryTimingIssue.MOVE_ENTRY);
    }

    private static Map<ItineraryEntry, ItineraryTiming> validateAndPushFollowingEntries(
            List<ItineraryTimingEditSummary> entriesOfDay, ItineraryTimingEditSummary editedEntry,
            ItineraryTiming newTiming, LocalDate date, List<ItineraryTimingEditSummary> entriesOfOtherDays,
            ItineraryTimingIssue issue) {
        validateStartsAfterPreviousEntry(entriesOfDay, editedEntry, newTiming, issue);
        validateNewTiming(editedEntry, newTiming, date, entriesOfOtherDays, issue);
        return pushFollowingEntries(entriesOfDay, editedEntry, newTiming, entriesOfOtherDays, issue);
    }

    static void renumberPathPositions(List<ItineraryTimingEditSummary> entriesOfDay) {
        for (int i = 0; i < entriesOfDay.size(); i++) {
            entriesOfDay.get(i).entry().setPathPosition(i + 1);
        }
    }

    static ItineraryTimingEditSummary findEntry(List<ItineraryTimingEditSummary> itinerary, long tripId,
                                                        long entryId) {
        return itinerary.stream().filter(entry -> entry.entry().getId() == entryId).findFirst()
                .orElseThrow(() -> entryNotFound(tripId, entryId));
    }

    private static BaseApiException entryNotFound(long tripId, long entryId) {
        return new BaseApiException("Entry not found in trip", RESOURCE_NOT_FOUND, entryId, tripId);
    }

    private static void validatePlannedLengthChange(ItineraryTimingEditSummary entry, int plannedMinutes) {
        if (entry.entry().getTypedItem() != null) {
            requirePositivePlannedMinutes(entry.name(), plannedMinutes);
            return;
        }

        var visitDuration = entry.visitDuration();
        if (visitDuration == null) {
            throw new BaseApiException("No valid source duration for edited entry", ITINERARY_PLANNED_LENGTH_NOT_ALLOWED,
                    ItineraryTimingIssue.MISSING_VISIT_DURATION, entry.name());
        }
        var hostMinutes = plannedMinutes - entry.contributionMinutes();
        if (hostMinutes < visitDuration.minimumMinutes() || hostMinutes > visitDuration.maximumMinutes()) {
            if (entry.lastMemberPosition() > 0) {
                throw new BaseApiException("Replacement total outside host range plus contributions",
                        ITINERARY_PLANNED_LENGTH_NOT_ALLOWED, ItineraryTimingIssue.GROUP_TOTAL, entry.name(),
                        visitDuration.minimumMinutes() + entry.contributionMinutes(),
                        visitDuration.maximumMinutes() + entry.contributionMinutes());
            }
            throw new BaseApiException("Replacement length outside source range", ITINERARY_PLANNED_LENGTH_NOT_ALLOWED,
                    entry.name(), visitDuration);
        }
    }

    private static void requirePositivePlannedMinutes(String name, int minutes) {
        if (minutes < 1) {
            throw new BaseApiException("Typed item length must be positive", ITINERARY_PLANNED_LENGTH_NOT_ALLOWED,
                    ItineraryTimingIssue.TYPED_ITEM, name);
        }
    }

    private static void applyNewTiming(List<ItineraryTimingEditSummary> itinerary,
                                       ItineraryTimingEditSummary editedEntry, ItineraryTiming newTiming) {
        var pushedTimings = planTimingChange(itinerary, editedEntry, newTiming);
        editedEntry.entry().changeTiming(newTiming);
        pushedTimings.forEach(ItineraryEntry::changeTiming);
    }

    private static Map<ItineraryEntry, ItineraryTiming> planTimingChange(List<ItineraryTimingEditSummary> itinerary,
            ItineraryTimingEditSummary editedEntry, ItineraryTiming newTiming) {
        var path = ItineraryPath.of(editedEntry);
        var route = timingPath(itinerary, path, entriesOn(itinerary, path));
        var entriesOfOtherDays = otherMainPathDays(itinerary, path);

        var pushed = validateAndPushFollowingEntries(route, editedEntry, newTiming, path.date(), entriesOfOtherDays,
                ItineraryTimingIssue.ENTRY);
        var proposed = withTimingProposal(itinerary, editedEntry.withTiming(newTiming));
        ItineraryAlternativePlanner.requireValid(proposed, pushed);
        return pushed;
    }

    private static void checkAlternativeInsertion(List<ItineraryTimingEditSummary> itinerary,
            ItineraryTimingEditSummary member, Map<ItineraryEntry, ItineraryTiming> pushed) {
        var proposed = new ArrayList<>(itinerary);
        proposed.add(member);
        ItineraryAlternativePlanner.requireValid(proposed, pushed);
    }

    static List<ItineraryTimingEditSummary> entriesOn(List<ItineraryTimingEditSummary> itinerary, ItineraryPath path) {
        return itinerary.stream().filter(path::contains).toList();
    }

    private static List<ItineraryTimingEditSummary> timingPath(List<ItineraryTimingEditSummary> itinerary,
            ItineraryPath path, List<ItineraryTimingEditSummary> proposedDay) {
        return path.alternativeId() == null ? proposedDay
                : alternativeRoute(itinerary, path.alternativeId(), Map.of(path, proposedDay));
    }

    private static List<ItineraryTimingEditSummary> alternativeRoute(List<ItineraryTimingEditSummary> itinerary,
            long alternativeId, Map<ItineraryPath, List<ItineraryTimingEditSummary>> changedDays) {
        var days = new TreeMap<LocalDate, List<ItineraryTimingEditSummary>>();
        itinerary.stream().filter(row -> Objects.equals(row.alternativeId(), alternativeId)).forEach(row ->
                days.computeIfAbsent(row.timing().date(), ignored -> new ArrayList<>()).add(row));
        changedDays.forEach((path, rows) -> {
            if (Objects.equals(path.alternativeId(), alternativeId)) {
                days.put(path.date(), rows);
            }
        });
        return days.values().stream().flatMap(List::stream).toList();
    }

    private static List<ItineraryTimingEditSummary> otherMainPathDays(List<ItineraryTimingEditSummary> itinerary,
            ItineraryPath path) {
        return path.alternativeId() == null
                ? itinerary.stream().filter(entry -> path.sameRoute(entry) && !path.contains(entry)).toList()
                : List.of();
    }

    private static void validateStartsAfterPreviousEntry(List<ItineraryTimingEditSummary> entriesOfDay,
                                                         ItineraryTimingEditSummary editedEntry,
                                                         ItineraryTiming newTiming, ItineraryTimingIssue conflict) {
        var position = entriesOfDay.indexOf(editedEntry);
        if (position == 0) {
            return;
        }
        var previousEntry = entriesOfDay.get(position - 1);
        var transfer = transferBetween(previousEntry, editedEntry);
        var arrival = arrivalAfter(previousEntry.timing().end(), transfer);
        if (newTiming.start().isBefore(arrival)) {
            if (transfer != null && transfer.minutes() > 0) {
                throw conflictWithTransfer(previousEntry, editedEntry, transfer);
            }
            var issue = conflict == ItineraryTimingIssue.MOVE_ENTRY && previousEntry.entry().isFixedStart()
                    ? ItineraryTimingIssue.MOVE_FIXED_START : conflict;
            throw conflictWith(previousEntry, issue);
        }
    }

    private static void validateNewTiming(ItineraryTimingEditSummary entry, ItineraryTiming newTiming, LocalDate date,
                                          List<ItineraryTimingEditSummary> entriesOfOtherDays, ItineraryTimingIssue conflict) {
        validateKeepsStartDate(entry, newTiming, date, conflict);
        validateFitsTripDates(entry, newTiming);
        validateNoOverlapWithOtherDays(newTiming, entriesOfOtherDays, conflict);
    }

    private static void validateKeepsStartDate(ItineraryTimingEditSummary entry, ItineraryTiming newTiming,
                                               LocalDate startDate, ItineraryTimingIssue conflict) {
        if (!newTiming.date().equals(startDate)) {
            if (conflict == ItineraryTimingIssue.MOVE_ENTRY) {
                throw new BaseApiException("Move would change local start date", ITINERARY_START_DATE_CHANGE,
                        conflict, entry.name(), startDate);
            }
            throw new BaseApiException("Propagation would change local start date", ITINERARY_START_DATE_CHANGE,
                    entry.name(), startDate);
        }
    }

    private static void validateFitsTripDates(ItineraryTimingEditSummary entry, ItineraryTiming newTiming) {
        if (!newTiming.fitsTripDates(entry.tripStart(), entry.tripEnd())) {
            throw new BaseApiException("Timing edit would extend past the trip", ITINERARY_END_OUTSIDE_TRIP,
                    ItineraryTimingIssue.ENTRY, entry.name(), entry.tripEnd());
        }
    }

    private static void validateNoOverlapWithOtherDays(ItineraryTiming newTiming,
                                                       List<ItineraryTimingEditSummary> entriesOfOtherDays,
                                                       ItineraryTimingIssue conflict) {
        entriesOfOtherDays.stream().filter(otherEntry -> newTiming.overlaps(otherEntry.timing()))
                .findFirst()
                .ifPresent(otherEntry -> { throw conflictWith(otherEntry, conflict); });
    }

    private static Map<ItineraryEntry, ItineraryTiming> pushFollowingEntries(
            List<ItineraryTimingEditSummary> entriesOfDay, ItineraryTimingEditSummary editedEntry,
            ItineraryTiming newTiming, List<ItineraryTimingEditSummary> entriesOfOtherDays, ItineraryTimingIssue conflict) {
        return pushFollowingEntries(entriesOfDay, editedEntry, newTiming, entriesOfOtherDays, conflict,
                editedEntry.entry().getOutgoingTransfer());
    }

    private static Map<ItineraryEntry, ItineraryTiming> pushFollowingEntries(
            List<ItineraryTimingEditSummary> entriesOfDay, ItineraryTimingEditSummary editedEntry,
            ItineraryTiming newTiming, List<ItineraryTimingEditSummary> entriesOfOtherDays, ItineraryTimingIssue conflict,
            ItineraryTransfer outgoingTransfer) {
        var followingEntries = entriesOfDay.subList(entriesOfDay.indexOf(editedEntry) + 1, entriesOfDay.size());
        var pushedTimings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        var previousEntry = editedEntry;
        var previousEnd = newTiming.end();
        for (var followingEntry : followingEntries) {
            var transfer = ItineraryTransfer.between(outgoingTransfer, followingEntry.entry().getId());
            var arrival = arrivalAfter(previousEnd, transfer);
            if (!followingEntry.timing().start().isBefore(arrival)) {
                break; // The saved suffix still fits as-is.
            }
            if (followingEntry.entry().isFixedStart() && transfer != null && transfer.minutes() > 0) {
                throw conflictWithTransfer(previousEntry, followingEntry, transfer);
            }
            var pushedTiming = push(followingEntry, arrival, conflict);
            validateNewTiming(followingEntry, pushedTiming, followingEntry.timing().date(), entriesOfOtherDays, conflict);
            pushedTimings.put(followingEntry.entry(), pushedTiming);
            previousEntry = followingEntry;
            previousEnd = pushedTiming.end();
            outgoingTransfer = followingEntry.entry().getOutgoingTransfer();
        }
        return pushedTimings;
    }

    private static ItineraryTransfer transferBetween(ItineraryTimingEditSummary from, ItineraryTimingEditSummary to) {
        var toEntryId = to.entry().getId();
        return toEntryId == null ? null : ItineraryTransfer.between(from.entry().getOutgoingTransfer(), toEntryId);
    }

    private static ItineraryTiming push(ItineraryTimingEditSummary entry, OffsetDateTime newStart,
                                        ItineraryTimingIssue conflict) {
        if (entry.entry().isFixedStart()) {
            throw conflictWith(entry, conflict == ItineraryTimingIssue.MOVE_ENTRY
                    ? ItineraryTimingIssue.MOVE_FIXED_START : ItineraryTimingIssue.FIXED_START);
        }
        return entry.timing().withStartAt(newStart.toInstant());
    }

    private static BaseApiException conflictWith(ItineraryTimingEditSummary entry, ItineraryTimingIssue issue) {
        return new BaseApiException("Timeline timing conflict", ITINERARY_ENTRY_OVERLAP, issue, entry.name());
    }

    private static BaseApiException conflictWithTransfer(ItineraryTimingEditSummary from, ItineraryTimingEditSummary to,
                                                          ItineraryTransfer transfer) {
        return new BaseApiException("Transfer does not fit between entries", ITINERARY_ENTRY_OVERLAP,
                ItineraryTimingIssue.TRANSFER, transfer.minutes(), from.name(), to.name());
    }
}
