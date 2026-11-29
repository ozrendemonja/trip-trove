package com.triptrove.manager.domain.model;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

public record ItineraryZonePreview(String approval, String previousInitialZone, String initialZone, List<EntryChange> entries) {
    public record EntryChange(Long entryId, String name, MappedTiming before, MappedTiming after,
                              MappedTransfer beforeTransfer, MappedTransfer afterTransfer) {
        public record MappedTiming(String zone, String start, String end, String destinationZone) {
            public static MappedTiming from(ItineraryTiming timing) {
                return new MappedTiming(timing.zone(), timing.start().toString(), timing.end().toString(),
                        timing.destinationZone());
            }
        }

        public record MappedTransfer(long toEntryId, String zone, String start, String end, String destinationZone,
                                     TransferMode mode, int minutes) {
            public static MappedTransfer from(ItineraryTiming timing, ItineraryTransfer transfer) {
                if (transfer == null) {
                    return null;
                }
                var start = timing.end();
                var zone = transfer.destinationZone() == null ? timing.endZone()
                        : ItineraryTiming.requireNamedZone(transfer.destinationZone());
                var end = start.plusMinutes(transfer.minutes()).atZoneSameInstant(zone).toOffsetDateTime();
                return new MappedTransfer(transfer.toEntryId(), timing.endZone().getId(), start.toString(), end.toString(),
                        transfer.destinationZone(), transfer.mode(), transfer.minutes());
            }
        }
    }

    public static void requireApproval(ItineraryZoneReview review, String operation, String previousInitialZone, String initialZone,
                                       List<EntryChange> entries) {
        var approval = fingerprint(operation, previousInitialZone, initialZone, entries);
        if (!Objects.equals(approval, review.approval())) {
            throw new BaseApiException("Itinerary zone changes need review", RESOURCE_HAS_DEPENDENCIES,
                    ItineraryDependency.ZONE_REVIEW_REQUIRED,
                    new ItineraryZonePreview(approval, previousInitialZone, initialZone, entries));
        }
    }

    private static String fingerprint(Object... values) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            for (var value : values) {
                var text = String.valueOf(value);
                digest.update((text.length() + ":").getBytes(StandardCharsets.UTF_8));
                digest.update(text.getBytes(StandardCharsets.UTF_8));
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("Missing SHA-256 support", impossible);
        }
    }
}
