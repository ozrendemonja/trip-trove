package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryTransferStep;
import com.triptrove.manager.domain.model.TransferMode;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

public record ItineraryTransferReadRow<T>(T row, Long fromEntryId, Integer position, TransferMode mode,
                                          Integer minutes, BigDecimal distanceKm) {
    static <T> List<T> distinctEntries(List<ItineraryTransferReadRow<T>> rows, Function<T, Long> entryId) {
        var seen = new HashSet<Long>();
        return rows.stream().map(ItineraryTransferReadRow::row).filter(row -> {
            var id = entryId.apply(row);
            return id == null || seen.add(id);
        }).toList();
    }

    static Map<Long, List<ItineraryTransferStep>> stepsByDeparture(List<? extends ItineraryTransferReadRow<?>> rows) {
        var steps = new HashMap<Long, TreeMap<Integer, ItineraryTransferStep>>();
        for (var row : rows) {
            if (row.fromEntryId() != null) {
                steps.computeIfAbsent(row.fromEntryId(), ignored -> new TreeMap<>())
                        .computeIfAbsent(row.position(), ignored ->
                                new ItineraryTransferStep(row.mode(), row.minutes(), row.distanceKm()));
            }
        }
        return steps.entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey, item -> List.copyOf(item.getValue().values())));
    }
}
