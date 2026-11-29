package com.triptrove.manager.domain.model;

public enum TransferMode {
    WALKING, METRO, BUS, TRAM, TRAIN, CAR, BOAT, FLIGHT;

    public boolean permitsDestinationZone() {
        return this != WALKING && TransportMode.valueOf(name()).permitsDestinationZone();
    }
}
