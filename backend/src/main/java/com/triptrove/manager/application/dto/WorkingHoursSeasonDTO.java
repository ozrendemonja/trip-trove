package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.triptrove.manager.domain.model.WorkingHoursSeason;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.DayOfWeek;
import java.util.Map;

@Schema(description = "One non-recurring change to the named weekdays, within an inclusive confirmed date range.")
public record WorkingHoursSeasonDTO(
        @JsonProperty(required = true) @Schema(format = "date") String coveredFrom,
        @JsonProperty(required = true) @Schema(format = "date") String coveredThrough,
        @JsonProperty(required = true) @Schema(format = "date") String effectiveFrom,
        @JsonProperty(required = true)
        @Schema(minProperties = 1, maxProperties = 7, description = "Only changed weekdays, keyed by uppercase weekday name.")
        Map<DayOfWeek, WorkingDayDTO> weekdays) {
    WorkingHoursSeason toDomain() {
        return new WorkingHoursSeason(WorkingHoursDTO.parseDate(coveredFrom), WorkingHoursDTO.parseDate(coveredThrough),
                WorkingHoursDTO.parseDate(effectiveFrom), WorkingHoursDTO.toDayRules(weekdays, day -> day));
    }

    static WorkingHoursSeasonDTO from(WorkingHoursSeason season) {
        return season == null ? null : new WorkingHoursSeasonDTO(season.coveredFrom().toString(),
                season.coveredThrough().toString(), season.effectiveFrom().toString(),
                WorkingHoursDTO.fromDayRules(season.weekdays(), day -> day));
    }
}
