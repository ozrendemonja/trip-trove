package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.triptrove.manager.domain.model.WorkingDay;
import com.triptrove.manager.domain.model.WorkingHours;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;

@Schema(description = "The complete saved calendar of openings starting on local weekdays or dates.")
public record WorkingHoursDTO(
        @JsonProperty(required = true)
        @Schema(minProperties = 7, maxProperties = 7,
                requiredProperties = {"MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"},
                description = "All seven uppercase weekdays, including days that are closed or unknown.")
        Map<DayOfWeek, WorkingDayDTO> week,
        @JsonProperty(required = true)
        @JsonInclude(JsonInclude.Include.ALWAYS)
        @Schema(types = {"object", "null"}, schemaResolution = Schema.SchemaResolution.INLINE,
                description = "One seasonal change or explicit null.")
        WorkingHoursSeasonDTO season,
        @JsonProperty(required = true)
        @Schema(description = "Replacements keyed by local YYYY-MM-DD date, including dates outside the trip.")
        Map<String, WorkingDayDTO> exceptions) {
    private static final Pattern LOCAL_DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

    @JsonIgnore
    @Schema(hidden = true)
    @AssertTrue(message = "Provide a complete working hours calendar with valid day rules, clocks, admission times and dates")
    public boolean isValidCalendar() {
        try {
            toDomain();
            return true;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    public WorkingHours toDomain() {
        return new WorkingHours(toDayRules(week, day -> day),
                season == null ? null : season.toDomain(), toDayRules(exceptions, WorkingHoursDTO::parseDate));
    }

    public static WorkingHoursDTO from(WorkingHours hours) {
        return hours == null ? null : new WorkingHoursDTO(fromDayRules(hours.week(), day -> day),
                WorkingHoursSeasonDTO.from(hours.season()), fromDayRules(hours.exceptions(), LocalDate::toString));
    }

    static <K, T> Map<T, WorkingDay> toDayRules(Map<K, WorkingDayDTO> rules, Function<K, T> key) {
        if (rules == null) {
            throw new IllegalArgumentException("Expected a map of working day rules");
        }
        var days = new LinkedHashMap<T, WorkingDay>();
        rules.forEach((date, rule) -> days.put(key.apply(date), rule == null ? null : rule.toDomain()));
        return days;
    }

    static <K, T> Map<T, WorkingDayDTO> fromDayRules(Map<K, WorkingDay> rules, Function<K, T> key) {
        var days = new LinkedHashMap<T, WorkingDayDTO>();
        rules.forEach((date, rule) -> days.put(key.apply(date), WorkingDayDTO.from(rule)));
        return days;
    }

    static LocalDate parseDate(String value) {
        if (value == null || !LOCAL_DATE.matcher(value).matches()) {
            throw new IllegalArgumentException("Expected a local date (YYYY-MM-DD)");
        }
        try {
            return LocalDate.parse(value);
        } catch (DateTimeParseException exception) {
            throw new IllegalArgumentException("Invalid local date: " + value, exception);
        }
    }
}
