package com.triptrove.manager;

import com.triptrove.manager.application.dto.OpeningPeriodDTO;
import com.triptrove.manager.application.dto.UpdateTripAttractionWorkingHoursRequest;
import com.triptrove.manager.application.dto.WorkingDayDTO;
import com.triptrove.manager.application.dto.WorkingHoursDTO;
import com.triptrove.manager.application.dto.WorkingHoursSeasonDTO;
import com.triptrove.manager.domain.model.OpeningPeriod;
import com.triptrove.manager.domain.model.WorkingDay;
import com.triptrove.manager.domain.model.WorkingHours;
import tools.jackson.databind.json.JsonMapper;

import java.time.DayOfWeek;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static java.time.DayOfWeek.*;

final class WorkingHoursFixtures {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private WorkingHoursFixtures() {}

    static WorkingHours daily(String opens, String closes) {
        var day = new WorkingDay(null, List.of(new OpeningPeriod(opens, closes, null, null)));
        var week = new EnumMap<DayOfWeek, WorkingDay>(DayOfWeek.class);
        for (var weekday : DayOfWeek.values()) {
            week.put(weekday, day);
        }
        return new WorkingHours(week, null, Map.of());
    }

    static WorkingHoursDTO nightMuseum() {
        var closed = new WorkingDayDTO("CLOSED", null);
        var season = new WorkingHoursSeasonDTO("2027-06-24", "2027-07-06", "2027-07-01",
                Map.of(MONDAY, open(new OpeningPeriodDTO("10:00", "18:00", null, "17:00"))));
        return new WorkingHoursDTO(Map.of(
                MONDAY, closed,
                TUESDAY, open(new OpeningPeriodDTO("09:00", "12:00", null, "11:30"),
                        new OpeningPeriodDTO("14:00", "18:00", null, "17:00")),
                WEDNESDAY, new WorkingDayDTO("UNKNOWN", null),
                THURSDAY, open(new OpeningPeriodDTO("09:00", "18:00", null, null)),
                FRIDAY, open(new OpeningPeriodDTO("20:00", "02:00", null, "01:00")),
                SATURDAY, closed,
                SUNDAY, open(new OpeningPeriodDTO(null, null, "00-24", null))),
                season, Map.of("2027-07-02", closed));
    }

    static UpdateTripAttractionWorkingHoursRequest dailyRequest(String opens, String closes) {
        return new UpdateTripAttractionWorkingHoursRequest(WorkingHoursDTO.from(daily(opens, closes)));
    }

    static String json(WorkingHours calendar) {
        return MAPPER.writeValueAsString(calendar);
    }

    private static WorkingDayDTO open(OpeningPeriodDTO... periods) {
        return new WorkingDayDTO(null, List.of(periods));
    }
}
