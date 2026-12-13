package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.Attraction;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateAttractionDetailRequest(@NotBlank(message = "Attraction name may not be null or empty")
                                            @Size(max = Attraction.NAME_MAX_LENGTH, message = "Attraction name may not be longer then {max}")
                                            String attractionName,
                                            Long mainAttractionId
) {
}
