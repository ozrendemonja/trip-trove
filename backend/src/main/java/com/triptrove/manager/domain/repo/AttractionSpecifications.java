package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.*;
import com.triptrove.manager.domain.search.SearchTextNormalizer;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.From;
import jakarta.persistence.criteria.JoinType;
import lombok.extern.log4j.Log4j2;
import org.jspecify.annotations.Nullable;
import org.springframework.data.jpa.domain.PredicateSpecification;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDateTime;

@Log4j2
public class AttractionSpecifications {
    private AttractionSpecifications() {
    }

    public static PredicateSpecification<Attraction> attractionsUnderContinent(String continentName) {
        return (root, cb) -> cb.equal(root.get("country").get("continent").get("name"), continentName);
    }

    public static PredicateSpecification<Attraction> attractionsUnderCountry(Integer countryId) {
        return (root, cb) -> cb.equal(root.get("country").get("id"), countryId);
    }

    public static PredicateSpecification<Attraction> attractionsUnderRegion(Integer regionId) {
        return (root, cb) -> cb.equal(root.get("region").get("id"), regionId);
    }

    public static PredicateSpecification<Attraction> attractionsUnderCity(Integer cityId) {
        return (root, cb) -> cb.equal(root.get("city").get("id"), cityId);
    }

    public static PredicateSpecification<Attraction> attractionsUnderMainAttraction(Long mainAttractionId) {
        return (root, cb) -> cb.equal(root.get("main").get("id"), mainAttractionId);
    }

    public static Specification<Attraction> newestFirst(@Nullable ScrollPosition before) {
        var cursor = isBefore(before);
        return (root, query, cb) -> {
            query.orderBy(cb.desc(effectiveChangedOn(root, cb)), cb.desc(root.get("id")));
            return cursor.toPredicate(root, cb);
        };
    }

    private static PredicateSpecification<Attraction> isBefore(@Nullable ScrollPosition beforeAttraction) {
        if (beforeAttraction == null) {
            return PredicateSpecification.unrestricted();
        }
        return (root, cb) -> {
            var changedOn = effectiveChangedOn(root, cb);
            return cb.or(
                    cb.lessThan(changedOn, beforeAttraction.updatedOn()),
                    cb.and(cb.equal(changedOn, beforeAttraction.updatedOn()),
                            cb.lessThan(root.<Long>get("id"), beforeAttraction.elementId())));
        };
    }

    public static Specification<Attraction> groupedByLocation(@Nullable LocationScrollPosition after) {
        var cursor = isAfterLocation(after);
        return (root, query, cb) -> {
            query.orderBy(cb.asc(root.get("region").get("name")), cb.asc(locationCityName(root, cb)),
                    cb.desc(effectiveChangedOn(root, cb)), cb.desc(root.get("id")));
            return cursor.toPredicate(root, cb);
        };
    }

    private static PredicateSpecification<Attraction> isAfterLocation(@Nullable LocationScrollPosition afterAttraction) {
        if (afterAttraction == null) {
            return PredicateSpecification.unrestricted();
        }
        var cityPosition = new CityScrollPosition(afterAttraction.position(), afterAttraction.cityName());
        return (root, cb) -> {
            var regionName = root.get("region").<String>get("name");
            return cb.or(
                    cb.greaterThan(regionName, afterAttraction.regionName()),
                    cb.and(cb.equal(regionName, afterAttraction.regionName()),
                            isAfterCity(cityPosition).toPredicate(root, cb)));
        };
    }

    public static Specification<Attraction> groupedByCity(@Nullable CityScrollPosition after) {
        var cursor = isAfterCity(after);
        return (root, query, cb) -> {
            query.orderBy(cb.asc(locationCityName(root, cb)),
                    cb.desc(effectiveChangedOn(root, cb)), cb.desc(root.get("id")));
            return cursor.toPredicate(root, cb);
        };
    }

    private static PredicateSpecification<Attraction> isAfterCity(@Nullable CityScrollPosition afterAttraction) {
        if (afterAttraction == null) {
            return PredicateSpecification.unrestricted();
        }
        return (root, cb) -> {
            var cityName = locationCityName(root, cb);
            return cb.or(
                    cb.greaterThan(cityName, afterAttraction.cityName()),
                    cb.and(cb.equal(cityName, afterAttraction.cityName()),
                            isBefore(afterAttraction.position()).toPredicate(root, cb)));
        };
    }

    private static Expression<String> locationCityName(From<?, Attraction> root, CriteriaBuilder cb) {
        var city = root.getJoins().stream()
                .filter(join -> join.getAttribute().getName().equals("city") && join.getJoinType() == JoinType.LEFT)
                .findFirst()
                .orElseGet(() -> root.join("city", JoinType.LEFT));
        return cb.coalesce(city.<String>get("name"), "");
    }

    private static Expression<LocalDateTime> effectiveChangedOn(From<?, Attraction> root, CriteriaBuilder cb) {
        return cb.coalesce(root.get("updatedOn"), root.get("createdOn"));
    }

    public static PredicateSpecification<Attraction> applyFilters(AttractionFilter filters) {
        return PredicateSpecification.allOf(
                equalIfPresent("isCountrywide", filters.isCountrywide()),
                equalIfPresent("isTraditional", filters.isTraditional()),
                equalIfPresent("mustVisit", filters.mustVisit()),
                equalIfPresent("type", filters.type()),
                equalIfPresent("category", filters.category()),
                matchesText(filters.query()));
    }

    private static PredicateSpecification<Attraction> equalIfPresent(String attribute, @Nullable Object value) {
        if (value == null) {
            return PredicateSpecification.unrestricted();
        }
        log.atDebug().log("{} filter applied", attribute);
        return (root, cb) -> cb.equal(root.get(attribute), value);
    }

    private static PredicateSpecification<Attraction> matchesText(@Nullable String query) {
        if (query == null) {
            return PredicateSpecification.unrestricted();
        }
        log.atDebug().log("Search by query '{}'", query);
        String pattern = "%" + SearchTextNormalizer.normalizeForSearch(query) + "%";
        return (root, cb) -> cb.or(
                cb.like(normalizeForSearch(root.get("informationProvider").get("sourceName"), cb), pattern),
                cb.like(normalizeForSearch(root.get("name"), cb), pattern),
                cb.like(normalizeForSearch(root.get("tip"), cb), pattern));
    }

    private static Expression<String> normalizeForSearch(Expression<String> value, CriteriaBuilder cb) {
        return cb.function(SearchTextNormalizer.SQL_FUNCTION_NAME, String.class, value);
    }
}
