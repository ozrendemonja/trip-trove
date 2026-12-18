package com.triptrove.manager.domain.model;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class OpeningPeriodTest {
    @Test
    void overnightAdmissionCanFallOnTheFollowingDay() {
        assertThat(new OpeningPeriod("20:00", "02:00", null, "01:00").lastAdmission()).isEqualTo("01:00");
        assertThat(new OpeningPeriod("20:00", "00:00", null, null))
                .isEqualTo(new OpeningPeriod("20:00", "24:00", null, null));
    }

    @ParameterizedTest
    @CsvSource({
            "09:00, 18:00, , 08:59",
            "09:00, 18:00, , 18:00",
            "20:00, 02:00, , 19:59",
            "20:00, 02:00, , 02:00",
            "09:00, 09:00, , ",
            "00:00, 00:00, , ",
            "24:00, 02:00, , ",
            "9:00, 18:00, , ",
            "09:00, , , ",
            "09:00, 18:00, 00-24, ",
            ", , 24/7, ",
            ", , 00-24, 24:00"
    })
    void rejectsImpossibleOrContradictoryPeriods(String opens, String closes, String span, String lastAdmission) {
        assertThatIllegalArgumentException().isThrownBy(() -> new OpeningPeriod(opens, closes, span, lastAdmission));
    }
}
