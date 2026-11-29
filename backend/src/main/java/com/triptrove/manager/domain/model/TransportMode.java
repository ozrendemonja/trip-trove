package com.triptrove.manager.domain.model;

public enum TransportMode {
    METRO, BUS, TRAM, TRAIN, CAR, BOAT, FLIGHT;

    public boolean permitsDestinationZone() {
        return this != METRO && this != TRAM;
    }
}
