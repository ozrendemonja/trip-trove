package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.Embedded;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

@Embeddable
public record ItineraryTypedItem(
        @Column(name = "item_kind", length = 32) @Enumerated(EnumType.STRING) ItineraryItemKind kind,
        @Column(name = "item_name") String name,
        @Column(name = "item_note", length = 512) String note,
        @Embedded TransportRoute transport) {
    public ItineraryTypedItem(ItineraryItemKind kind, String name, String note) {
        this(kind, name, note, null);
    }

    public ItineraryTypedItem {
        if (kind == null) {
            throw new IllegalArgumentException("A typed item requires a kind");
        }
        if (kind.isStayEndpoint()) {
            if (name != null || transport != null) {
                throw new IllegalArgumentException("A stay endpoint has neither its own name nor a transport route");
            }
        } else if (kind == ItineraryItemKind.TRANSPORT) {
            if (transport == null || name != null) {
                throw new IllegalArgumentException("A transport item needs a route instead of a separate name");
            }
        } else {
            if (transport != null || name == null || name.isBlank() || name.length() > 255) {
                throw new IllegalArgumentException("A named item needs a kind and a name of at most 255 characters");
            }
            name = name.strip();
        }
        if (note != null && note.length() > 512) {
            throw new IllegalArgumentException("An entry note must not exceed 512 characters");
        }
        if ("".equals(note)) {
            note = null;
        }
    }

    public String displayName() {
        return transport == null ? name : transport.displayName();
    }
}
