package com.triptrove.manager.domain.repo;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;

@Embeddable
public record ItineraryTransferStepId(@Column(name = "from_entry_id") long fromEntryId,
                                      @Column(name = "position") int position) implements Serializable {
}
