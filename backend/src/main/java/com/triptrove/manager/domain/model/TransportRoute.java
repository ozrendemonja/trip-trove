package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

@Embeddable
public record TransportRoute(
        @Column(name = "transport_mode", length = 32) @Enumerated(EnumType.STRING) TransportMode mode,
        @Column(name = "transport_origin") String origin,
        @Column(name = "transport_destination") String destination) {
    public TransportRoute {
        if (mode == null || !validName(origin) || !validName(destination)) {
            throw new IllegalArgumentException("A transport route needs a mode and two names of at most 255 characters");
        }
        origin = origin.strip();
        destination = destination.strip();
    }

    private static boolean validName(String name) {
        return name != null && !name.isBlank() && name.length() <= 255;
    }

    public String displayName() {
        return origin + " \u2192 " + destination;
    }
}
