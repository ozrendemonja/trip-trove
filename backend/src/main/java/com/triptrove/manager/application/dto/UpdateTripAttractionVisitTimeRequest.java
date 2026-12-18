package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.triptrove.manager.domain.model.VisitDuration;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;

public record UpdateTripAttractionVisitTimeRequest(
        @JsonProperty(value = "visitDuration", required = true)
        @JsonInclude(JsonInclude.Include.ALWAYS)
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"object", "null"},
                schemaResolution = Schema.SchemaResolution.INLINE,
                description = "Inclusive whole-minute bounds (minMinutes <= maxMinutes) or explicit null to remove the estimate.")
        @Valid VisitDurationDTO visitDuration) {
    public VisitDuration toDomain() {
        return visitDuration == null ? null : visitDuration.toDomain();
    }
}
