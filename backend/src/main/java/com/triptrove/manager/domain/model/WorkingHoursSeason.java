package com.triptrove.manager.domain.model;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.Map;

public record WorkingHoursSeason(LocalDate coveredFrom, LocalDate coveredThrough, LocalDate effectiveFrom,
                                 Map<DayOfWeek, WorkingDay> weekdays) {
    public WorkingHoursSeason {
        WorkingHours.requireCalendarDate(coveredFrom);
        WorkingHours.requireCalendarDate(coveredThrough);
        WorkingHours.requireCalendarDate(effectiveFrom);
        if (coveredThrough.isBefore(coveredFrom) || weekdays == null || weekdays.isEmpty()) {
            throw new IllegalArgumentException("A season needs a valid confirmed range and changed weekdays");
        }
        weekdays = WorkingHours.copyWeekdays(weekdays);
    }
}
