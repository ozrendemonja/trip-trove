package com.triptrove.manager.domain.model;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class VisitDurationTest {
    @ParameterizedTest
    @CsvSource({"-1,5", "45,30"})
    void rejectsNegativeOrReversedMinuteBounds(int minimumMinutes, int maximumMinutes) {
        assertThatIllegalArgumentException().isThrownBy(() -> new VisitDuration(minimumMinutes, maximumMinutes));
    }
}
