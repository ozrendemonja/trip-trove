package com.triptrove.manager.application.dto;

import com.triptrove.manager.domain.model.TripRangeChange;
import com.triptrove.manager.domain.model.TripRangeChange.Occurrence;
import com.triptrove.manager.domain.model.TripRangeIntent;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDate;
import java.time.Month;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;

public record UpdateTripRangeRequest(@NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                                     LocalDate fromDate,
                                     @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                                     LocalDate toDate,
                                     TripRangeIntent intent,
                                     @Schema(description = "Entry IDs whose first occurrence was chosen on the mapped date")
                                     List<@NotNull @Positive Long> firstOccurrences,
                                     @Schema(description = "Entry IDs whose second occurrence was chosen on the mapped date")
                                     List<@NotNull @Positive Long> secondOccurrences,
                                     @Parameter(hidden = true)
                                     @Schema(description = "The confirmation from the reviewed impact, used when saving")
                                     @Pattern(regexp = "[0-9a-f]{64}") String confirmation) {
    private static final LocalDate MIN_DATE = LocalDate.of(1960, Month.JANUARY, 1);

    public UpdateTripRangeRequest(LocalDate fromDate, LocalDate toDate) {
        this(fromDate, toDate, null, null, null, null);
    }

    @AssertTrue(message = "fromDate must be on or before toDate")
    public boolean isFromDateNotAfterToDate() {
        // Let @NotNull handle nulls; avoid double-reporting
        if (fromDate == null || toDate == null) return true;
        return !fromDate.isAfter(toDate);
    }

    @AssertTrue(message = "Dates must not be before 1960-01-01")
    public boolean isDatesNotBefore1960() {
        if (fromDate != null && fromDate.isBefore(MIN_DATE)) return false;
        if (toDate != null && toDate.isBefore(MIN_DATE)) return false;
        return true;
    }

    @Schema(hidden = true)
    @AssertTrue(message = "Choose only one occurrence per entry")
    public boolean isOccurrenceChoiceUnique() {
        return firstOccurrences == null || secondOccurrences == null
                || Collections.disjoint(firstOccurrences, secondOccurrences);
    }

    public TripRangeChange toChange() {
        var choices = new HashMap<Long, Occurrence>();
        if (firstOccurrences != null) {
            firstOccurrences.forEach(entryId -> choices.put(entryId, Occurrence.FIRST));
        }
        if (secondOccurrences != null) {
            secondOccurrences.forEach(entryId -> choices.put(entryId, Occurrence.SECOND));
        }
        return new TripRangeChange(fromDate, toDate, intent, choices, confirmation);
    }
}
