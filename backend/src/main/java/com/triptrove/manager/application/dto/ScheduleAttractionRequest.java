package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.AttractionToSchedule;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public record ScheduleAttractionRequest(
        @NotNull @Positive Long attractionId,
        @NotNull LocalDate date,
        @Pattern(regexp = LOCAL_CLOCK_PATTERN)
        @Schema(description = "The chosen local start clock.", example = "09:00") String startTime,
        @Size(max = 255) String timeZone,
        @Schema(description = "Optional correction when the trip attraction has no visit duration. Omit otherwise.")
        @JsonInclude(JsonInclude.Include.NON_NULL)
        @JsonDeserialize(using = VisitDurationCorrectionDeserializer.class)
        @Valid VisitDurationDTO visitDuration,
        @Size(max = 9) @Schema(description = "Offset of an unchanged gap suggestion in a repeated hour.") String startOffset,
        List<@NotNull @Valid ItineraryTransferDTO> transfersToRemove,
        @Positive @Schema(description = "Existing alternative in the trip; omit for the main path.")
        Long alternativeId) {
    static final String LOCAL_CLOCK_PATTERN = "(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?";

    public ScheduleAttractionRequest(Long attractionId, LocalDate date, String startTime, String timeZone,
                                     VisitDurationDTO visitDuration) {
        this(attractionId, date, startTime, timeZone, visitDuration, null, null);
    }

    public ScheduleAttractionRequest(Long attractionId, LocalDate date, String startTime, String timeZone,
                                     VisitDurationDTO visitDuration, String startOffset) {
        this(attractionId, date, startTime, timeZone, visitDuration, startOffset, null);
    }

    public ScheduleAttractionRequest(Long attractionId, LocalDate date, String startTime, String timeZone,
                                     VisitDurationDTO visitDuration, String startOffset,
                                     List<ItineraryTransferDTO> transfersToRemove) {
        this(attractionId, date, startTime, timeZone, visitDuration, startOffset, transfersToRemove, null);
    }

    public AttractionToSchedule toSchedulingInput() {
        return new AttractionToSchedule(attractionId, startTime == null ? null : LocalTime.parse(startTime),
                timeZone, visitDuration == null ? null : visitDuration.toDomain(), startOffset,
                ItineraryTransferDTO.toSummaries(transfersToRemove), alternativeId);
    }
}
