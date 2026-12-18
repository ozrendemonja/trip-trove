package com.triptrove.manager.domain.model;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;
import java.util.TreeMap;

public record WorkingHours(Map<DayOfWeek, WorkingDay> week, WorkingHoursSeason season,
                           Map<LocalDate, WorkingDay> exceptions) {
    public WorkingHours {
        if (week == null || week.size() != DayOfWeek.values().length) {
            throw new IllegalArgumentException("Working hours must describe all seven weekdays");
        }
        week = copyWeekdays(week);
        if (exceptions == null) {
            throw new IllegalArgumentException("Working hours must include a map of date exceptions");
        }
        var dates = new TreeMap<LocalDate, WorkingDay>();
        exceptions.forEach((date, rule) -> {
            requireCalendarDate(date);
            if (rule == null) {
                throw new IllegalArgumentException("A date exception must have a day rule");
            }
            dates.put(date, rule);
        });
        exceptions = Collections.unmodifiableMap(dates);
    }

    static Map<DayOfWeek, WorkingDay> copyWeekdays(Map<DayOfWeek, WorkingDay> rules) {
        var days = new EnumMap<DayOfWeek, WorkingDay>(DayOfWeek.class);
        rules.forEach((day, rule) -> {
            if (day == null || rule == null) {
                throw new IllegalArgumentException("Every supplied weekday must have a day rule");
            }
            days.put(day, rule);
        });
        return Collections.unmodifiableMap(days);
    }

    static void requireCalendarDate(LocalDate date) {
        if (date == null || date.getYear() < 1990 || date.getYear() > 2099) {
            throw new IllegalArgumentException("Expected a date in calendar years 1990 through 2099");
        }
    }
}
