package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.triptrove.manager.domain.model.WorkingHours;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;

public record UpdateTripAttractionWorkingHoursRequest(
        @JsonProperty(required = true)
        @JsonInclude(JsonInclude.Include.ALWAYS)
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"object", "null"},
                schemaResolution = Schema.SchemaResolution.INLINE,
                description = "The complete calendar (week, season and every date exception), or explicit null to remove it.")
        @Valid WorkingHoursDTO workingHours) {
    public WorkingHours toDomain() {
        return workingHours == null ? null : workingHours.toDomain();
    }
}
