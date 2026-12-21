package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryDay;
import com.triptrove.manager.domain.model.ItineraryDayContentsApproval;
import com.triptrove.manager.domain.model.ItineraryDayContentsApproval.EndingAlternative;
import com.triptrove.manager.domain.model.ItineraryDayContentsApproval.EntryToRemove;
import com.triptrove.manager.domain.model.ItineraryDayEditSummary;
import com.triptrove.manager.domain.model.ItineraryDayGroupedAttractionSummary;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.ItineraryEntry;
import com.triptrove.manager.domain.model.ItineraryEntryRemoval;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTimingEditSummary;
import com.triptrove.manager.domain.model.ItineraryTransfer;
import com.triptrove.manager.domain.model.ItineraryTransferSummary;
import com.triptrove.manager.domain.model.ItineraryZonePreview;
import com.triptrove.manager.domain.model.ItineraryZoneReview;
import com.triptrove.manager.domain.repo.ItineraryEntryRemovalRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryGroupedAttractionRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.ITINERARY_DAY_NOT_IN_TRIP;
import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

@Service
@RequiredArgsConstructor
public class ItineraryDayEditor {
    private final ItineraryRepo itineraries;
    private final ItineraryEntryRepo entries;
    private final ItineraryGroupedAttractionRepo groupedAttractions;
    private final ItineraryEntryRemovalRepo removals;

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public void move(long tripId, LocalDate from, LocalDate to, Map<Long, String> startOffsets,
                     String confirmation, boolean reviewOnly) {
        if (from.equals(to)) {
            throw invalidMove();
        }
        var days = itineraries.findDayEditSummariesByTripIdAndDateIn(tripId, List.of(from, to));
        var savedSource = days.stream().filter(day -> day.day().getDate().equals(from)).findFirst()
                .orElseThrow(() -> new BaseApiException("Missing source day", ITINERARY_DAY_NOT_IN_TRIP, from));
        var savedTarget = days.stream().filter(day -> day.day().getDate().equals(to)).findFirst()
                .orElseThrow(() -> new BaseApiException("Missing target day", ITINERARY_DAY_NOT_IN_TRIP, to));
        var source = savedSource.day();
        var target = savedTarget.day();
        var route = entries.findTimingEditSummariesByTripId(tripId);
        if (source.getNote() == null && route.stream().noneMatch(row -> row.timing().date().equals(from))) {
            throw invalidMove();
        }
        var swap = target.getNote() != null || route.stream().anyMatch(row -> row.timing().date().equals(to));
        var plan = new ItineraryDayMovePlanner(from, to, startOffsets, route);
        try {
            plan.map();
        } catch (BaseApiException blocker) {
            if (plan.hasUnresolvedChoices()) {
                throw reviewRequired(plan.details(swap, false));
            }
            var context = new ArrayList<>(blocker.getContext());
            context.add(plan.details(swap, true));
            throw new BaseApiException("The requested day move is blocked", blocker.getErrorCode(), context.toArray());
        }
        var preview = plan.details(swap, false);
        if (plan.hasUnresolvedChoices()) {
            throw reviewRequired(preview);
        }
        if (reviewOnly || plan.requiresConfirmation() || confirmation != null) {
            var baseline = new ArrayList<Object>(List.of(tripId, from, to,
                    Objects.toString(source.getNote(), ""), Objects.toString(target.getNote(), "")));
            baseline.addAll(plan.reviewBaseline());
            var reviewed = preview.confirmable(baseline);
            if (reviewOnly || !reviewed.confirmation().equals(confirmation)) {
                throw reviewRequired(reviewed);
            }
        }
        if (savedSource.checked()) {
            source.recordContentsMoveTo(target, plan.noticeFrom(from), swap ? plan.noticeFrom(to) : null);
        }
        plan.apply();
        source.swapNoteWith(target);
        itineraries.markDayContentsMoved(tripId);
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public void removeContents(long tripId, LocalDate date, ItineraryDayContentsApproval approval, ItineraryZoneReview review) {
        if (approval == null) {
            throw new IllegalArgumentException("Removing day contents requires a confirmation");
        }
        var savedDay = itineraries.findDayEditSummaryByTripIdAndDate(tripId, date)
                .orElseThrow(() -> new BaseApiException("Missing day for removal", ITINERARY_DAY_NOT_IN_TRIP, date));
        var day = savedDay.day();
        var route = entries.findTimingEditSummariesByTripId(tripId);
        var removed = removableEntries(day, route);
        var removedIds = removed.stream().map(row -> row.entry().getId()).collect(Collectors.toSet());
        var retained = route.stream().filter(row -> !removedIds.contains(row.entry().getId())).toList();
        var disconnected = disconnectedTransfers(route, removedIds);

        if (!approval.equals(currentRemovalApproval(tripId, day, removed, retained, disconnected))) {
            throw removalChanged();
        }
        applyRetainedRouteChanges(removed, retained, disconnected, review, "remove-day-contents:" + tripId + ":" + date);
        deleteEntriesAndClearNote(tripId, savedDay, removed);
    }

    private static List<ItineraryTimingEditSummary> removableEntries(ItineraryDay day, List<ItineraryTimingEditSummary> route) {
        var removed = route.stream()
                .filter(row -> row.timing().date().equals(day.getDate()) && row.entry().getStayId() == null).toList();
        if (removed.isEmpty() && day.getNote() == null) {
            throw new BaseApiException("The day has no removable entries or note",
                    RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_CONTENTS_REMOVAL_EMPTY);
        }
        return removed;
    }

    private static Set<ItineraryTransferSummary> disconnectedTransfers(List<ItineraryTimingEditSummary> route, Set<Long> removedIds) {
        var disconnected = new HashSet<ItineraryTransferSummary>();
        for (var row : route) {
            var entry = row.entry();
            var transfer = entry.getOutgoingTransfer();
            if (transfer != null && (removedIds.contains(entry.getId()) || removedIds.contains(transfer.toEntryId()))) {
                disconnected.add(new ItineraryTransferSummary(entry.getId(), transfer));
            }
        }
        return disconnected;
    }

    private ItineraryDayContentsApproval currentRemovalApproval(long tripId, ItineraryDay day,
            List<ItineraryTimingEditSummary> removed, List<ItineraryTimingEditSummary> retained,
            Set<ItineraryTransferSummary> disconnected) {
        var keptStays = retained.stream().filter(row -> row.timing().date().equals(day.getDate()))
                .map(row -> row.entry().getId()).collect(Collectors.toSet());
        return new ItineraryDayContentsApproval(day.getNote(), entriesToRemove(tripId, day.getDate(), removed),
                keptStays, disconnected, endingAlternatives(removed, retained));
    }

    private Set<EntryToRemove> entriesToRemove(long tripId, LocalDate date, List<ItineraryTimingEditSummary> removed) {
        var membersByHost = groupedAttractions.findDayGroupedAttractionSummariesByTripIdAndDate(tripId, date).stream()
                .collect(Collectors.groupingBy(ItineraryDayGroupedAttractionSummary::hostEntryId,
                        Collectors.mapping(ItineraryDayGroupedAttractionSummary::attractionId, Collectors.toSet())));
        return removed.stream().map(row -> {
            var entry = row.entry();
            var item = entry.getTypedItem();
            return new EntryToRemove(entry.getId(), row.name(), item == null ? null : item.note(),
                    membersByHost.getOrDefault(entry.getId(), Set.of()));
        }).collect(Collectors.toSet());
    }

    private static Set<EndingAlternative> endingAlternatives(List<ItineraryTimingEditSummary> removed,
            List<ItineraryTimingEditSummary> retained) {
        var keptAlternatives = retained.stream().map(ItineraryTimingEditSummary::alternativeId).collect(Collectors.toSet());
        return removed.stream().map(ItineraryTimingEditSummary::alternative).filter(Objects::nonNull)
                .filter(path -> !keptAlternatives.contains(path.getId())).distinct()
                .map(path -> new EndingAlternative(path.getId(),
                        ItineraryBoundaryRemovalPreview.approvalFor(ItineraryBoundaryRemovalPreview.forPath(path))))
                .collect(Collectors.toSet());
    }

    private static void applyRetainedRouteChanges(List<ItineraryTimingEditSummary> removed, List<ItineraryTimingEditSummary> retained,
            Set<ItineraryTransferSummary> disconnected, ItineraryZoneReview review, String operation) {
        var sourceIds = disconnected.stream().map(ItineraryTransferSummary::fromEntryId).collect(Collectors.toSet());
        var transfers = ItineraryZonePlanner.withoutTransfersFrom(retained, sourceIds);
        var timings = removalTimings(removed, retained, disconnected, transfers, review);
        var changes = ItineraryZonePlanner.preview(retained, retained, timings, transfers);
        if (!changes.isEmpty()) {
            var zone = retained.getFirst().itineraryZone();
            ItineraryZonePreview.requireApproval(review, operation, zone, zone, changes);
        } else if (review.confirmsPreview() || !review.offsets().isEmpty()) {
            // Selecting a repeated clock must not save if the reviewed timing effects disappeared.
            throw removalChanged();
        }

        timings.forEach(ItineraryEntry::changeInheritedTiming);
        transfers.keySet().forEach(ItineraryEntry::clearOutgoingTransfer);
    }

    private void deleteEntriesAndClearNote(long tripId, ItineraryDayEditSummary savedDay, List<ItineraryTimingEditSummary> removed) {
        var day = savedDay.day();
        if (savedDay.checked()) {
            removed.forEach(row -> removals.save(new ItineraryEntryRemoval(tripId, day.getDate(), row.name(),
                    row.entry().isFollowingStartsPushedSinceCheck(), ItineraryEntryRemoval.Cause.ITINERARY)));
        }
        entries.deleteAll(removed.stream().map(ItineraryTimingEditSummary::entry).toList());
        day.changeNote("");
        day.clearMoveNotice();
    }

    private static BaseApiException removalChanged() {
        return new BaseApiException("Day contents removal confirmation no longer matches its effects",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_CONTENTS_REMOVAL_REVIEW_CHANGED);
    }

    private static Map<ItineraryEntry, ItineraryTiming> removalTimings(List<ItineraryTimingEditSummary> removed,
            List<ItineraryTimingEditSummary> retained, Set<ItineraryTransferSummary> disconnected,
            Map<ItineraryEntry, ItineraryTransfer> transfers, ItineraryZoneReview review) {
        if (retained.isEmpty() || (disconnected.stream().noneMatch(transfer -> transfer.destinationZone() != null)
                && removed.stream().noneMatch(row -> row.timing().destinationZone() != null))) {
            return Map.of();
        }
        var timings = new LinkedHashMap<ItineraryEntry, ItineraryTiming>();
        ItineraryZonePlanner.mapRoute(ItineraryZonePlanner.routeOrder(retained), Map.of(), transfers,
                retained.getFirst().itineraryZone(), review, timings);
        for (var row : retained) {
            var before = row.timing();
            var after = timings.get(row.entry());
            if (!before.startTime().equals(after.startTime())
                    || !before.end().toLocalDateTime().equals(after.end().toLocalDateTime())) {
                throw new BaseApiException("Removing day contents would change a retained clock",
                        RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_CONTENTS_REMOVAL_CLOCK_CHANGE, ItineraryZonePlanner.previewName(row));
            }
        }
        return timings;
    }

    private static BaseApiException reviewRequired(ItineraryDayMoveDetails preview) {
        return new BaseApiException("The day move needs a current confirmation",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_REVIEW_REQUIRED, preview);
    }

    private static BaseApiException invalidMove() {
        return new BaseApiException("A day move requires contents and two different dates",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_INVALID_DATES);
    }
}
