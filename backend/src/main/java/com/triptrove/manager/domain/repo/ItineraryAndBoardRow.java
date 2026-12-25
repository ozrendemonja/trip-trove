package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.AttractionCategory;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer;
import com.triptrove.manager.domain.model.ItineraryDetails.AttractionEntrySummary;
import com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary;
import com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary.GroupedSourceChangeSummary;
import com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary.SourceBaseline;
import com.triptrove.manager.domain.model.ItineraryDetails.EntrySummary;
import com.triptrove.manager.domain.model.ItineraryDetails.EntryWarning;
import com.triptrove.manager.domain.model.ItineraryDetails.UnscheduledAttractionSummary;
import com.triptrove.manager.domain.model.ItineraryEntryRemoval;
import com.triptrove.manager.domain.model.ItineraryGroupedAttractionSummary;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.ItineraryMovedDayDetails;
import com.triptrove.manager.domain.model.ItineraryStayBooking;
import com.triptrove.manager.domain.model.ItineraryStayDetails;
import com.triptrove.manager.domain.model.ItineraryTiming;
import com.triptrove.manager.domain.model.ItineraryTransferLink;
import com.triptrove.manager.domain.model.ItineraryTransferStep;
import com.triptrove.manager.domain.model.ItineraryTransferSummary;
import com.triptrove.manager.domain.model.ItineraryTypedItem;
import com.triptrove.manager.domain.model.TripAttraction;
import com.triptrove.manager.domain.model.TripAttractionGroup;
import com.triptrove.manager.domain.model.TypedItineraryEntrySummary;
import com.triptrove.manager.domain.model.VisitDuration;
import com.triptrove.manager.domain.model.WatchedSourceChangeSummary;
import com.triptrove.manager.domain.model.WatchedSourceSnapshot;
import com.triptrove.manager.domain.model.WorkingHours;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static com.triptrove.manager.domain.model.ItineraryDetails.ChangeNoticeSummary.Reason.*;

