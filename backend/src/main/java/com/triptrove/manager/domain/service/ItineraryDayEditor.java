package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.ITINERARY_DAY_NOT_IN_TRIP;
import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;

@Service
@RequiredArgsConstructor
public class ItineraryDayEditor {
    private final ItineraryRepo itineraries;
    private final ItineraryEntryRepo entries;

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public void move(long tripId, LocalDate from, LocalDate to, Map<Long, String> startOffsets,
                     String confirmation, boolean reviewOnly) {
        if (from.equals(to)) {
            throw invalidMove();
        }
        var days = itineraries.findDaysByTripIdAndDateIn(tripId, List.of(from, to));
        var source = days.stream().filter(day -> day.getDate().equals(from)).findFirst()
                .orElseThrow(() -> new BaseApiException("Missing source day", ITINERARY_DAY_NOT_IN_TRIP, from));
        var target = days.stream().filter(day -> day.getDate().equals(to)).findFirst()
                .orElseThrow(() -> new BaseApiException("Missing target day", ITINERARY_DAY_NOT_IN_TRIP, to));
        var route = entries.findTimingEditSummariesByTripId(tripId);
        if (source.getNote() == null && route.stream().noneMatch(row -> row.timing().date().equals(from))) {
            throw invalidMove();
        }
        var swap = target.getNote() != null || route.stream().anyMatch(row -> row.timing().date().equals(to));
        var plan = new ItineraryDayMovePlanner(from, to, startOffsets, route);
        try {
            plan.map();
        } catch (BaseApiException blocker) {
            if (plan.hasUnresolvedChoices()) {
                throw reviewRequired(plan.details(swap, false));
            }
            var context = new ArrayList<>(blocker.getContext());
            context.add(plan.details(swap, true));
            throw new BaseApiException("The requested day move is blocked", blocker.getErrorCode(), context.toArray());
        }
        var preview = plan.details(swap, false);
        if (plan.hasUnresolvedChoices()) {
            throw reviewRequired(preview);
        }
        if (reviewOnly || plan.requiresConfirmation() || confirmation != null) {
            var baseline = new ArrayList<Object>(List.of(tripId, from, to,
                    Objects.toString(source.getNote(), ""), Objects.toString(target.getNote(), "")));
            baseline.addAll(plan.reviewBaseline());
            var reviewed = preview.confirmable(baseline);
            if (reviewOnly || !reviewed.confirmation().equals(confirmation)) {
                throw reviewRequired(reviewed);
            }
        }
        plan.apply();
        source.swapNoteWith(target);
        itineraries.markDayContentsMoved(tripId);
    }

    private static BaseApiException reviewRequired(ItineraryDayMoveDetails preview) {
        return new BaseApiException("The day move needs a current confirmation",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_REVIEW_REQUIRED, preview);
    }

    private static BaseApiException invalidMove() {
        return new BaseApiException("A day move requires contents and two different dates",
                RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_INVALID_DATES);
    }
}
