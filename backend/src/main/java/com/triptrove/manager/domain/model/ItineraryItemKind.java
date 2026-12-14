package com.triptrove.manager.domain.model;

public enum ItineraryItemKind {
    MEAL, OTHER, TRANSPORT, CHECK_IN, CHECK_OUT;

    public boolean isStayEndpoint() {
        return this == CHECK_IN || this == CHECK_OUT;
    }
}
