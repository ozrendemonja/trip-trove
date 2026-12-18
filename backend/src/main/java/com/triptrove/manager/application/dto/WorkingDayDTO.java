package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.WorkingDay;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Exactly one of CLOSED, UNKNOWN, or a nonempty list of opening periods.")
public record WorkingDayDTO(
        @Schema(allowableValues = {"CLOSED", "UNKNOWN"}) String state,
        @ArraySchema(minItems = 1) List<OpeningPeriodDTO> periods) {
    WorkingDay toDomain() {
        return new WorkingDay(state == null ? null : WorkingDay.State.valueOf(state),
                periods == null ? null : periods.stream().map(period -> period == null ? null : period.toDomain()).toList());
    }

    static WorkingDayDTO from(WorkingDay day) {
        return new WorkingDayDTO(day.state() == null ? null : day.state().name(),
                day.periods() == null ? null : day.periods().stream().map(OpeningPeriodDTO::from).toList());
    }
}
