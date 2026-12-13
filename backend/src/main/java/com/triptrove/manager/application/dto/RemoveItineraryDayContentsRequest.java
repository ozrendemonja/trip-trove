package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.Attraction;
import com.triptrove.manager.domain.model.ItineraryDay;
import com.triptrove.manager.domain.model.ItineraryDayContentsApproval;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

public record RemoveItineraryDayContentsRequest(@Size(max = ItineraryDay.NOTE_MAX_LENGTH) String dayNote,
        @NotNull Set<@NotNull @Valid EntryToRemove> entriesToRemove,
        @NotNull Set<@NotNull @Positive Long> keptStayEndpointIds,
        @NotNull List<@NotNull @Valid ItineraryTransferDTO> transfersToRemove,
        @NotNull Set<@NotNull @Valid EndingAlternative> endingAlternatives) {

    public record EntryToRemove(@NotNull @Positive Long entryId, @NotNull @Size(max = Attraction.NAME_MAX_LENGTH) String name,
            @Size(max = 512) String note, @NotNull Set<@NotNull @Positive Long> groupedAttractionIds) {
        ItineraryDayContentsApproval.EntryToRemove toEntry() {
            return new ItineraryDayContentsApproval.EntryToRemove(entryId, name, note, groupedAttractionIds);
        }
    }

    public record EndingAlternative(@NotNull @Positive Long alternativeId, @Size(max = 64) String boundaryRemovalApproval) {
        ItineraryDayContentsApproval.EndingAlternative toAlternative() {
            return new ItineraryDayContentsApproval.EndingAlternative(alternativeId, boundaryRemovalApproval);
        }
    }

    public ItineraryDayContentsApproval toApproval() {
        return new ItineraryDayContentsApproval(dayNote,
                entriesToRemove.stream().map(EntryToRemove::toEntry).collect(Collectors.toUnmodifiableSet()),
                keptStayEndpointIds, Set.copyOf(ItineraryTransferDTO.toSummaries(transfersToRemove)),
                endingAlternatives.stream().map(EndingAlternative::toAlternative).collect(Collectors.toUnmodifiableSet()));
    }
}
