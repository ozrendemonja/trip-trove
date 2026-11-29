package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.TransportMode;
import com.triptrove.manager.domain.model.TransportRoute;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record TransportRouteDTO(
        @NotNull TransportMode mode,
        @NotBlank @Size(max = 255) String origin,
        @NotBlank @Size(max = 255) String destination,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        @Schema(description = "Explicit named arrival zone for a positive bus, train, car, boat or flight journey.")
        @Size(min = 1, max = 255) String destinationZone) {
    public TransportRouteDTO(TransportMode mode, String origin, String destination) {
        this(mode, origin, destination, null);
    }

    TransportRoute toRoute() {
        return new TransportRoute(mode, origin, destination);
    }

    static TransportRouteDTO from(TransportRoute route, String destinationZone) {
        return new TransportRouteDTO(route.mode(), route.origin(), route.destination(), destinationZone);
    }
}