public record ItineraryAndBoardRow(Long tripId, String timeZone, Instant lastCheckedAt,
                                   Long itineraryDayId, LocalDate itineraryDate, String dayNote, ItineraryMovedDayDetails dayMove,
                                   Long attractionId, String attractionName, String cityName, String regionName, String countryName,
                                   Integer cityId, Long mainAttractionId,
                                   TripAttractionGroup boardColumn, Boolean mustVisit, AttractionCategory category,
                                   String infoFrom,
                                   WorkingHours workingHours, VisitDuration visitDuration, String tripNote, LocalDateTime permanentlyClosedAt,
                                   Long entryId, LocalDate entryDate, Integer entryPosition, Boolean entryFixedStart,
                                   ItineraryTiming entryTiming, Boolean entryIncludedInLastCheck,
                                   ItineraryTransferLink entryTransferLink, Boolean transferChangedSinceCheck,
                                   Boolean startChangedSinceCheck, Boolean plannedLengthChangedSinceCheck,
                                   Boolean fixedStartChangedSinceCheck, Boolean movedSinceCheck,
                                   Boolean followingStartsPushedSinceCheck, Boolean groupChangedSinceCheck,
                                   String removedSubject, LocalDate removedDate,
                                   Boolean removedEntryPushedFollowingStarts, ItineraryEntryRemoval.Cause removalCause,
                                   WatchedSourceSnapshot watchedSourceBaseline, WatchedSourceSnapshot currentWatchedSource,
                                   Long hostEntryId, Integer memberPosition, Integer contributionMinutes,
                                   Boolean memberIncludedInLastCheck, Boolean memberJoinedSinceLastCheck,
                                   WatchedSourceSnapshot memberWatchedSourceBaseline, ItineraryTypedItem typedItem,
                                   Boolean itemChangedSinceCheck, boolean datesChangedSinceCheck, boolean dayContentsMovedSinceCheck,
                                   String checkContext,
                                   Long stayId, ItineraryStayBooking booking, LocalDate arrivalDate, LocalDate checkOutDate,
                                   Long alternativeId, Boolean alternativeOriginator,
                                   ItineraryBoundaryTransfer incomingBoundary, ItineraryBoundaryTransfer outgoingBoundary) {
    boolean hasBoardAttraction() {
        return attractionId != null;
    }

    String boardPlaceName() {
        if (cityName != null) {
            return cityName;
        }
        return regionName != null ? regionName : countryName;
    }

    boolean isEligibleForItinerary() {
        return TripAttraction.isEligibleForScheduling(boardColumn, permanentlyClosedAt);
    }

    UnscheduledAttractionSummary toUnscheduledAttractionSummary(String place) {
        return new UnscheduledAttractionSummary(attractionId, attractionName, place, boardColumn, mustVisit,
                category, infoFrom, workingHours, visitDuration, tripNote, cityId, mainAttractionId);
    }

    EntrySummary toEntrySummary(Long nextEntryId, List<ItineraryAndBoardRow> members, List<ItineraryTransferStep> steps) {
        if (entryTransferLink != null && !entryTransferLink.toEntryId().equals(nextEntryId)) {
            throw new IllegalStateException("Saved transfer does not connect neighbouring entries: " + entryId);
        }
        var transfer = entryTransferLink == null ? null : new ItineraryTransferSummary(entryId, entryTransferLink.withSteps(steps));
        var missingTransfer = nextEntryId != null && entryTransferLink == null;
        var groupedAttractions = members.stream()
                .map(member -> member.toGroupedAttractionSummary(typedItem != null
                        || member.category.sharesTimeAt(category, member.contributionMinutes)))
                .toList();
        if (typedItem != null) {
            var stay = stayId == null ? null : ItineraryStayDetails.between(stayId, arrivalDate, checkOutDate, booking);
            return new TypedItineraryEntrySummary(entryId, typedItem, entryFixedStart, entryTiming, transfer,
                    missingTransfer ? List.of(EntryWarning.MISSING_TRANSFER) : List.of(), groupedAttractions, stay, alternativeId);
        }
        var hostMinutes = entryTiming.plannedMinutes()
                - groupedAttractions.stream().mapToInt(ItineraryGroupedAttractionSummary::contributionMinutes).sum();
        return new AttractionEntrySummary(entryId, attractionId, attractionName, boardColumn, mustVisit,
                category, infoFrom, entryPosition, entryFixedStart, entryTiming, workingHours, visitDuration, tripNote,
                transfer, warnings(hostMinutes, missingTransfer), groupedAttractions,
                cityId, mainAttractionId, alternativeId, Boolean.TRUE.equals(alternativeOriginator));
    }

    private ItineraryGroupedAttractionSummary toGroupedAttractionSummary(boolean sharesTime) {
        return new ItineraryGroupedAttractionSummary(attractionId, attractionName, boardColumn, mustVisit, category,
                infoFrom, contributionMinutes, workingHours, visitDuration, tripNote,
                warnings(sharesTime ? null : contributionMinutes, false));
    }

    private List<EntryWarning> warnings(Integer allocatedMinutes, boolean missingTransfer) {
        var warnings = new ArrayList<EntryWarning>(3);
        if (permanentlyClosedAt != null) {
            warnings.add(EntryWarning.PERMANENTLY_CLOSED);
        }
        if (allocatedMinutes != null) {
            if (visitDuration == null) {
                warnings.add(EntryWarning.UNUSABLE_SOURCE_DURATION);
            } else if (!visitDuration.contains(allocatedMinutes)) {
                warnings.add(EntryWarning.PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE);
            }
        }
        if (missingTransfer) {
            warnings.add(EntryWarning.MISSING_TRANSFER);
        }
        return List.copyOf(warnings);
    }

    ChangeNoticeSummary toChangeNotice(boolean hasBeenChecked, List<ItineraryAndBoardRow> members) {
        var sourceChanges = typedItem == null ? currentWatchedSource.changesFrom(watchedSourceBaseline)
                : List.<WatchedSourceChangeSummary>of();
        SourceBaseline sourceBaseline = null;
        if (!sourceChanges.isEmpty()) {
            sourceBaseline = entryIncludedInLastCheck ? SourceBaseline.AT_LAST_CHECK : SourceBaseline.WHEN_SCHEDULED;
        }
        var memberChanges = members.stream().map(ItineraryAndBoardRow::toGroupedSourceChange)
                .filter(change -> !change.sourceChanges().isEmpty()).toList();
        return new ChangeNoticeSummary(entryId, entryName(), entryDate,
                hasBeenChecked ? entryChangeReasons(members) : List.of(), sourceBaseline, sourceChanges, memberChanges);
    }

    private String entryName() {
        if (booking != null) {
            return (typedItem.kind() == ItineraryItemKind.CHECK_IN ? "Check-in: " : "Check-out: ") + booking.name();
        }
        return typedItem == null ? attractionName : typedItem.displayName();
    }

    private GroupedSourceChangeSummary toGroupedSourceChange() {
        return new GroupedSourceChangeSummary(attractionId, attractionName,
                memberIncludedInLastCheck ? SourceBaseline.AT_LAST_CHECK : SourceBaseline.WHEN_SCHEDULED,
                currentWatchedSource.changesFrom(memberWatchedSourceBaseline));
    }

    private List<ChangeNoticeSummary.Reason> entryChangeReasons(List<ItineraryAndBoardRow> members) {
        var reasons = new ArrayList<ChangeNoticeSummary.Reason>(7);
        if (!entryIncludedInLastCheck) {
            reasons.add(typedItem == null ? ATTRACTION_ADDED : TYPED_ITEM_ADDED);
        }
        if (startChangedSinceCheck) {
            reasons.add(START_CHANGED);
        }
        if (plannedLengthChangedSinceCheck) {
            reasons.add(PLANNED_LENGTH_CHANGED);
        }
        if (fixedStartChangedSinceCheck) {
            reasons.add(FIXED_START_CHANGED);
        }
        if (movedSinceCheck) {
            reasons.add(ENTRY_MOVED);
        }
        if (followingStartsPushedSinceCheck) {
            reasons.add(FOLLOWING_STARTS_PUSHED);
        }
        if (transferChangedSinceCheck) {
            reasons.add(TRANSFER_CHANGED);
        }
        if (groupChangedSinceCheck || members.stream().anyMatch(ItineraryAndBoardRow::memberJoinedSinceLastCheck)) {
            reasons.add(GROUP_CHANGED);
        }
        if (itemChangedSinceCheck) {
            reasons.add(TYPED_ITEM_CHANGED);
        }
        return List.copyOf(reasons);
    }

    ChangeNoticeSummary toRemovalNotice() {
        var reasons = new ArrayList<ChangeNoticeSummary.Reason>(3);
        reasons.add(ENTRY_REMOVED);
        switch (removalCause) {
            case ITINERARY -> { }
            case ATTRACTION_EXCLUDED -> reasons.add(ATTRACTION_EXCLUDED);
            case REMOVED_FROM_TRIP -> reasons.add(REMOVED_FROM_TRIP);
        }
        if (removedEntryPushedFollowingStarts) {
            reasons.add(FOLLOWING_STARTS_PUSHED);
        }
        return new ChangeNoticeSummary(null, removedSubject, removedDate, List.copyOf(reasons), null, List.of(), List.of());
    }
}
