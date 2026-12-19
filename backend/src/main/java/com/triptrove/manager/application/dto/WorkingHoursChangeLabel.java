package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.OpeningPeriod;
import com.triptrove.manager.domain.model.WatchedSourceChangeSummary.WatchedValue;
import com.triptrove.manager.domain.model.WorkingDay;
import com.triptrove.manager.domain.model.WorkingHours;
import tools.jackson.databind.json.JsonMapper;

import java.time.DayOfWeek;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

final class WorkingHoursChangeLabel {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private WorkingHoursChangeLabel() {}

    static String fromWatchedValue(WatchedValue value) {
        if (value.canonical() == null) return value.historicalWording();
        var calendar = MAPPER.readValue(value.canonical(), WorkingHours.class);
        var parts = new ArrayList<String>();
        var monday = calendar.week().get(DayOfWeek.MONDAY);
        parts.add(calendar.week().values().stream().allMatch(monday::equals) ? day(monday) : weekdays(calendar.week()));
        var season = calendar.season();
        if (season != null) {
            parts.add("Season from %s (confirmed %s to %s): %s".formatted(season.effectiveFrom(),
                    season.coveredFrom(), season.coveredThrough(), weekdays(season.weekdays())));
        }
        calendar.exceptions().forEach((date, rule) -> parts.add(date + " " + day(rule)));
        return String.join("; ", parts);
    }

    private static String weekdays(Map<DayOfWeek, WorkingDay> week) {
        return week.entrySet().stream()
                .map(entry -> entry.getKey().getDisplayName(TextStyle.SHORT, Locale.ENGLISH) + " " + day(entry.getValue()))
                .collect(Collectors.joining(", "));
    }

    private static String day(WorkingDay day) {
        if (day.state() != null) {
            return switch (day.state()) {
                case CLOSED -> "Closed";
                case UNKNOWN -> "Unknown";
            };
        }
        return day.periods().stream().map(WorkingHoursChangeLabel::period).collect(Collectors.joining(", "));
    }

    private static String period(OpeningPeriod period) {
        var hours = period.span() == null ? period.opens() + "-" + period.closes() : "Open 24 hours";
        return period.lastAdmission() == null ? hours : hours + " (last admission " + period.lastAdmission() + ")";
    }
}
