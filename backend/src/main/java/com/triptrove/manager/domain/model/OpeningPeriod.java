package com.triptrove.manager.domain.model;

import java.util.regex.Pattern;

public record OpeningPeriod(String opens, String closes, String span, String lastAdmission) {
    private static final String ALL_DAY = "00-24";
    private static final int DAY_MINUTES = 24 * 60;
    private static final Pattern CLOCK = Pattern.compile("(?:[01][0-9]|2[0-3]):[0-5][0-9]");

    public OpeningPeriod {
        int start = 0;
        int end = DAY_MINUTES;
        if (span != null) {
            if (!ALL_DAY.equals(span) || opens != null || closes != null) {
                throw new IllegalArgumentException("An all-day opening must use only span 00-24");
            }
        } else {
            start = clockMinute(opens);
            end = "24:00".equals(closes) ? DAY_MINUTES : clockMinute(closes);
            if (start == end) {
                throw new IllegalArgumentException("An opening period cannot start and end at the same clock");
            }
            if (end < start) {
                if (end == 0) {
                    closes = "24:00";
                }
                end += DAY_MINUTES;
            }
            if (start == 0 && end == DAY_MINUTES) {
                span = ALL_DAY;
                opens = null;
                closes = null;
            }
        }
        if (lastAdmission != null) {
            int cutoff = clockMinute(lastAdmission);
            if (end > DAY_MINUTES && cutoff < start) {
                cutoff += DAY_MINUTES;
            }
            if (cutoff < start || cutoff >= end) {
                throw new IllegalArgumentException("Last admission must be within its opening period");
            }
        }
    }

    private static int clockMinute(String value) {
        if (value == null || !CLOCK.matcher(value).matches()) {
            throw new IllegalArgumentException("Expected a local clock minute (HH:mm)");
        }
        return Integer.parseInt(value, 0, 2, 10) * 60 + Integer.parseInt(value, 3, 5, 10);
    }
}
