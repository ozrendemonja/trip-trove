package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.TransportMode;
import com.triptrove.manager.domain.model.TransportRoute;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record TransportRouteDTO(
        @NotNull TransportMode mode,
        @NotBlank @Size(max = 255) String origin,
        @NotBlank @Size(max = 255) String destination) {
    TransportRoute toRoute() {
        return new TransportRoute(mode, origin, destination);
    }

    static TransportRouteDTO from(TransportRoute route) {
        return new TransportRouteDTO(route.mode(), route.origin(), route.destination());
    }
}
