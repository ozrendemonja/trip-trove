package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.triptrove.manager.domain.model.ItineraryAlternativeSummary;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryDayStatisticsSummary;
import com.triptrove.manager.domain.model.ItineraryDetails;
import com.triptrove.manager.domain.model.ItineraryGroupedAttractionSummary;
import com.triptrove.manager.domain.model.TypedItineraryEntrySummary;
import com.triptrove.manager.domain.model.WatchedSourceChangeSummary;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record GetItineraryResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Long tripId,
        String timeZone,
        @Schema(description = "Absent until the itinerary has been manually checked.") Instant lastCheckedAt,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Day> days,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "Eligible, unscheduled attractions in board column, place and card order.")
        List<UnscheduledAttraction> unscheduledAttractions,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryDetails.CheckState checkState,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Pending grouped changes to check.")
        List<ChangeNotice> changeNotices,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Context to send back when confirming a check.")
        String checkContext,
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Alternative> alternatives) {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Alternative(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long alternativeId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String periodStart,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String periodEnd,
            Split split,
            Long reunionEntryId,
            ItineraryBoundaryTransferDTO incomingTransfer,
            ItineraryBoundaryTransferDTO outgoingTransfer,
            @Schema(description = "Approval to include after disclosing both boundary transfers when the last member leaves.")
            String boundaryRemovalApproval) {
        public record Split(
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long entryId,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryAlternativeSummary.Split.Position position) {
        }

        private static Alternative from(ItineraryAlternativeSummary alternative) {
            var split = alternative.split();
            var boundaries = ItineraryBoundaryRemovalPreview.forPath(alternative.alternativeId(),
                    alternative.incomingTransfer(), alternative.outgoingTransfer());
            return new Alternative(alternative.alternativeId(), alternative.period().start().toString(),
                    alternative.period().end().toString(), split == null ? null : new Split(split.entryId(), split.position()),
                    alternative.reunionEntryId(), ItineraryBoundaryTransferDTO.from(alternative.incomingTransfer()),
                    ItineraryBoundaryTransferDTO.from(alternative.outgoingTransfer()),
                    ItineraryBoundaryRemovalPreview.approvalFor(boundaries));
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ChangeNotice(
            @Schema(description = "Entry referenced by the change; absent for removed entries and day-level changes.")
            Long entryId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String subject,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate date,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            List<ItineraryDetails.ChangeNoticeSummary.Reason> reasons,
            ItineraryDetails.ChangeNoticeSummary.SourceBaseline sourceBaseline,
            List<SourceChange> sourceChanges,
            @JsonInclude(JsonInclude.Include.NON_EMPTY) List<GroupedSourceChange> groupedSourceChanges) {
        private static ChangeNotice from(ItineraryDetails.ChangeNoticeSummary notice) {
            var changes = notice.sourceChanges().stream().map(SourceChange::from).toList();
            return new ChangeNotice(notice.entryId(), notice.subject(), notice.date(), notice.reasons(),
                    notice.sourceBaseline(), changes.isEmpty() ? null : changes,
                    notice.groupedSourceChanges().stream().map(GroupedSourceChange::from).toList());
        }

        public record GroupedSourceChange(
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long attractionId,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String subject,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryDetails.ChangeNoticeSummary.SourceBaseline sourceBaseline,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<SourceChange> sourceChanges) {
            private static GroupedSourceChange from(ItineraryDetails.ChangeNoticeSummary.GroupedSourceChangeSummary change) {
                return new GroupedSourceChange(change.attractionId(), change.subject(), change.sourceBaseline(),
                        change.sourceChanges().stream().map(SourceChange::from).toList());
            }
        }

        @JsonInclude(JsonInclude.Include.NON_NULL)
        public record SourceChange(
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) WatchedSourceChangeSummary.Field field,
                @Schema(description = "Baseline value, if recorded. Visit periods use a start/end date range.")
                String baseline,
                @Schema(description = "Current value, if recorded. Visit periods use a start/end date range.")
                String current,
                @Schema(description = "Recorded estimate at scheduling or last check, for VISIT_DURATION only.")
                VisitDurationDTO baselineVisitDuration,
                @Schema(description = "Current recorded estimate, for VISIT_DURATION only.")
                VisitDurationDTO currentVisitDuration,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean restored) {
            public SourceChange(WatchedSourceChangeSummary.Field field, String baseline, String current, boolean restored) {
                this(field, baseline, current, null, null, restored);
            }

            private static SourceChange from(WatchedSourceChangeSummary change) {
                if (change.field() == WatchedSourceChangeSummary.Field.WORKING_HOURS) {
                    return new SourceChange(change.field(), WorkingHoursChangeLabel.fromWatchedValue(change.baseline()),
                            WorkingHoursChangeLabel.fromWatchedValue(change.current()), change.restored());
                }
                if (change.field() != WatchedSourceChangeSummary.Field.VISIT_DURATION) {
                    return new SourceChange(change.field(), change.baseline(), change.current(), change.restored());
                }
                var baseline = VisitDurationDTO.fromWatchedValue(change.baseline());
                var current = VisitDurationDTO.fromWatchedValue(change.current());
                // Preserve historical wording verbatim, never alongside a structured estimate.
                return new SourceChange(change.field(), baseline == null ? change.baseline() : null,
                        current == null ? change.current() : null, baseline, current, change.restored());
            }
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Day(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Long id,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate date,
            @Schema(description = "Untimed, plain-text day note, if recorded.") String note,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "Main path first, then each alternative. Entries on each path are in visit order.")
            List<Entry> entries,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryDayStatisticsResponse statistics,
            @Schema(description = "A move awaiting the next successful itinerary check.")
            ItineraryMovedDayResponse move) {
        private static Day from(ItineraryDetails.Day day, ItineraryDayStatisticsSummary statistics) {
            return new Day(day.id(), day.date(), day.note(), day.entries().stream().map(Entry::from).toList(),
                    ItineraryDayStatisticsResponse.from(statistics), ItineraryMovedDayResponse.from(day.move()));
        }
    }

    @JsonTypeInfo(use = JsonTypeInfo.Id.DEDUCTION)
    @JsonSubTypes({@JsonSubTypes.Type(AttractionEntry.class), @JsonSubTypes.Type(TypedItineraryEntryResponse.class)})
    public sealed interface Entry permits AttractionEntry, TypedItineraryEntryResponse {
        long entryId();

        ItineraryTransferDTO outgoingTransfer();

        private static Entry from(ItineraryDetails.EntrySummary entry) {
            return switch (entry) {
                case ItineraryDetails.AttractionEntrySummary attraction -> AttractionEntry.from(attraction);
                case TypedItineraryEntrySummary item -> TypedItineraryEntryResponse.from(item);
            };
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AttractionEntry(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long entryId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long attractionId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) TripAttractionGroupDTO attractionGroup,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean mustVisit,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) AttractionCategoryResponse category,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "Where information about the attraction comes from.")
            String infoFrom,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean fixedStart,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ItineraryTimingResponse timing,
            WorkingHoursDTO workingHours,
            VisitDurationDTO visitDuration,
            String tripNote,
            @Schema(description = "Entered transfer to the immediately following entry, if any.")
            ItineraryTransferDTO outgoingTransfer,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Current conditions that persist until corrected.")
            List<ItineraryDetails.EntryWarning> warnings,
            @JsonInclude(JsonInclude.Include.NON_EMPTY)
            @Schema(description = "Grouped attractions in their saved order, sharing this entry's interval.")
            List<GroupedAttraction> groupedAttractions,
            Integer cityId,
            Long mainAttractionId,
            @Schema(description = "Absent for main-path entries.") Long alternativeId,
            @Schema(description = "Present only on the attraction that originated this alternative.") Boolean alternativeOriginator)
            implements Entry {
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public record GroupedAttraction(
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long attractionId,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) TripAttractionGroupDTO attractionGroup,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean mustVisit,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) AttractionCategoryResponse category,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                        description = "Where information about the attraction comes from.")
                String infoFrom,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int contributionMinutes,
                WorkingHoursDTO workingHours,
                VisitDurationDTO visitDuration,
                String tripNote,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ItineraryDetails.EntryWarning> warnings) {
            static GroupedAttraction from(ItineraryGroupedAttractionSummary attraction) {
                return new GroupedAttraction(attraction.attractionId(), attraction.name(),
                        TripAttractionGroupDTO.valueOf(attraction.attractionGroup().name()), attraction.mustVisit(),
                        AttractionCategoryResponse.from(attraction.category()), attraction.infoFrom(),
                        attraction.contributionMinutes(), WorkingHoursDTO.from(attraction.workingHours()), VisitDurationDTO.from(attraction.visitDuration()),
                        attraction.tripNote(), attraction.warnings());
            }
        }

        private static AttractionEntry from(ItineraryDetails.AttractionEntrySummary entry) {
            return new AttractionEntry(entry.entryId(), entry.attractionId(), entry.name(),
                    TripAttractionGroupDTO.valueOf(entry.attractionGroup().name()), entry.mustVisit(),
                    AttractionCategoryResponse.from(entry.category()), entry.infoFrom(), entry.fixedStart(),
                    ItineraryTimingResponse.from(entry.timing()), WorkingHoursDTO.from(entry.workingHours()), VisitDurationDTO.from(entry.visitDuration()),
                    entry.tripNote(),
                    entry.outgoingTransfer() == null ? null : ItineraryTransferDTO.from(entry.outgoingTransfer()),
                    entry.warnings(), entry.groupedAttractions().stream().map(GroupedAttraction::from).toList(),
                    entry.cityId(), entry.mainAttractionId(), entry.alternativeId(),
                    entry.alternativeOriginator() ? true : null);
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record UnscheduledAttraction(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Long attractionId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String place,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) TripAttractionGroupDTO attractionGroup,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean mustVisit,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) AttractionCategoryResponse category,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "Where information about the attraction comes from.")
            String infoFrom,
            WorkingHoursDTO workingHours,
            VisitDurationDTO visitDuration,
            String tripNote,
            Integer cityId,
            Long mainAttractionId) {
        private static UnscheduledAttraction from(ItineraryDetails.UnscheduledAttractionSummary attraction) {
            return new UnscheduledAttraction(attraction.attractionId(), attraction.name(), attraction.place(),
                    TripAttractionGroupDTO.valueOf(attraction.attractionGroup().name()), attraction.mustVisit(),
                    AttractionCategoryResponse.from(attraction.category()), attraction.infoFrom(),
                    WorkingHoursDTO.from(attraction.workingHours()), VisitDurationDTO.from(attraction.visitDuration()), attraction.tripNote(), attraction.cityId(),
                    attraction.mainAttractionId());
        }
    }

    public static GetItineraryResponse from(ItineraryDetails itinerary) {
        var statistics = ItineraryDayStatisticsSummary.forDays(itinerary.days());
        var days = itinerary.days().stream().map(day -> Day.from(day, statistics.get(day.date()))).toList();
        var unscheduled = itinerary.unscheduledAttractions().stream().map(UnscheduledAttraction::from).toList();
        var notices = itinerary.changeNotices().stream().map(ChangeNotice::from).toList();
        return new GetItineraryResponse(itinerary.tripId(), itinerary.timeZone(), itinerary.lastCheckedAt(), days,
                unscheduled, itinerary.checkState(), notices, itinerary.checkContext(),
                itinerary.alternatives().stream().map(Alternative::from).toList());
    }
}
