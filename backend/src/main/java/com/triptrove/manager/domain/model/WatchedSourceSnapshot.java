package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.WatchedSourceChangeSummary.Field;
import com.triptrove.manager.domain.model.WatchedSourceChangeSummary.WatchedValue;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;

public record WatchedSourceSnapshot(Map<Field, String> values, Map<Field, String> labels, Map<Field, Long> versions) {
    public List<WatchedSourceChangeSummary> changesFrom(WatchedSourceSnapshot baseline) {
        return Arrays.stream(Field.values())
                .filter(field -> !Objects.equals(baseline.versions.get(field), versions.get(field)))
                .map(field -> {
                    var previous = baseline.watched(field);
                    var current = watched(field);
                    return new WatchedSourceChangeSummary(field, previous, current, previous.sameFactAs(current));
                })
                .toList();
    }

    private WatchedValue watched(Field field) {
        var canonical = values.get(field);
        return new WatchedValue(canonical, labels.getOrDefault(field, canonical));
    }
}
