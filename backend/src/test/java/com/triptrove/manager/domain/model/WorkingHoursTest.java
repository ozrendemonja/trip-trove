package com.triptrove.manager.domain.model;

import org.junit.jupiter.api.Test;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static java.time.DayOfWeek.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class WorkingHoursTest {
    private static final WorkingDay CLOSED = new WorkingDay(WorkingDay.State.CLOSED, null);
    private static final WorkingDay UNKNOWN = new WorkingDay(WorkingDay.State.UNKNOWN, null);

    @Test
    void keepsPeriodSpecificCutoffsSeasonAndExceptionsAsSeparateRules() {
        var morning = new OpeningPeriod("09:00", "12:00", null, "11:30");
        var afternoon = new OpeningPeriod("14:00", "18:00", null, "17:00");
        var overnight = new OpeningPeriod("20:00", "02:00", null, "01:00");
        var usualMonday = new WorkingDay(null, List.of(morning));
        var seasonalMonday = new WorkingDay(null, List.of(new OpeningPeriod("10:00", "18:00", null, "17:00")));
        var exceptionDate = LocalDate.of(2027, 6, 23);
        var season = new WorkingHoursSeason(LocalDate.of(2027, 6, 24), LocalDate.of(2027, 7, 6),
                LocalDate.of(2027, 7, 1), Map.of(MONDAY, seasonalMonday));
        var hours = new WorkingHours(Map.of(
                MONDAY, usualMonday, TUESDAY, new WorkingDay(null, List.of(afternoon, morning, morning)),
                WEDNESDAY, UNKNOWN, THURSDAY, CLOSED, FRIDAY, new WorkingDay(null, List.of(overnight)),
                SATURDAY, CLOSED, SUNDAY, new WorkingDay(null, List.of(new OpeningPeriod(null, null, "00-24", null)))),
                season, Map.of(exceptionDate, CLOSED));

        assertThat(hours.week().get(TUESDAY).periods()).containsExactly(morning, afternoon);
        assertThat(hours.week().get(MONDAY)).isEqualTo(usualMonday);
        assertThat(hours.week().get(FRIDAY).periods()).containsExactly(overnight);
        assertThat(hours.season().weekdays()).containsExactlyEntriesOf(Map.of(MONDAY, seasonalMonday));
        assertThat(hours.exceptions()).containsExactlyEntriesOf(Map.of(exceptionDate, CLOSED));
    }

    @Test
    void rejectsIncompleteWeeksAndContradictoryDays() {
        var week = new EnumMap<DayOfWeek, WorkingDay>(DayOfWeek.class);
        week.put(MONDAY, CLOSED);
        assertThatIllegalArgumentException().isThrownBy(() -> new WorkingHours(week, null, Map.of()));
        assertThatIllegalArgumentException().isThrownBy(() ->
                new WorkingDay(WorkingDay.State.UNKNOWN, List.of(new OpeningPeriod(null, null, "00-24", null))));
        assertThatIllegalArgumentException().isThrownBy(() -> new WorkingDay(null, List.of()));
    }

    @Test
    void rejectsReversedOrIncompleteSeasonRules() {
        var first = LocalDate.of(2027, 6, 24);
        var last = LocalDate.of(2027, 7, 6);
        assertThatIllegalArgumentException().isThrownBy(() ->
                new WorkingHoursSeason(last, first, last, Map.of(FRIDAY, CLOSED)));
        assertThatIllegalArgumentException().isThrownBy(() ->
                new WorkingHoursSeason(first, last, null, Map.of(FRIDAY, CLOSED)));
        assertThatIllegalArgumentException().isThrownBy(() ->
                new WorkingHoursSeason(first, last, last, Map.of()));
    }

}
