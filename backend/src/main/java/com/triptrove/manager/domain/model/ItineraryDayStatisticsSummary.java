package com.triptrove.manager.domain.model;

import com.triptrove.manager.domain.model.ItineraryDetails.AttractionEntrySummary;
import com.triptrove.manager.domain.model.ItineraryDetails.Day;
import com.triptrove.manager.domain.model.ItineraryDetails.EntrySummary;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

public record ItineraryDayStatisticsSummary(long sightseeingMinutes, long walkingMinutes, BigDecimal walkingDistanceKm,
                                             boolean walkingDistanceEstimated, long rideMinutes, long mealMinutes,
                                             long freeMinutes, List<CategoryCount> attractionTypes, List<Meal> meals) {
    private static final BigDecimal WALKING_KM_PER_MINUTE = new BigDecimal("0.075");
    private static final Comparator<ItineraryTiming> TIMELINE_ORDER = Comparator
            .comparing((ItineraryTiming timing) -> timing.start().toInstant())
            .thenComparingInt(ItineraryTiming::plannedMinutes);

    public record CategoryCount(AttractionCategory category, int count) {
    }

    public record Meal(String name, OffsetDateTime start, String hostName) {
    }

    public static Map<LocalDate, ItineraryDayStatisticsSummary> forDays(List<Day> days) {
        var gaps = mainPathGaps(days);
        return days.stream().collect(Collectors.toMap(Day::date,
                day -> summarize(day, gaps.getOrDefault(day.date(), Duration.ZERO).toMinutes())));
    }

    private static ItineraryDayStatisticsSummary summarize(Day day, long freeMinutes) {
        var sights = new ArrayList<ItineraryTiming>();
        var categories = new EnumMap<AttractionCategory, Integer>(AttractionCategory.class);
        var meals = new ArrayList<Meal>();
        var walkingDistance = BigDecimal.ZERO;
        boolean estimated = false;
        long walkingMinutes = 0;
        long rideMinutes = 0;
        long mealMinutes = 0;
        for (var entry : day.entries()) {
            var main = entry.alternativeId() == null;
            var transfer = entry.outgoingTransfer();
            if (main && transfer != null) {
                for (var step : transfer.steps()) {
                    if (step.mode() == TransferMode.WALKING) {
                        walkingMinutes += step.minutes();
                        var distance = step.distanceKm();
                        if (distance == null) {
                            distance = WALKING_KM_PER_MINUTE.multiply(BigDecimal.valueOf(step.minutes()));
                            estimated = true;
                        }
                        walkingDistance = walkingDistance.add(distance);
                    } else {
                        rideMinutes += step.minutes();
                    }
                }
            }
            var timing = entry.timing();
            switch (entry) {
                case AttractionEntrySummary attraction -> {
                    var start = timing.start();
                    countAttraction(attraction.category(), attraction.name(), start, null, categories, meals);
                    for (var member : attraction.groupedAttractions()) {
                        countAttraction(member.category(), member.name(), start, attraction.name(), categories, meals);
                    }
                    // Members share the host's interval; only their category counts are independent.
                    if (attraction.category() == AttractionCategory.EATERY) {
                        mealMinutes += timing.plannedMinutes();
                    } else {
                        sights.add(timing);
                    }
                }
                case TypedItineraryEntrySummary item -> {
                    if (item.item().kind() == ItineraryItemKind.MEAL) {
                        meals.add(new Meal(item.item().name(), timing.start(), null));
                        mealMinutes += timing.plannedMinutes();
                        for (var member : item.groupedAttractions()) {
                            countAttraction(member.category(), member.name(), timing.start(), item.item().name(), categories, meals);
                        }
                    } else if (main && item.item().kind() == ItineraryItemKind.TRANSPORT) {
                        rideMinutes += timing.plannedMinutes();
                    }
                }
            }
        }
        var types = categories.entrySet().stream().map(category -> new CategoryCount(category.getKey(), category.getValue()))
                .sorted(Comparator.comparingInt(CategoryCount::count).reversed().thenComparing(CategoryCount::category))
                .toList();
        sights.sort(TIMELINE_ORDER);
        meals.sort(Comparator.comparing(meal -> meal.start().toInstant()));
        return new ItineraryDayStatisticsSummary(unionMinutes(sights), walkingMinutes, walkingDistance, estimated,
                rideMinutes, mealMinutes, freeMinutes, types, List.copyOf(meals));
    }

    private static void countAttraction(AttractionCategory category, String name, OffsetDateTime start, String hostName,
                                        Map<AttractionCategory, Integer> categories, List<Meal> meals) {
        if (category == AttractionCategory.EATERY) {
            meals.add(new Meal(name, start, hostName));
        } else {
            categories.merge(category, 1, Integer::sum);
        }
    }

    private static long unionMinutes(List<ItineraryTiming> timings) {
        var total = Duration.ZERO;
        Instant coveredUntil = null;
        for (var timing : timings) {
            var start = timing.start().toInstant();
            var end = timing.end().toInstant();
            var uncoveredStart = coveredUntil != null && coveredUntil.isAfter(start) ? coveredUntil : start;
            if (end.isAfter(uncoveredStart)) {
                total = total.plus(Duration.between(uncoveredStart, end));
                coveredUntil = end;
            }
        }
        return total.toMinutes();
    }

    private static Map<LocalDate, Duration> mainPathGaps(List<Day> days) {
        var main = days.stream().flatMap(day -> day.entries().stream())
                .filter(entry -> entry.alternativeId() == null)
                .sorted(Comparator.comparing(EntrySummary::timing, TIMELINE_ORDER))
                .toList();
        var gaps = new HashMap<LocalDate, Duration>();
        for (int index = 1; index < main.size(); index++) {
            var previous = main.get(index - 1);
            var next = main.get(index).timing();
            var availableFrom = previous.timing().end().toInstant();
            if (previous.outgoingTransfer() != null) {
                availableFrom = availableFrom.plus(Duration.ofMinutes(previous.outgoingTransfer().minutes()));
            }
            var startOfDay = next.date().atStartOfDay(ZoneId.of(next.zone())).toInstant();
            // Ordinary overnight gaps are not rest. A continuation can anchor the first gap of its arrival day.
            if (!previous.timing().date().equals(next.date()) && !availableFrom.isAfter(startOfDay)) {
                continue;
            }
            var gap = Duration.between(availableFrom, next.start().toInstant());
            if (!gap.isNegative()) {
                gaps.merge(next.date(), gap, Duration::plus);
            }
        }
        return gaps;
    }
}
