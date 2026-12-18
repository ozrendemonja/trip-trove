package com.triptrove.manager.domain.model;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record ItineraryDetails(Long tripId, String timeZone, Instant lastCheckedAt, List<Day> days,
                               List<UnscheduledAttractionSummary> unscheduledAttractions,
                               List<ChangeNoticeSummary> changeNotices, String checkContext,
                               List<ItineraryAlternativeSummary> alternatives) {
    public CheckState checkState() {
        if (lastCheckedAt == null) {
            return CheckState.NOT_YET_CHECKED;
        }
        return changeNotices.isEmpty() ? CheckState.MANUALLY_CHECKED : CheckState.CHANGED_SINCE_LAST_CHECK;
    }

    public enum CheckState {
        NOT_YET_CHECKED, MANUALLY_CHECKED, CHANGED_SINCE_LAST_CHECK
    }

    public enum EntryWarning {
        PERMANENTLY_CLOSED, PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE, UNUSABLE_SOURCE_DURATION, MISSING_TRANSFER
    }

    public record ChangeNoticeSummary(Long entryId, String subject, LocalDate date, List<Reason> reasons,
                                      SourceBaseline sourceBaseline, List<WatchedSourceChangeSummary> sourceChanges,
                                      List<GroupedSourceChangeSummary> groupedSourceChanges) {
        public record GroupedSourceChangeSummary(long attractionId, String subject, SourceBaseline sourceBaseline,
                                                  List<WatchedSourceChangeSummary> sourceChanges) {
        }

        public enum Reason {
            ATTRACTION_ADDED, START_CHANGED, PLANNED_LENGTH_CHANGED, FIXED_START_CHANGED,
            ENTRY_MOVED, ENTRY_REMOVED, FOLLOWING_STARTS_PUSHED, ATTRACTION_EXCLUDED, REMOVED_FROM_TRIP, TRANSFER_CHANGED,
            GROUP_CHANGED, TYPED_ITEM_ADDED, TYPED_ITEM_CHANGED, TRIP_DATES_CHANGED, DAY_CONTENTS_MOVED
        }

        public enum SourceBaseline {
            WHEN_SCHEDULED, AT_LAST_CHECK
        }
    }

    public record Day(Long id, LocalDate date, String note, List<EntrySummary> entries, ItineraryMovedDayDetails move) {
    }

    public sealed interface EntrySummary permits AttractionEntrySummary, TypedItineraryEntrySummary {
        long entryId();

        ItineraryTiming timing();

        ItineraryTransferSummary outgoingTransfer();

        Long alternativeId();
    }

    public record AttractionEntrySummary(long entryId, long attractionId, String name, TripAttractionGroup attractionGroup,
                                         boolean mustVisit, AttractionCategory category, String infoFrom, int position,
                                         boolean fixedStart, ItineraryTiming timing,
                                         WorkingHours workingHours, VisitDuration visitDuration, String tripNote,
                                         ItineraryTransferSummary outgoingTransfer,
                                         List<EntryWarning> warnings, List<ItineraryGroupedAttractionSummary> groupedAttractions,
                                         Integer cityId, Long mainAttractionId, Long alternativeId,
                                         boolean alternativeOriginator) implements EntrySummary {
    }

    public record UnscheduledAttractionSummary(Long attractionId, String name, String place,
                                               TripAttractionGroup attractionGroup, boolean mustVisit,
                                               AttractionCategory category, String infoFrom, WorkingHours workingHours,
                                               VisitDuration visitDuration, String tripNote, Integer cityId,
                                               Long mainAttractionId) {
    }
}
