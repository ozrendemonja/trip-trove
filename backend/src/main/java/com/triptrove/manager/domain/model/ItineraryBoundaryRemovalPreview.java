package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;

import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

public record ItineraryBoundaryRemovalPreview(String approval, List<Transfer> transfers) {
    public record Transfer(long alternativeId, Direction direction, ItineraryBoundaryTransfer transfer) {
    }

    public static List<Transfer> forPath(long id, ItineraryBoundaryTransfer incoming, ItineraryBoundaryTransfer outgoing) {
        return Stream.of(new Transfer(id, Direction.INCOMING, incoming), new Transfer(id, Direction.OUTGOING, outgoing))
                .filter(item -> item.transfer() != null).toList();
    }

    public static List<Transfer> forPath(ItineraryAlternative alternative) {
        return alternative == null ? List.of()
                : forPath(alternative.getId(), alternative.getIncomingTransfer(), alternative.getOutgoingTransfer());
    }

    public static List<Transfer> lostBetween(List<ItineraryTimingEditSummary> original, List<ItineraryTimingEditSummary> retained) {
        var retainedIds = retained.stream().map(ItineraryTimingEditSummary::alternativeId)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        return original.stream().map(ItineraryTimingEditSummary::alternative).filter(Objects::nonNull)
                .filter(path -> !retainedIds.contains(path.getId())).distinct().flatMap(path -> forPath(path).stream()).toList();
    }

    public static String approvalFor(List<Transfer> transfers) {
        return transfers.isEmpty() ? null : ItineraryZonePreview.fingerprint("alternative-boundary-removal", transfers);
    }

    public static void requireApproval(List<Transfer> boundaries, String approval,
                                       List<ItineraryTransferRemovalSummary> disconnected) {
        var expected = approvalFor(boundaries);
        if (!Objects.equals(approval, expected)) {
            throw new BaseApiException("Boundary transfer removal approval does not match the change", RESOURCE_HAS_DEPENDENCIES,
                    ItineraryDependency.TRANSFERS_TO_REMOVE, disconnected.toArray(ItineraryTransferRemovalSummary[]::new),
                    new ItineraryBoundaryRemovalPreview(expected, boundaries));
        }
    }
}
