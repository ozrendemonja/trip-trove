package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.OpeningPeriod;
import io.swagger.v3.oas.annotations.media.Schema;

@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Use opens and closes, or span 00-24 for the whole local day. Last admission is optional in either form.")
public record OpeningPeriodDTO(
        @Schema(example = "20:00") String opens,
        @Schema(example = "02:00", description = "An earlier clock closes the following day. Midnight at the end of the day is 24:00.") String closes,
        @Schema(allowableValues = "00-24") String span,
        @Schema(example = "01:00", description = "A local clock minute within this opening period.") String lastAdmission) {
    OpeningPeriod toDomain() {
        return new OpeningPeriod(opens, closes, span, lastAdmission);
    }

    static OpeningPeriodDTO from(OpeningPeriod period) {
        return new OpeningPeriodDTO(period.opens(), period.closes(), period.span(), period.lastAdmission());
    }
}
