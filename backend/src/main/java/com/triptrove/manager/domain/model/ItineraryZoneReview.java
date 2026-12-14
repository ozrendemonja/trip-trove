package com.triptrove.manager.domain.model;

import java.util.HashMap;
import java.util.Map;

public record ItineraryZoneReview(String approval, Map<Long, String> offsets) {
    public static final String HEADER = "x-itinerary-zone-review";
    public static final ItineraryZoneReview NONE = new ItineraryZoneReview(null, Map.of());
    // Both unsaved endpoints can need their own start choice before either has a database ID.
    public static final long DRAFT_CHECK_IN = -1;
    public static final long DRAFT_CHECK_OUT = -2;

    public static ItineraryZoneReview parse(String header) {
        if (header == null) {
            return NONE;
        }
        var parts = header.split(";", -1);
        var offsets = new HashMap<Long, String>();
        for (int i = 1; i < parts.length; i++) {
            var pair = parts[i].split("=", -1);
            if (pair.length != 2 || !pair[0].matches("\\d{1,18}|-[12]") || !pair[1].matches("Z|[+-]\\d\\d:\\d\\d(:\\d\\d)?")
                    || offsets.putIfAbsent(Long.parseLong(pair[0]), pair[1]) != null) {
                throw new BaseApiException("Invalid itinerary zone review offset",
                        BaseApiException.ErrorCode.ITINERARY_START_OFFSET_NOT_AVAILABLE, parts[i]);
            }
        }
        return new ItineraryZoneReview(parts[0], Map.copyOf(offsets));
    }

    public String offsetFor(Long entryId) {
        return offsets.get(entryId == null ? 0L : entryId);
    }

    public static Long timeChoiceKey(ItineraryEntry entry) {
        var item = entry.getTypedItem();
        if (entry.getId() != null || item == null || !item.kind().isStayEndpoint()) {
            return entry.getId();
        }
        return item.kind() == ItineraryItemKind.CHECK_IN ? DRAFT_CHECK_IN : DRAFT_CHECK_OUT;
    }

    public boolean confirmsPreview() {
        return approval != null && !approval.isEmpty() && !requestsAlternative();
    }

    public boolean requestsAlternative() {
        return "create-alternative".equals(approval);
    }
}
