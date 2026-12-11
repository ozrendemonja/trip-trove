package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.TripRangeImpactDetails;
import com.triptrove.manager.domain.model.TripRangeImpactDetails.Blocker.Kind;
import com.triptrove.manager.domain.model.TripRangeIntent;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TripRangeImpactResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate currentFromDate,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate currentToDate,
        TripRangeIntent intent,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean intentRequired,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<MovedDay> movedDays,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Blocker> blockers,
        @Schema(description = "Send this reviewed impact when confirming a shift or a mixed change.") String confirmation) {
    @Schema(name = "TripRangeBlocker")
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Blocker(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate date,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Kind kind,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String content,
            String clock, String timeZone) {
    }

    @Schema(name = "TripRangeMovedDay")
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record MovedDay(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate fromDate,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate toDate,
            String note,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<MovedEntry> entries) {
        @Schema(name = "TripRangeMovedEntry")
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public record MovedEntry(
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long entryId,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String timeZone,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String previousStart,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String previousEnd,
                String start,
                String end,
                @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<String> startOffsets) {
            private static MovedEntry from(TripRangeImpactDetails.DayMapping.EntryMapping entry) {
                var before = entry.before();
                var after = entry.after();
                return new MovedEntry(entry.entryId(), entry.name(), before.zone(), before.start().toString(),
                        before.end().toString(), after == null ? null : after.start().toString(),
                        after == null ? null : after.end().toString(), entry.startOffsets());
            }
        }
    }

    public static TripRangeImpactResponse from(TripRangeImpactDetails details) {
        return new TripRangeImpactResponse(details.currentFromDate(), details.currentToDate(), details.intent(),
                details.intentRequired(),
                details.movedDays().stream().map(day -> new MovedDay(day.fromDate(), day.toDate(), day.note(),
                        day.entries().stream().map(MovedDay.MovedEntry::from).toList())).toList(),
                details.blockers().stream().map(blocker -> new Blocker(blocker.date(), blocker.kind(), blocker.content(),
                        blocker.clock(), blocker.timeZone())).toList(),
                details.confirmation());
    }
}
