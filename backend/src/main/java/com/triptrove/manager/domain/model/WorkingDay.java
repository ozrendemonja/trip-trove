package com.triptrove.manager.domain.model;

import java.util.Comparator;
import java.util.List;
import java.util.Objects;

public record WorkingDay(State state, List<OpeningPeriod> periods) {
    public enum State { CLOSED, UNKNOWN }

    private static final Comparator<String> OPTIONAL_CLOCK = Comparator.nullsFirst(Comparator.naturalOrder());

    public WorkingDay {
        if (state != null) {
            if (periods != null) {
                throw new IllegalArgumentException("A closed or unknown day cannot also have opening periods");
            }
        } else {
            if (periods == null || periods.isEmpty() || periods.stream().anyMatch(Objects::isNull)) {
                throw new IllegalArgumentException("An open day must have at least one valid opening period");
            }
            periods = periods.stream().distinct()
                    .sorted(Comparator.comparing(OpeningPeriod::opens, OPTIONAL_CLOCK)
                            .thenComparing(OpeningPeriod::closes, OPTIONAL_CLOCK)
                            .thenComparing(OpeningPeriod::lastAdmission, OPTIONAL_CLOCK))
                    .toList();
        }
    }
}
