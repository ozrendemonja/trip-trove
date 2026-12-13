package com.triptrove.manager.application.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.triptrove.manager.domain.model.ItineraryDayStatisticsSummary;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.util.List;

public record ItineraryDayStatisticsResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long sightseeingMinutes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long walkingMinutes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) BigDecimal walkingDistanceKm,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) boolean walkingDistanceEstimated,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long rideMinutes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long mealMinutes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long freeMinutes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<CategoryCount> attractionTypes,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Meal> meals) {
    public record CategoryCount(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) AttractionCategoryResponse category,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int count) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Meal(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String start,
            String hostName) {
    }

    static ItineraryDayStatisticsResponse from(ItineraryDayStatisticsSummary summary) {
        var attractionTypes = summary.attractionTypes().stream()
                .map(type -> new CategoryCount(AttractionCategoryResponse.from(type.category()), type.count()))
                .toList();
        var meals = summary.meals().stream()
                .map(meal -> new Meal(meal.name(), meal.start().toString(), meal.hostName()))
                .toList();
        return new ItineraryDayStatisticsResponse(summary.sightseeingMinutes(), summary.walkingMinutes(),
                summary.walkingDistanceKm(), summary.walkingDistanceEstimated(), summary.rideMinutes(),
                summary.mealMinutes(), summary.freeMinutes(), attractionTypes, meals);
    }
}
