package com.triptrove.manager.application.dto.error;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.application.dto.ItineraryAlternativePreviewResponse;
import com.triptrove.manager.application.dto.ItineraryBoundaryRemovalResponse;
import com.triptrove.manager.application.dto.ItineraryStayPreviewResponse;
import com.triptrove.manager.application.dto.ItineraryTransferRemovalResponse;
import com.triptrove.manager.application.dto.VisitDurationDTO;
import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryMoveStartChoices;
import com.triptrove.manager.domain.model.ItineraryZonePreview;
import com.triptrove.manager.domain.model.ItineraryZoneStartChoices;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

public record ErrorResponse(ErrorCodeResponse errorCode, String errorMessage,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Inputs needed to schedule an attraction or add an itinerary item or stay.")
                            MissingInputs schedulingInputs,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "UTC offsets that both fit a position when a moved entry's clock repeats.")
                            ItineraryMoveStartChoices moveStartChoices,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Current transfers the requested action would disconnect.")
                            List<ItineraryTransferRemovalResponse> transfersToRemove,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Longest shorter meal length at the requested position; zero means no positive length fits.")
                            Integer maximumPlannedMinutes,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Complete timing changes to review before confirming a journey zone edit.")
                            ItineraryZonePreview zonePreview,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Valid route positions or UTC offsets when a local start has more than one interpretation.")
                            ItineraryZoneStartChoices zoneStartChoices,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Consequences to confirm before saving a linked stay change.")
                            ItineraryStayPreviewResponse stayPreview,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "New alternative and transfer removals to approve together.")
                            ItineraryAlternativePreviewResponse alternativePreview,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Alternative boundary transfers to review before removing the last member.")
                            ItineraryBoundaryRemovalResponse boundaryRemoval,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Clock choices, stay and timing changes, or a blocker for a day move.")
                            ItineraryDayMoveDetails dayMovePreview,
                            @JsonInclude(JsonInclude.Include.NON_NULL)
                            @Schema(description = "Current visit duration when a planned length or member contribution is out of range.")
                            VisitDurationDTO visitDuration) {
    public ErrorResponse(ErrorCodeResponse errorCode, String errorMessage) {
        this(errorCode, errorMessage, null, null, null, null, null, null, null, null, null, null, null);
    }
}
