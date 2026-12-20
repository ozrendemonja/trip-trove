package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.*;
import com.triptrove.manager.domain.repo.*;
import com.triptrove.manager.domain.search.SearchTextNormalizer;
import com.triptrove.manager.infra.ManagerProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.log4j.Log4j2;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static com.triptrove.manager.domain.repo.AttractionSpecifications.*;

@Service
@RequiredArgsConstructor
@Log4j2
public class SearchServiceImpl implements SearchService {
    private final ManagerProperties managerProperties;
    private final ContinentRepo continentRepo;
    private final CountryRepo countryRepo;
    private final RegionRepo regionRepo;
    private final CityRepo cityRepo;
    private final AttractionRepo attractionRepo;
    private final InformationProviderRepo informationProviderRepo;
    private final TripAttractionRepo tripAttractionRepo;

    @Override
    public List<Suggestion> suggestNames(String query, SearchInElement searchIn, Integer countryId) {
        log.atInfo().log("Search using query '{}'", query);
        String normalizedQuery = SearchTextNormalizer.normalizeForSearch(query);
        var limit = Limit.of(managerProperties.suggestionLimit());
        List<Suggestion> result = switch (searchIn) {
            case COUNTRY -> {
                log.atInfo().log("Search for a country name");
                yield countryRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
            }
            case CONTINENT -> {
                log.atInfo().log("Search for a continent name");
                yield continentRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
            }
            case REGION -> {
                if (countryId == null) {
                    log.atInfo().log("Search for a region name");
                    yield regionRepo.searchRegionSuggestions(normalizedQuery, limit);
                }
                log.atInfo().log("Search for a region name under given country");
                yield regionRepo.searchRegionSuggestions(normalizedQuery, countryId, limit);
            }
            case CITY -> {
                if (countryId == null) {
                    log.atInfo().log("Search for a city name");
                    yield cityRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
                }
                log.atInfo().log("Search for a city name under given country");
                yield cityRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, countryId, limit);
            }
            case ATTRACTION -> {
                if (countryId == null) {
                    log.atInfo().log("Search for an attraction name");
                    yield attractionRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
                }
                log.atInfo().log("Search for an attraction name under given country");
                yield attractionRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, countryId, limit);
            }
            case MAIN_ATTRACTION -> {
                if (countryId == null) {
                    log.atInfo().log("Search for a main attraction name");
                    yield attractionRepo.findMainAttractionByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
                }
                log.atInfo().log("Search for a main attraction name under given country");
                yield attractionRepo.findMainAttractionByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, countryId, limit);
            }
            case INFORMATION_PROVIDER -> {
                log.atInfo().log("Search for an information provider name");
                yield informationProviderRepo.findByNameContainingQueryOrderByUpdatedOnOrCreatedOnDesc(normalizedQuery, limit);
            }
        };
        log.atInfo().log("Found '{}' names", result.size());
        return result;
    }

    @Override
    public List<AttractionOverview> getAllAttractionsUnderContinent(String name, ScrollPosition beforeAttraction, AttractionFilter attractionFilter) {
        log.atInfo().log("Search for attractions under continent");
        return search(newestFirst(beforeAttraction).and(attractionsUnderContinent(name)), attractionFilter);
    }

    @Override
    public List<AttractionOverview> getAllAttractionsUnderCountry(Integer countryId, LocationScrollPosition afterAttraction, AttractionFilter attractionFilter) {
        log.atInfo().log("Search for attractions grouped by region and city");
        return search(groupedByLocation(afterAttraction).and(attractionsUnderCountry(countryId)), attractionFilter);
    }

    @Override
    public List<AttractionOverview> getAllAttractionsUnderRegion(Integer regionId, CityScrollPosition afterAttraction, AttractionFilter attractionFilter) {
        log.atInfo().log("Search for attractions under region grouped by city");
        return search(groupedByCity(afterAttraction).and(attractionsUnderRegion(regionId)), attractionFilter);
    }

    @Override
    public List<AttractionOverview> getAllAttractionsUnderCity(Integer cityId, ScrollPosition beforeAttraction, AttractionFilter attractionFilter) {
        return search(newestFirst(beforeAttraction).and(attractionsUnderCity(cityId)), attractionFilter);
    }

    @Override
    public List<AttractionOverview> getAllAttractionsUnderMainAttraction(Long attractionId, ScrollPosition beforeAttraction, AttractionFilter attractionFilter) {
        return search(newestFirst(beforeAttraction).and(attractionsUnderMainAttraction(attractionId)), attractionFilter);
    }

    private List<AttractionOverview> search(Specification<Attraction> criteria, AttractionFilter filters) {
        var attractions = attractionRepo.findMatchingAttractions(criteria.and(applyFilters(filters)), Limit.of(managerProperties.pageSize()));
        log.atInfo().log("Found {} matching attractions", attractions.size());
        if (attractions.isEmpty()) {
            return List.of();
        }
        var attractionIds = attractions.stream().map(AttractionDetails::id).toList();
        Map<Long, AttractionVisitStatus> statuses = computeVisitStatuses(attractionIds);
        return attractions.stream()
                .map(attraction -> new AttractionOverview(attraction, statuses.get(attraction.id())))
                .toList();
    }

    private Map<Long, AttractionVisitStatus> computeVisitStatuses(List<Long> attractionIds) {
        log.atInfo().log("Computing visit status for {} attractions", attractionIds.size());

        Map<Long, AttractionVisitStatus> statuses = attractionIds.stream()
                .collect(Collectors.toMap(attractionId -> attractionId, _attractionId -> AttractionVisitStatus.NOT_VISITED, (a, b) -> b));
        for (AttractionVisitFlag flag : tripAttractionRepo.findLatestVisitFlags(attractionIds)) {
            var status = flag.wouldVisitAgain()
                    ? AttractionVisitStatus.VISITED_WANT_RETURN
                    : AttractionVisitStatus.VISITED_DONE;
            statuses.put(flag.attractionId(), status);
        }
        return statuses;
    }
}
