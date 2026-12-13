package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.*;
import org.springframework.data.domain.Limit;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface AttractionRepo extends JpaRepository<Attraction, Long>, JpaSpecificationExecutor<Attraction>, AttractionDetailsRepo {
    List<Attraction> findByName(String name);

    @Query("""
            SELECT EXISTS (SELECT 1 FROM ItineraryGroupedAttraction member
                JOIN ItineraryEntry host ON host.id = member.hostEntryId
                WHERE member.attractionId = :attractionId AND host.typedItem.kind = MEAL)
            """)
    boolean isGroupedInMeal(long attractionId);

    @EntityGraph("Attraction.withDetails")
    List<Attraction> findAllByIdIn(List<Long> ids);

    @Override
    @EntityGraph("Attraction.withDetails")
    Page<Attraction> findAll(Specification<Attraction> specification, Pageable pageable);

    @Query("SELECT COUNT(a) > 0 FROM Attraction a WHERE a.name = :name AND a.city.id = :cityId AND (:excludeId IS NULL OR a.id <> :excludeId)")
    boolean isNameAlreadyUsedInCity(String name, Integer cityId, Long excludeId);

    default boolean isNameAlreadyUsedInCity(String name, Integer cityId) {
        return isNameAlreadyUsedInCity(name, cityId, null);
    }

    default boolean isNameAlreadyUsedInCity(Attraction attraction, Integer cityId) {
        return isNameAlreadyUsedInCity(attraction.getName(), cityId, attraction.getId());
    }

    @Query("SELECT COUNT(a) > 0 FROM Attraction a WHERE a.name = :name AND a.region.id = :regionId AND (:excludeId IS NULL OR a.id <> :excludeId)")
    boolean isNameAlreadyUsedInRegion(String name, Integer regionId, Long excludeId);

    default boolean isNameAlreadyUsedInRegion(String name, Integer regionId) {
        return isNameAlreadyUsedInRegion(name, regionId, null);
    }

    default boolean isNameAlreadyUsedInRegion(Attraction attraction, Integer regionId) {
        return isNameAlreadyUsedInRegion(attraction.getName(), regionId, attraction.getId());
    }

    @Query("SELECT COUNT(a) > 0 FROM Attraction a WHERE a.name = :name AND a.main.id = :mainAttractionId AND (:excludeId IS NULL OR a.id <> :excludeId)")
    boolean isNameAlreadyUsedUnderMain(String name, Long mainAttractionId, Long excludeId);

    default boolean isNameAlreadyUsedUnderMain(String name, Long mainAttractionId) {
        return isNameAlreadyUsedUnderMain(name, mainAttractionId, null);
    }

    default boolean isNameAlreadyUsedUnderMain(Attraction attraction, Long mainAttractionId) {
        return isNameAlreadyUsedUnderMain(attraction.getName(), mainAttractionId, attraction.getId());
    }

    @Query("""
            SELECT new com.triptrove.manager.domain.model.AttractionDetails(
                a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                main.name, a.address, a.category, a.type, a.mustVisit, a.isTraditional,
                a.tip, a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod,
                a.permanentlyClosedAt, coalesce(a.updatedOn, a.createdOn))
            FROM Attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            WHERE a.id = :id
            """)
    Optional<AttractionDetails> findDetailsById(Long id);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.AttractionDetails(
                a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                main.name, a.address, a.category, a.type, a.mustVisit, a.isTraditional,
                a.tip, a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod,
                a.permanentlyClosedAt, coalesce(a.updatedOn, a.createdOn))
            FROM Attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            ORDER BY coalesce(a.updatedOn, a.createdOn) ASC, a.id ASC
            """)
    List<AttractionDetails> findAllOrderByOldest(Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.AttractionDetails(
                a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                main.name, a.address, a.category, a.type, a.mustVisit, a.isTraditional,
                a.tip, a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod,
                a.permanentlyClosedAt, coalesce(a.updatedOn, a.createdOn))
            FROM Attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            ORDER BY coalesce(a.updatedOn, a.createdOn) DESC, a.id DESC
            """)
    List<AttractionDetails> findAllOrderByNewest(Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.AttractionDetails(
                a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                main.name, a.address, a.category, a.type, a.mustVisit, a.isTraditional,
                a.tip, a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod,
                a.permanentlyClosedAt, coalesce(a.updatedOn, a.createdOn))
            FROM Attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            WHERE coalesce(a.updatedOn, a.createdOn) > :#{#afterAttraction.updatedOn}
               OR (coalesce(a.updatedOn, a.createdOn) = :#{#afterAttraction.updatedOn} AND a.id > :#{#afterAttraction.elementId})
            ORDER BY coalesce(a.updatedOn, a.createdOn) ASC, a.id ASC
            """)
    List<AttractionDetails> findOldestAfter(ScrollPosition afterAttraction, Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.AttractionDetails(
                a.id, a.name, city.name, a.region.name, a.country.name, a.isCountrywide,
                main.name, a.address, a.category, a.type, a.mustVisit, a.isTraditional,
                a.tip, a.informationProvider.sourceName, a.recorded, a.optimalVisitPeriod,
                a.permanentlyClosedAt, coalesce(a.updatedOn, a.createdOn))
            FROM Attraction a
            LEFT JOIN a.city city
            LEFT JOIN a.main main
            WHERE coalesce(a.updatedOn, a.createdOn) < :#{#afterAttraction.updatedOn}
               OR (coalesce(a.updatedOn, a.createdOn) = :#{#afterAttraction.updatedOn} AND a.id < :#{#afterAttraction.elementId})
            ORDER BY coalesce(a.updatedOn, a.createdOn) DESC, a.id DESC
            """)
    List<AttractionDetails> findNewestBefore(ScrollPosition afterAttraction, Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.Suggestion(a.name, CAST(a.id AS int)) 
            FROM Attraction a
            WHERE cast(function('normalize_search_text', a.name) as string) LIKE concat('%', :query,'%')
            ORDER BY coalesce(a.updatedOn, a.createdOn) DESC
            """)
    List<Suggestion> findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(String query, Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.Suggestion(a.name, CAST(a.id AS int)) 
            FROM Attraction a
            WHERE cast(function('normalize_search_text', a.name) as string) LIKE concat('%', :query,'%')
            AND a.country.id = :countryId
            ORDER BY coalesce(a.updatedOn, a.createdOn) DESC
            """)
    List<Suggestion> findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(String query, Integer countryId, Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.Suggestion(mainA.name, CAST(mainA.id AS int))
            FROM Attraction mainA 
            INNER JOIN mainA.attractions a 
            WHERE cast(function('normalize_search_text', mainA.name) as string) LIKE concat('%', :query,'%')
            ORDER BY coalesce(mainA.updatedOn, mainA.createdOn) DESC
            """)
    List<Suggestion> findMainAttractionByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(String query, Limit limit);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.Suggestion(mainA.name, CAST(mainA.id AS int))
            FROM Attraction mainA 
            INNER JOIN mainA.attractions a 
            WHERE cast(function('normalize_search_text', mainA.name) as string) LIKE concat('%', :query,'%')
            AND a.country.id = :countryId
            ORDER BY coalesce(mainA.updatedOn, mainA.createdOn) DESC
            """)
    List<Suggestion> findMainAttractionByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(String query, Integer countryId, Limit limit);

    @Query("SELECT COUNT(a)>0 FROM Attraction mainA INNER JOIN mainA.attractions a WHERE mainA.id = :id")
    boolean isMainAttraction(Long id);

    @Query("""
            SELECT new com.triptrove.manager.domain.model.CountryAttractionCount(a.country.name, a.country.isoCode, a.mustVisit, COUNT(a))
            FROM Attraction a
            WHERE a.permanentlyClosedAt IS NULL OR EXISTS (
                SELECT 1 FROM TripAttraction ta
                WHERE ta.attraction.id = a.id
                AND ta.status = com.triptrove.manager.domain.model.TripAttractionStatus.VISITED
            )
            GROUP BY a.country.name, a.country.isoCode, a.mustVisit
            """)
    List<CountryAttractionCount> countAttractionsGroupedByCountryAndMustVisit();

    @Query("""
            SELECT new com.triptrove.manager.domain.model.CountryAttractionCount(a.country.name, a.country.isoCode, a.mustVisit, COUNT(DISTINCT a.id))
            FROM Attraction a
            WHERE EXISTS (
                SELECT 1 FROM TripAttraction ta
                WHERE ta.attraction.id = a.id
                AND ta.status = com.triptrove.manager.domain.model.TripAttractionStatus.VISITED
            )
            GROUP BY a.country.name, a.country.isoCode, a.mustVisit
            """)
    List<CountryAttractionCount> countVisitedAttractionsGroupedByCountryAndMustVisit();
}