package com.triptrove.manager.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.util.List;

@Embeddable
public record ItineraryTransferLink(@Column(name = "transfer_to_entry_id") Long toEntryId,
                                    @Column(name = "transfer_note", length = 512) String note,
                                    @Column(name = "transfer_destination_zone") String destinationZone) {
    public ItineraryTransfer withSteps(List<ItineraryTransferStep> steps) {
        return new ItineraryTransfer(toEntryId, steps, note, destinationZone);
    }
}
