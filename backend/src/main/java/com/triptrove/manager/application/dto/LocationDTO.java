package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.Location;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record LocationDTO(
        @NotNull
        @Min(value = -LATITUDE_LIMIT, message = LATITUDE_RANGE)
        @Max(value = LATITUDE_LIMIT, message = LATITUDE_RANGE)
        Double latitude,
        @NotNull
        @Min(value = -LONGITUDE_LIMIT, message = LONGITUDE_RANGE)
        @Max(value = LONGITUDE_LIMIT, message = LONGITUDE_RANGE)
        Double longitude) {
    private static final int LATITUDE_LIMIT = 90;
    private static final int LONGITUDE_LIMIT = 180;
    private static final String LATITUDE_RANGE =
            "Latitude must be between -" + LATITUDE_LIMIT + " and " + LATITUDE_LIMIT + " to be valid";
    private static final String LONGITUDE_RANGE =
            "Longitude must be between -" + LONGITUDE_LIMIT + " and " + LONGITUDE_LIMIT + " to be valid";

    public Location toLocation() {
        return new Location(latitude, longitude);
    }
}
