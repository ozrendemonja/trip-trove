package com.triptrove.manager;

import com.triptrove.manager.KeysetTestFixtures.CursorRoute;
import com.triptrove.manager.KeysetTestFixtures.Workflow;
import com.triptrove.manager.application.dto.*;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.BucketListStatusFilter;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.SearchInElement;
import com.triptrove.manager.domain.model.TransferMode;
import com.triptrove.manager.domain.model.TransportMode;
import com.triptrove.manager.domain.repo.*;
import com.triptrove.manager.domain.service.SearchService;
import com.triptrove.manager.domain.service.TripService;
import io.hypersistence.utils.jdbc.validator.SQLStatementCountMismatchException;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import java.util.stream.Stream;

import static com.triptrove.manager.KeysetTestFixtures.nextPageRequest;
import static com.triptrove.manager.KeysetTestFixtures.cityCursorRequest;
import static com.triptrove.manager.KeysetTestFixtures.locationCursorRequest;
import static com.triptrove.manager.KeysetTestFixtures.locationSearchRequest;
import static io.hypersistence.utils.jdbc.validator.SQLStatementCountValidator.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Transactional
@Sql("/db/attractions-test-data.sql")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SqlQueryCountTest extends AbstractIntegrationTest {
    private static final String GROUP_ENTRIES = "/trips/1/itinerary/entries/{host}";
    private static final String GROUP_MEMBERS = GROUP_ENTRIES + "/grouped-attractions";
    private static final String BOARD_ATTRACTION = "/trips/1/attractions/{attractionId}";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private AttractionRepo attractionRepo;

    @Autowired
    private BucketListItemRepo bucketListItemRepo;

    @Autowired
    private CityRepo cityRepo;

    @Autowired
    private RegionRepo regionRepo;

    @Autowired
    private CountryRepo countryRepo;

    @Autowired
    private TripRepo tripRepo;

    @Autowired
    private ItineraryRepo itineraryRepo;

    @Autowired
    private SearchService searchService;

    @Autowired
    private TripService tripService;

    @ParameterizedTest(name = "{0}, blank cursor ''{2}'', SELECTs {3}")
    @CsvSource({
            "/countries, countryId, '', 1",
            "/countries, countryId, '   ', 1",
            "/attractions, attractionId, '', 1",
            "/attractions, attractionId, '   ', 1",
            "/search/country/1/attractions, attractionId, '', 2",
            "/search/country/1/attractions, attractionId, '   ', 2"
    })
    void blankCursorsUseExpectedSelectCount(
            String path, String identifierField, String value, int expectedSelects) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1")
                        .param(identifierField, value).param("updatedOn", value))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        assertReadOnlySelectCount(expectedSelects);
    }

    @ParameterizedTest
    @CsvSource({"/countries, ''", "/countries, '   '", "/attractions, ''", "/attractions, '   '"})
    void blankSortDirectionsUseOneSelect(String path, String direction) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1").param("sd", direction))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}, repeated sd={1}")
    @MethodSource("repeatedDirections")
    void repeatedSortDirectionsUseOneSelect(String path, String direction) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1").param("sd", direction, direction))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Arguments> repeatedDirections() {
        return Stream.of("/countries", "/regions", "/cities", "/attractions", "/trips", "/bucket-list/items")
                .flatMap(path -> Stream.of("ASC", "DESC").map(direction -> Arguments.of(path, direction)));
    }

    @ParameterizedTest(name = "{0}, cursor ID {1}")
    @MethodSource("wideCursors")
    void emptyPagesWithLongCursorIdsUseOneSelect(CursorRoute route, String identifier) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(route.path()).header("x-api-version", "1")
                        .param(route.idField(), identifier).param("updatedOn", "1900-01-01T00:00:00.123456")
                        .param("regionName", "zzzz").param("cityName", "zzzz"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Arguments> wideCursors() {
        return KeysetTestFixtures.cursorRoutes().filter(route -> route.idType().equals("Long"))
                .flatMap(route -> Stream.of("2147483647", "2147483648")
                        .map(identifier -> Arguments.of(route, identifier)));
    }

    @ParameterizedTest(name = "{0}, page size {1}, matches {2}, results {3}, SELECTs {4}")
    @MethodSource({"listFirstPages", "searchFirstPages"})
    void firstPageUsesExpectedSelectCount(
            Workflow workflow, int pageSize, int matchingSize, int resultSize, int expectedSelects) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        resetSqlStatementCounts();

        mvc.perform(workflow.request().header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(expectedSelects);
    }

    private static Stream<Arguments> listFirstPages() {
        return firstPageSizes(KeysetTestFixtures.listWorkflows(), 1);
    }

    private static Stream<Arguments> searchFirstPages() {
        return firstPageSizes(KeysetTestFixtures.searchWorkflows(), 2);
    }

    @ParameterizedTest(name = "{0}, page size {2}, matches {3}")
    @MethodSource("locationSearchPages")
    void locationGroupedFirstPagesUseTwoSelects(
            String path, BiConsumer<EntityManager, Integer> fixture, int pageSize, int matchingSize,
            BiFunction<String, JsonNode, MockHttpServletRequestBuilder> cursorRequest) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        fixture.accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        resetSqlStatementCounts();

        mvc.perform(locationSearchRequest(path).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest(name = "{0}, page size {2}, matches {3}")
    @MethodSource("locationSearchPages")
    void locationGroupedContinuationAndReplayUseTwoSelects(
            String path, BiConsumer<EntityManager, Integer> fixture, int pageSize, int matchingSize,
            BiFunction<String, JsonNode, MockHttpServletRequestBuilder> cursorRequest) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        fixture.accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        var first = readPage(mvc, locationSearchRequest(path).param("q", "Keyset attraction"));
        assertThat(first.size()).isEqualTo(pageSize);
        var anchor = first.get(pageSize - 1);
        resetSqlStatementCounts();

        mvc.perform(cursorRequest.apply(path, anchor).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));

        assertReadOnlySelectCount(2);
        resetSqlStatementCounts();

        mvc.perform(cursorRequest.apply(path, anchor).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest(name = "{0}, page size {2}, matches {3}")
    @MethodSource("locationSearchPages")
    void locationGroupedDeletedCursorsUseTwoSelects(
            String path, BiConsumer<EntityManager, Integer> fixture, int pageSize, int matchingSize,
            BiFunction<String, JsonNode, MockHttpServletRequestBuilder> cursorRequest) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        fixture.accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        var first = readPage(mvc, locationSearchRequest(path).param("q", "Keyset attraction"));
        assertThat(first.size()).isEqualTo(pageSize);
        var anchor = first.get(pageSize - 1);
        entityManager.createNativeQuery("DELETE FROM attraction WHERE id = :id")
                .setParameter("id", anchor.path("attractionId").longValue()).executeUpdate();
        resetSqlStatementCounts();

        mvc.perform(cursorRequest.apply(path, anchor).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/search/country/1/attractions", "/search/region/1/attractions"})
    void emptyLocationGroupedSearchUsesOneSelect(String path) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(locationSearchRequest(path).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}, matches {3}")
    @MethodSource("locationSearchPages")
    void exhaustedLocationGroupedCursorsUseOneSelect(
            String path, BiConsumer<EntityManager, Integer> fixture, int pageSize, int matchingSize,
            BiFunction<String, JsonNode, MockHttpServletRequestBuilder> cursorRequest) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        fixture.accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, matchingSize);
        var first = readPage(mvc, locationSearchRequest(path).param("q", "Keyset attraction"));
        assertThat(first.size()).isEqualTo(matchingSize);
        var anchor = first.get(matchingSize - 1);
        resetSqlStatementCounts();

        mvc.perform(cursorRequest.apply(path, anchor).param("q", "Keyset attraction").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 20})
    void regionCursorsWithoutACityOrRegionNameUseTwoSelects(int pageSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.regionalLocationAttractions(entityManager, pageSize + 1);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        resetSqlStatementCounts();

        mvc.perform(get("/search/region/1/attractions").header("x-api-version", "1")
                        .param("q", "Keyset attraction")
                        .param("attractionId", "1").param("updatedOn", KeysetTestFixtures.CHANGED_ON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));

        assertReadOnlySelectCount(2);
    }

    private static Stream<Arguments> locationSearchPages() {
        BiConsumer<EntityManager, Integer> country = KeysetTestFixtures::locationAttractions;
        BiConsumer<EntityManager, Integer> region = KeysetTestFixtures::regionalLocationAttractions;
        BiFunction<String, JsonNode, MockHttpServletRequestBuilder> countryCursor = KeysetTestFixtures::locationCursorRequest;
        BiFunction<String, JsonNode, MockHttpServletRequestBuilder> regionCursor = KeysetTestFixtures::cityCursorRequest;
        return Stream.of(
                Arguments.of("/search/country/1/attractions", country, 2, 5, countryCursor),
                Arguments.of("/search/country/1/attractions", country, 20, 41, countryCursor),
                Arguments.of("/search/region/1/attractions", region, 2, 5, regionCursor),
                Arguments.of("/search/region/1/attractions", region, 20, 41, regionCursor));
    }

    private static Stream<Arguments> firstPageSizes(Stream<Workflow> workflows, int expectedSelects) {
        return workflows.flatMap(workflow -> Stream.of(
                Arguments.of(workflow, 1, 2, 1, expectedSelects),
                Arguments.of(workflow, 2, 1, 1, expectedSelects),
                Arguments.of(workflow, 20, 20, 20, expectedSelects),
                Arguments.of(workflow, 100, 101, 100, expectedSelects)));
    }

    @ParameterizedTest(name = "{0}, page size {1}, matches {2}, results {3}, SELECTs {4}")
    @MethodSource({"listContinuationPages", "searchContinuationPages"})
    void continuationUsesExpectedSelectCount(
            Workflow workflow, int pageSize, int matchingSize, int resultSize, int expectedSelects) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        var firstPage = readPage(mvc, workflow.request());
        assertThat(firstPage.size()).isEqualTo(pageSize);
        resetSqlStatementCounts();

        mvc.perform(nextPageRequest(workflow, firstPage).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(expectedSelects);
    }

    private static Stream<Arguments> listContinuationPages() {
        return continuationPageSizes(KeysetTestFixtures.listWorkflows(), 1);
    }

    private static Stream<Arguments> searchContinuationPages() {
        return continuationPageSizes(KeysetTestFixtures.searchWorkflows(), 2);
    }

    private static Stream<Arguments> continuationPageSizes(Stream<Workflow> workflows, int expectedSelects) {
        return workflows.flatMap(workflow -> Stream.of(
                Arguments.of(workflow, 1, 3, 1, expectedSelects),
                Arguments.of(workflow, 2, 5, 2, expectedSelects),
                Arguments.of(workflow, 20, 41, 20, expectedSelects),
                Arguments.of(workflow, 100, 201, 100, expectedSelects)));
    }

    @ParameterizedTest(name = "{0}, page size {1}, matches {2}, results {3}, SELECTs {4}")
    @MethodSource({"listContinuationPages", "searchContinuationPages"})
    void replayedCursorUsesExpectedSelectCount(
            Workflow workflow, int pageSize, int matchingSize, int resultSize, int expectedSelects) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        var firstPage = readPage(mvc, workflow.request());
        assertThat(firstPage.size()).isEqualTo(pageSize);
        readPage(mvc, nextPageRequest(workflow, firstPage));
        resetSqlStatementCounts();

        mvc.perform(nextPageRequest(workflow, firstPage).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(expectedSelects);
    }

    @ParameterizedTest(name = "{0}, page size {1}, matches {2}, results {3}, SELECTs {4}")
    @MethodSource({"listContinuationPages", "searchContinuationPages"})
    void deletedCursorUsesExpectedSelectCount(
            Workflow workflow, int pageSize, int matchingSize, int resultSize, int expectedSelects) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, matchingSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        var firstPage = readPage(mvc, workflow.request());
        assertThat(firstPage.size()).isEqualTo(pageSize);
        var anchor = firstPage.get(pageSize - 1).path(workflow.responseField()).longValue();
        KeysetTestFixtures.deleteAnchor(entityManager, workflow, anchor);
        resetSqlStatementCounts();

        mvc.perform(nextPageRequest(workflow, firstPage).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(expectedSelects);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("allWorkflows")
    void emptyFirstPagesUseOneSelect(Workflow workflow) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, 0);
        resetSqlStatementCounts();

        mockMvc.perform(workflow.request().header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("allWorkflows")
    void exhaustedCursorsUseOneSelect(Workflow workflow) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, 3);
        var mvc = KeysetTestFixtures.mockMvc(context, 3);
        var firstPage = readPage(mvc, workflow.request());
        assertThat(firstPage.size()).isEqualTo(3);
        resetSqlStatementCounts();

        mvc.perform(nextPageRequest(workflow, firstPage).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Workflow> allWorkflows() {
        return KeysetTestFixtures.workflows();
    }

    @ParameterizedTest(name = "{0}, SELECTs {1}")
    @MethodSource({"longListCursorPages", "longSearchCursorPages"})
    void populatedPagesWithLongCursorsUseExpectedSelectCount(Workflow workflow, int expectedSelects) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        workflow.fixture().accept(entityManager, 3);
        KeysetTestFixtures.useLongIdentifiers(entityManager, workflow);
        var mvc = KeysetTestFixtures.mockMvc(context, 2);
        var first = readPage(mvc, workflow.request());
        assertThat(first.size()).isEqualTo(2);
        resetSqlStatementCounts();

        mvc.perform(nextPageRequest(workflow, first).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        assertReadOnlySelectCount(expectedSelects);
    }

    private static Stream<Workflow> longListWorkflows() {
        return KeysetTestFixtures.longIdentifierWorkflows(KeysetTestFixtures.listWorkflows());
    }

    private static Stream<Arguments> longListCursorPages() {
        return longListWorkflows().map(workflow -> Arguments.of(workflow, 1));
    }

    private static Stream<Arguments> longSearchCursorPages() {
        return KeysetTestFixtures.searchWorkflows().map(workflow -> Arguments.of(workflow, 2));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("searchWorkflows")
    void combinedSearchFiltersUseTwoSelects(Workflow workflow) throws Exception {
        KeysetTestFixtures.prepareFilteredSearch(entityManager, workflow);
        var request = KeysetTestFixtures.filteredSearchRequest(workflow);
        resetSqlStatementCounts();

        mockMvc.perform(request.header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void filteredAttractionsWithDistinctParentsAndVisitsUseTwoSelects(int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.locationAttractions(entityManager, resultSize * 2);
        KeysetTestFixtures.trips(entityManager, resultSize * 2);
        KeysetTestFixtures.visitedAttractions(entityManager, resultSize * 2);
        var mvc = KeysetTestFixtures.mockMvc(context, resultSize + 1);
        resetSqlStatementCounts();

        mvc.perform(get("/search/continent/Keyset continent/attractions").header("x-api-version", "1")
                        .param("q", "Populated tip").param("isTraditional", "true").param("isCountrywide", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("searchWorkflows")
    void combinedSearchFilterContinuationUsesTwoSelects(Workflow workflow) throws Exception {
        KeysetTestFixtures.prepareFilteredSearch(entityManager, workflow);
        var first = readPage(mockMvc, KeysetTestFixtures.filteredSearchRequest(workflow));
        assertThat(first.size()).isEqualTo(2);
        var anchor = first.get(1);
        resetSqlStatementCounts();

        mockMvc.perform(KeysetTestFixtures.filteredSearchRequest(workflow).header("x-api-version", "1")
                        .param("attractionId", anchor.path("attractionId").asString())
                        .param("updatedOn", anchor.path("changedOn").stringValue())
                        .param("regionName", anchor.path("regionName").stringValue())
                        .param("cityName", anchor.path("cityName").stringValue("")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("searchWorkflows")
    void exhaustedFilteredSearchUsesOneSelect(Workflow workflow) throws Exception {
        KeysetTestFixtures.prepareFilteredSearch(entityManager, workflow);
        var mvc = KeysetTestFixtures.mockMvc(context, 3);
        var first = readPage(mvc, KeysetTestFixtures.filteredSearchRequest(workflow));
        assertThat(first.size()).isEqualTo(3);
        var anchor = first.get(2);
        resetSqlStatementCounts();

        mvc.perform(KeysetTestFixtures.filteredSearchRequest(workflow).header("x-api-version", "1")
                        .param("attractionId", anchor.path("attractionId").asString())
                        .param("updatedOn", anchor.path("changedOn").stringValue())
                        .param("regionName", anchor.path("regionName").stringValue())
                        .param("cityName", anchor.path("cityName").stringValue("")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("searchWorkflows")
    void unmatchedSearchFiltersUseOneSelect(Workflow workflow) throws Exception {
        KeysetTestFixtures.prepareFilteredSearch(entityManager, workflow);
        resetSqlStatementCounts();

        mockMvc.perform(workflow.request().header("x-api-version", "1")
                        .param("mustVisit", "true").param("q", "NeverMatches"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Workflow> searchWorkflows() {
        return KeysetTestFixtures.searchWorkflows();
    }

    @ParameterizedTest
    @CsvSource({"2026-09-15, 5", "2026-10-01, 0"})
    void dateFilteredTripsUseOneSelect(String date, int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.trips(entityManager, 5);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips").header("x-api-version", "1").param("date", date).param("sd", "ASC")
                        .param("tripId", "2147483648").param("updatedOn", KeysetTestFixtures.CHANGED_ON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ASC"})
    void continentDirectionsUseOneSelect(String direction) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get("/continents").header("x-api-version", "1").param("sd", direction))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4));

        assertReadOnlySelectCount(1);
    }

    @Test
    void sqlCounterCountsExecutedSelectsAndRejectsIncorrectExpectations() {
        resetSqlStatementCounts();

        entityManager.createNativeQuery("SELECT 1", Integer.class).getSingleResult();
        entityManager.createNativeQuery("SELECT 2", Integer.class).getSingleResult();

        assertThatThrownBy(() -> assertSelectCount(1)).isInstanceOf(SQLStatementCountMismatchException.class);
        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3})
    void blockedTripDeletionUsesTwoSelects(int attractionCount) throws Exception {
        entityManager.createNativeQuery("DELETE FROM trip_attraction WHERE trip_id = 1 AND id > :count")
                .setParameter("count", attractionCount).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/1").header("x-api-version", "1")).andExpect(status().isConflict());

        assertReadOnlySelectCount(2);
    }

    @Test
    void missingTripDeletionUsesOneSelect() throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/100").header("x-api-version", "1")).andExpect(status().isNotFound());

        assertReadOnlySelectCount(1);
    }

    @Test
    void emptyTripDeletionUsesTwoSelectsAndOneDelete() throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/3").header("x-api-version", "1")).andExpect(status().isNoContent());

        assertSelectCount(2);
        assertDeleteCount(1);
        assertInsertCount(0);
        assertUpdateCount(0);
    }

    @Test
    void conditionalTripDeletionUsesOneDeleteAndNoSelects() {
        resetSqlStatementCounts();

        var deleted = tripRepo.deleteIfEmpty(1L);

        assertThat(deleted).isFalse();
        assertSelectCount(0);
        assertDeleteCount(1);
        assertInsertCount(0);
        assertUpdateCount(0);
    }

    @ParameterizedTest(name = "{0}, results {1}")
    @CsvSource({
            "/attractions, 2",
            "/attractions?sd=ASC, 2",
            "/attractions?sd=DESC, 2",
            "/attractions?sd=ASC&attractionId=2&updatedOn=2024-08-23T08:12:43, 2",
            "/attractions?sd=DESC&attractionId=4&updatedOn=2025-01-10T23:08:41, 2",
            "/countries, 2",
            "/countries?sd=ASC, 2",
            "/countries?sd=DESC, 2",
            "/countries?sd=ASC&countryId=2&updatedOn=2025-02-01T20:04:59, 2",
            "/countries?sd=DESC&countryId=4&updatedOn=2025-02-02T08:14:00, 2",
            "/regions, 2",
            "/regions?sd=ASC, 2",
            "/regions?sd=DESC, 2",
            "/regions?sd=ASC&regionId=2&updatedOn=2024-10-05T12:32:10, 2",
            "/regions?sd=DESC&regionId=5&updatedOn=2025-02-10T09:23:43, 2",
            "/cities, 2",
            "/cities?sd=ASC, 2",
            "/cities?sd=DESC, 2",
            "/cities?sd=ASC&cityId=2&updatedOn=2024-10-05T12:32:10, 2",
            "/cities?sd=DESC&cityId=5&updatedOn=2025-02-10T09:23:43, 2",
            "/bucket-list/items, 2",
            "/bucket-list/items?sd=ASC, 2",
            "/bucket-list/items?sd=DESC, 2",
            "/bucket-list/items?sd=ASC&itemId=2&updatedOn=2025-12-20T10:00:01, 1",
            "/bucket-list/items?sd=DESC&itemId=2&updatedOn=2025-12-20T10:00:01, 1",
            "/trips, 2",
            "/trips?sd=ASC, 2",
            "/trips?sd=DESC, 2",
            "/continents, 4"
    })
    void listPagesLoadTheirResponsesInOneSelect(String path, int resultSize) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(1);
    }

    @Test
    void attractionDetailsUseOneSelect() throws Exception {
        KeysetTestFixtures.populateAttractionDetails(entityManager);
        assertCatalogueDetailsUseOneSelect(5);
    }

    private void assertCatalogueDetailsUseOneSelect(long attractionId) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get("/attractions/{id}", attractionId).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isNotEmpty());

        assertReadOnlySelectCount(1);
    }

    @Test
    void linkedBucketListItemDetailsUseOneSelect() throws Exception {
        KeysetTestFixtures.linkBucketListItemsToRegionsAndTrips(entityManager);
        resetSqlStatementCounts();

        mockMvc.perform(get("/bucket-list/items/1").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isNotEmpty());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/cities/1", "/countries/1", "/regions/1"})
    void locationSummaryUsesOneSelect(String path) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isNotEmpty());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3, 5})
    void cityMappingUsesOneSelectRegardlessOfResultSize(int resultSize) {
        entityManager.createNativeQuery("UPDATE city SET region_id = id").executeUpdate();
        entityManager.createNativeQuery("UPDATE region SET country_id = id").executeUpdate();
        resetSqlStatementCounts();

        var cities = cityRepo.findAllOrderByOldest(Limit.of(resultSize)).stream().map(GetCityResponse::from).toList();

        assertThat(cities).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3, 5})
    void regionMappingUsesOneSelectRegardlessOfResultSize(int resultSize) {
        entityManager.createNativeQuery("UPDATE region SET country_id = id").executeUpdate();
        resetSqlStatementCounts();

        var regions = regionRepo.findAllOrderByOldest(Limit.of(resultSize)).stream().map(GetRegionResponse::from).toList();

        assertThat(regions).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3, 5})
    void countryMappingUsesOneSelectRegardlessOfResultSize(int resultSize) {
        resetSqlStatementCounts();

        var countries = countryRepo.findAllOrderByOldest(Limit.of(resultSize)).stream().map(GetCountryResponse::from).toList();

        assertThat(countries).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3, 5})
    void attractionMappingUsesOneSelectRegardlessOfResultSize(int resultSize) {
        resetSqlStatementCounts();

        var attractions = attractionRepo.findAllOrderByOldest(Limit.of(resultSize)).stream()
                .map(GetAttractionResponse::from).toList();

        assertThat(attractions).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 3, 5})
    void specificationMappingUsesOneSelectRegardlessOfResultSize(int resultSize) {
        resetSqlStatementCounts();

        var attractions = attractionRepo.findMatchingAttractions(Specification.unrestricted(), Limit.of(resultSize)).stream()
                .map(GetAttractionResponse::from).toList();

        assertThat(attractions).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}, results {1}")
    @CsvSource({
            "/search/continent/Test continent 0/attractions, 2",
            "/search/country/1/attractions, 2",
            "/search/region/1/attractions, 2",
            "/search/city/1/attractions, 2",
            "/search/attraction/1/attractions, 1"
    })
    void searchUsesTwoSelects(String path, int resultSize) throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/search/country/1/attractions", "/search/country/2/attractions"})
    void countrySearchContinuationUsesTwoSelects(String path) throws Exception {
        var mvc = KeysetTestFixtures.mockMvc(context, 1);
        var first = readPage(mvc, locationSearchRequest(path));
        assertThat(first.size()).isEqualTo(1);
        resetSqlStatementCounts();

        mvc.perform(locationCursorRequest(path, first.get(0)).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        assertReadOnlySelectCount(2);
    }

    @Test
    void emptySearchUsesOneSelect() throws Exception {
        resetSqlStatementCounts();

        mockMvc.perform(get("/search/country/999999/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 3, 5})
    void tripBoardUsesTwoSelectsRegardlessOfResultSize(int resultSize) throws Exception {
        entityManager.createNativeQuery("""
                INSERT INTO trip_attraction(created_on, attraction_id, trip_id, status, attraction_group, board_position, must_visit)
                SELECT created_on, id, 1, 'PLANNED', 'SECONDARY', id, false FROM attraction WHERE id IN (4, 5)
                """).executeUpdate();
        entityManager.createNativeQuery("DELETE FROM trip_attraction WHERE trip_id = 1 AND board_position > :resultSize")
                .setParameter("resultSize", resultSize).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(2);
    }

    @Test
    void tripBoardMappingWithOptionalFieldsUsesTwoSelects() {
        KeysetTestFixtures.populateTripBoardDetails(entityManager);
        resetSqlStatementCounts();

        var attractions = tripService.getAttractions(1L).stream().map(GetTripAttractionResponse::from).toList();

        assertThat(attractions).hasSize(3);
        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void tripBoardReadWithDistinctOptionalRelationshipsUsesTwoSelects(int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, resultSize);
        populateFullWorkingHoursCalendars();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize))
                .andExpect(jsonPath("$[0].workingHours").exists())
                .andExpect(jsonPath("$[0].visitDuration").exists());

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 29})
    void planReadsBoardAndScheduledEntriesWithThreeSelects(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(entryCount + 1));
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(1));

        assertReadOnlySelectCount(3);
    }

    @ParameterizedTest(name = "{0} hosts with grouped attractions and {1}-{2} minute estimates")
    @CsvSource({"3, 45, 60", "30, 45, 60", "3, 0, 0", "30, 0, 0"})
    void itineraryAndPlanKeepTheirSelectBudgetsWithGroupedAttractions(int hostCount, int minMinutes, int maxMinutes)
            throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        populateFullWorkingHoursCalendars();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = :min, visit_duration_max_minutes = :max
                WHERE trip_id = 1 AND attraction_id <= :scheduled
                """).setParameter("min", minMinutes).setParameter("max", maxMinutes)
                .setParameter("scheduled", 2 * hostCount).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changeNotices.length()").value(hostCount))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges").isNotEmpty())
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges").isNotEmpty())
                .andExpect(jsonPath("$.days[1].entries.length()").value(hostCount))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions").isNotEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].infoFrom").exists())
                .andExpect(jsonPath("$.days[1].entries[0].workingHours").exists())
                .andExpect(jsonPath("$.days[1].entries[0].visitDuration").exists())
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[0].infoFrom").exists())
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[0].workingHours").exists())
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[0].visitDuration").exists())
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(1))
                .andExpect(jsonPath("$.unscheduledAttractions[0].infoFrom").exists())
                .andExpect(jsonPath("$.unscheduledAttractions[0].workingHours").exists())
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration").exists());

        assertReadOnlySelectCount(1);
        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2 * hostCount + 1));

        assertReadOnlySelectCount(3);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void itineraryAndPlanKeepTheirBudgetsWithHistoricalHostAndMemberFactChanges(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        populateFullWorkingHoursCalendars();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 45, visit_duration_max_minutes = 60
                WHERE trip_id = 1;
                UPDATE itinerary_entry SET watched_source_baseline = jsonb_set(
                    jsonb_set(watched_source_baseline, '{values,WORKING_HOURS}', 'null'),
                    '{labels,WORKING_HOURS}', to_jsonb('By appointment'::text))
                WHERE trip_id = 1;
                UPDATE itinerary_grouped_attraction SET watched_source_baseline = jsonb_set(
                    jsonb_set(watched_source_baseline, '{values,VISIT_DURATION}', 'null'),
                    '{labels,VISIT_DURATION}', to_jsonb('Allow time for a guided visit'::text))
                WHERE trip_id = 1;
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changeNotices.length()").value(hostCount))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges").isNotEmpty())
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges").isNotEmpty());

        assertReadOnlySelectCount(1);
        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2 * hostCount + 1));

        assertReadOnlySelectCount(3);
    }

    private void populateFullWorkingHoursCalendars() {
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET working_hours_calendar = CAST(:calendar AS JSONB)
                WHERE trip_id = 1
                """).setParameter("calendar", WorkingHoursFixtures.json(WorkingHoursFixtures.nightMuseum().toDomain()))
                .executeUpdate();
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void updatingAVisitDurationDoesNotReadTheItinerary(int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, resultSize);
        var request = new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(45, 60));
        resetSqlStatementCounts();

        mockMvc.perform(put(BOARD_ATTRACTION + "/visit-time", 1L).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 25})
    void readingMealsWithDishesAndDrinksUsesOneSelectAndTwoMoreForThePlanBoard(int mealCount) throws Exception {
        seedItineraryWithMealGroups(mealCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(mealCount))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions.length()").value(2));
        assertReadOnlySelectCount(1);

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2 * mealCount + 1));
        assertReadOnlySelectCount(3);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 25})
    void joiningAnUnscheduledDishToAMealUsesTwoSelectsAndOnlyInsertsTheMember(int mealCount) throws Exception {
        seedItineraryWithMealGroups(mealCount);
        var dish = 2L * mealCount + 1;
        entityManager.createNativeQuery("UPDATE attraction SET category = 'FOOD' WHERE id = :dish")
                .setParameter("dish", dish).executeUpdate();
        var meal = entryIdAtPosition(1);
        var join = new JoinItineraryAttractionRequest(dish, null, null, null);
        resetSqlStatementCounts();

        mockMvc.perform(post(GROUP_MEMBERS, meal).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(join)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 25})
    void joiningAnUnscheduledDishToAnEateryOnlyInsertsTheMember(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var host = entryIdAtPosition(hostCount);
        var dish = 2L * hostCount + 1;
        entityManager.createNativeQuery("""
                UPDATE attraction SET category = 'EATERY' WHERE id = :host;
                UPDATE attraction SET category = 'FOOD' WHERE id = :dish;
                UPDATE trip_attraction SET visit_duration_min_minutes = NULL, visit_duration_max_minutes = NULL
                WHERE attraction_id = :dish;
                """).setParameter("host", hostCount).setParameter("dish", dish).executeUpdate();
        var join = new JoinItineraryAttractionRequest(dish, null, null, null);
        resetSqlStatementCounts();

        mockMvc.perform(post(GROUP_MEMBERS, host).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(join)))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 25})
    void joiningAStandaloneDrinkToAVenueUsesTwoSelectsWithoutUpdatingTheHost(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var host = entryIdAtPosition(hostCount);
        var drink = 2L * hostCount + 1;
        entityManager.createNativeQuery("""
                UPDATE attraction SET category = 'BEVERAGE_SPOT' WHERE id = :host;
                UPDATE attraction SET category = 'DRINK' WHERE id = :drink;
                """).setParameter("host", hostCount).setParameter("drink", drink).executeUpdate();
        var source = (Long) entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, DATE '2026-09-02', :drink, :position, 'Europe/Belgrade', TIME '23:00', 5, true)
                RETURNING id
                """).setParameter("drink", drink).setParameter("position", hostCount + 1).getSingleResult();
        var join = new JoinItineraryAttractionRequest(drink, source, null, null);
        resetSqlStatementCounts();

        mockMvc.perform(post(GROUP_MEMBERS, host).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(join)))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(1);

        resetSqlStatementCounts();
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(hostCount))
                .andExpect(jsonPath("$.days[1].entries[-1].groupedAttractions.length()").value(2));
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 25})
    void movingAMemberBetweenMealsUsesTwoSelectsAndUpdatesBothMealsAndTheMember(int mealCount) throws Exception {
        seedItineraryWithMealGroups(mealCount);
        var source = entryIdAtPosition(1);
        var destination = entryIdAtPosition(mealCount);
        resetSqlStatementCounts();

        mockMvc.perform(post(GROUP_MEMBERS + "/{member}/move-to-entry/{destination}", source, 1L, destination)
                        .header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(3);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 25})
    void refusingToReclassifyAMealMemberUsesTwoSelectsAndNoWrites(int mealCount) throws Exception {
        seedItineraryWithMealGroups(mealCount);
        resetSqlStatementCounts();

        mockMvc.perform(put("/attractions/1/category").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateAttractionCategoryRequest(AttractionCategoryDTO.EATERY))))
                .andExpect(status().isConflict());
        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest(name = "{0} meals, ungrouped {1}")
    @CsvSource({"1, FOOD", "25, FOOD", "1, DRINK", "25, DRINK"})
    void reclassifyingFoodOrDrinkOutsideAnyMealUsesTwoSelectsAndOneUpdate(int mealCount, AttractionCategoryDTO category)
            throws Exception {
        seedItineraryWithMealGroups(mealCount);
        var ungrouped = 2L * mealCount + 1;
        entityManager.createNativeQuery("UPDATE attraction SET category = :category WHERE id = :id")
                .setParameter("category", category.name()).setParameter("id", ungrouped).executeUpdate();
        var change = new UpdateAttractionCategoryRequest(AttractionCategoryDTO.EATERY);
        resetSqlStatementCounts();

        mockMvc.perform(put("/attractions/{id}/category", ungrouped).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(change)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void firstTypedItemUsesThreeSelectsAndRejectsMissingInputsWithoutWriting(int boardSize) throws Exception {
        seedSchedulingBoard(boardSize);
        var date = LocalDate.parse("2026-09-01");
        var meal = new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, "Find an outdoor table.");
        var path = "/trips/1/itinerary/items";
        resetSqlStatementCounts();

        mockMvc.perform(post(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(
                                new AddItineraryItemRequest(date, null, null, null, ItineraryItemKind.MEAL, meal, null))))
                .andExpect(status().isBadRequest());
        assertReadOnlySelectCount(2);
        resetSqlStatementCounts();

        mockMvc.perform(post(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(
                                new AddItineraryItemRequest(date, null, "09:00", "Europe/Belgrade", ItineraryItemKind.MEAL, meal, null))))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(3);
        assertInsertCount(1);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void firstTypedItemWithASavedZoneUsesTwoSelects(int boardSize) throws Exception {
        seedSchedulingBoard(boardSize);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade' WHERE trip_id = 1
                """).executeUpdate();
        var request = new AddItineraryItemRequest(LocalDate.parse("2026-09-01"), null, "09:00", null,
                ItineraryItemKind.OTHER, new ItineraryItemFields("Collect keys", BigDecimal.ONE, false, "Ring the bell."), null);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/items").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void aMealThatDoesNotFitUsesOneSelectAndDoesNotWrite(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var anchor = entryIdAtPosition(1);
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET fixed_start = true WHERE trip_id = 1 AND path_position = 2
                """).executeUpdate();
        var request = new AddItineraryItemRequest(LocalDate.parse("2026-09-02"), anchor, null, null,
                ItineraryItemKind.MEAL, new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, null), null);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/items").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0} hosts with grouped attractions and {0} of each typed-item kind")
    @ValueSource(ints = {3, 30})
    void typedItemWritesAndMixedItineraryReadsKeepExactStatementBudgets(int count) throws Exception {
        seedItineraryWithGroupedAttractions(count);
        var date = LocalDate.parse("2026-09-01");
        var transportDate = LocalDate.parse("2026-09-03");
        seedTransportEntries(transportDate, count);
        seedAdjacentWalks(transportDate, 5, null, "Change platforms");
        entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry(trip_id, date, path_position, zone_id, start_time, planned_minutes,
                    fixed_start, item_kind, item_name, item_note)
                SELECT 1, :date, position * 2 - position_offset, 'Europe/Belgrade',
                    TIME '01:00' + (position * 2 - position_offset) * INTERVAL '20 minutes', 10, false,
                    kind, kind || ' ' || position, 'Entry note ' || position
                FROM generate_series(1, :count) AS items(position)
                CROSS JOIN (VALUES ('MEAL', 1), ('OTHER', 0)) AS kinds(kind, position_offset)
                """).setParameter("date", date).setParameter("count", count).executeUpdate();
        seedAdjacentWalks(date, 5, null, "Use the footpath");
        var lastItem = typedEntryIdAtPosition(date, 2 * count);
        var add = new AddItineraryItemRequest(date, lastItem, null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect keys", BigDecimal.ONE, false, "Ring the bell."), null);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/items").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(add)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
        var added = typedEntryIdAtPosition(date, 2 * count + 1);
        var edit = new ItineraryItemFields("Pick up keys", BigDecimal.ONE, true, "Use the side door.");
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/item", added).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(edit)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
        var lastTransport = typedEntryIdAtPosition(transportDate, count);
        var route = new TransportRouteDTO(TransportMode.TRAIN, "Central", "Terminal");
        var arrival = LocalTime.of(1, 0).plusMinutes(20L * count).toString();
        var transport = new AddItineraryItemRequest(transportDate, lastTransport, null, null, ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, null, false, "Board early.",
                new UpdateItineraryEntryEndRequest(transportDate, arrival)));
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/items").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(transport)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
        var addedTransport = typedEntryIdAtPosition(transportDate, count + 1);
        var transportEdit = new TransportItemFields(new TransportRouteDTO(TransportMode.BUS, "Central", "Terminal"),
                BigDecimal.TEN, false, "Use gate 4.");
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/transport", addedTransport)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(transportEdit)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].entries.length()").value(2 * count + 1))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").isNotEmpty())
                .andExpect(jsonPath("$.days[1].entries.length()").value(count))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions").isNotEmpty())
                .andExpect(jsonPath("$.days[2].entries.length()").value(count + 1))
                .andExpect(jsonPath("$.days[2].entries[0].transport").isNotEmpty())
                .andExpect(jsonPath("$.days[2].entries[0].outgoingTransfer").isNotEmpty());
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void journeyZoneReadsAndPreviewsKeepExactStatementBudgets(int count) throws Exception {
        seedItineraryWithGroupedAttractions(count);
        var date = LocalDate.parse("2026-09-03");
        seedTransportEntries(date, count);
        seedAdjacentWalks(date, 5, null, "Change platforms");
        long unscheduled = 2L * count + 1;
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET transport_destination_zone = 'Europe/Rome', transfer_destination_zone = 'Europe/Rome'
                WHERE trip_id = 1 AND date = :date AND path_position = 1;
                UPDATE itinerary_transfer_step step SET mode = 'BUS' FROM itinerary_entry departure
                WHERE departure.id = step.from_entry_id AND departure.trip_id = 1
                    AND departure.date = :date AND departure.path_position = 1;
                UPDATE itinerary_entry SET zone_id = 'Europe/Rome'
                WHERE trip_id = 1 AND date = :date AND path_position > 1;
                UPDATE trip_attraction SET visit_duration_min_minutes = 1, visit_duration_max_minutes = 1 WHERE trip_id = 1 AND attraction_id = :unscheduled;
                """).setParameter("date", date).setParameter("unscheduled", unscheduled).executeUpdate();
        long first = typedEntryIdAtPosition(date, 1);
        long second = typedEntryIdAtPosition(date, 2);
        long last = typedEntryIdAtPosition(date, count);
        var itinerary = "/trips/1/itinerary";
        var route = new TransportRouteDTO(TransportMode.TRAIN, "Station", "Airport", "Europe/Vienna");
        var transport = new TransportItemFields(route, BigDecimal.TEN, false, "Gate 6");
        var addition = new AddItineraryItemRequest(date, last, null, null, ItineraryItemKind.TRANSPORT, null, null, transport);

        assertZonePreviewBudget(post(itinerary + "/items")
                .content(mapper.writeValueAsString(addition)), 1);
        assertZonePreviewBudget(put(itinerary + "/entries/{entryId}/transport", first)
                .content(mapper.writeValueAsString(transport)), 1);
        assertZonePreviewBudget(put(itinerary + "/transfers/{from}/{to}", first, second)
                .content(mapper.writeValueAsString(new UpdateItineraryTransferRequest(
                        TransferMode.BUS, BigDecimal.valueOf(5), "Meet at the stop", "Europe/Vienna"))), 1);
        var correction = mapper.writeValueAsString(new UpdateItineraryTimeZoneRequest("Europe/Zagreb"));
        var initialApproval = assertZonePreviewBudget(put(itinerary + "/time-zone").content(correction), 1);
        assertZonePreviewBudget(delete(itinerary + "/transfers/{from}/{to}", first, second), 1);
        assertZonePreviewBudget(put(itinerary + "/entries/{entryId}/position", first)
                .content(mapper.writeValueAsString(new MoveItineraryEntryRequest(date, null, null))), 1);
        assertZonePreviewBudget(post(itinerary + "/attractions")
                .content(mapper.writeValueAsString(new ScheduleAttractionRequest(
                        unscheduled, date, "01:15", null, null))), 3);
        assertZonePreviewBudget(delete(itinerary + "/entries/{entryId}", first), 2);

        resetSqlStatementCounts();
        mockMvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(count))
                .andExpect(jsonPath("$.days[2].entries.length()").value(count))
                .andExpect(jsonPath("$.days[2].entries[0].transport.destinationZone").exists())
                .andExpect(jsonPath("$.days[2].entries[0].outgoingTransfer").exists());
        assertReadOnlySelectCount(1);

        resetSqlStatementCounts();
        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-01").param("toDate", "2026-09-02"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0]").exists());
        assertReadOnlySelectCount(1);

        confirmZoneChange(put(itinerary + "/time-zone").content(correction), initialApproval);
        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(count + 2);
        assertDeleteCount(0);

        var routeChange = mapper.writeValueAsString(transport);
        var transportApproval = assertZonePreviewBudget(put(itinerary + "/entries/{entryId}/transport", first)
                .content(routeChange), 1);
        confirmZoneChange(put(itinerary + "/entries/{entryId}/transport", first).content(routeChange), transportApproval);
        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);

        var transferChange = mapper.writeValueAsString(new UpdateItineraryTransferRequest(
                TransferMode.TRAIN, BigDecimal.valueOf(5), "Meet at the station", "Europe/Vienna"));
        var transferApproval = assertZonePreviewBudget(put(itinerary + "/transfers/{from}/{to}", first, second)
                .content(transferChange), 1);
        confirmZoneChange(put(itinerary + "/transfers/{from}/{to}", first, second).content(transferChange), transferApproval);
        assertSelectCount(1);
        assertInsertCount(1);
        assertUpdateCount(count);
        assertDeleteCount(0);

        var newJourney = mapper.writeValueAsString(addition);
        var additionApproval = assertZonePreviewBudget(post(itinerary + "/items").content(newJourney), 1);
        confirmZoneChange(post(itinerary + "/items").content(newJourney), additionApproval);
        assertSelectCount(1);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    private String assertZonePreviewBudget(MockHttpServletRequestBuilder request,
                                         int selects) throws Exception {
        resetSqlStatementCounts();
        var result = mockMvc.perform(request.header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.zonePreview.entries[0]").exists())
                .andReturn();
        assertReadOnlySelectCount(selects);
        return mapper.readValue(result.getResponse().getContentAsByteArray(), ErrorResponse.class).zonePreview().approval();
    }

    @ParameterizedTest(name = "{0} grouped hosts on a day with a stay endpoint")
    @ValueSource(ints = {3, 30})
    void checkedDayMoveUsesTwoSelectsAndReadingMovedDaysUsesOne(int count) throws Exception {
        seedItineraryWithGroupedAttractions(count);
        var source = LocalDate.parse("2026-09-02");
        var target = LocalDate.parse("2026-09-03");
        entityManager.createNativeQuery("""
                UPDATE itinerary_day SET note = 'Day note for ' || date WHERE trip_id = 1 AND date IN (:source, :target)
                """).setParameter("source", source).setParameter("target", target).executeUpdate();
        seedAdjacentWalks(source, 0, new BigDecimal("0.5"), "Use the footpath");
        var itinerary = "/trips/1/itinerary";
        var stay = new CreateItineraryStayRequest(
                new ItineraryStayFields("Guesthouse", source, 4, "15:00", "11:00", "Booking 321"),
                null, null, "09:00", null);
        mockMvc.perform(post(itinerary + "/stays").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(stay)))
                .andExpect(status().isNoContent());
        mockMvc.perform(itineraryCheckRequest()).andExpect(status().isNoContent());
        var action = itinerary + "/days/{date}/move";

        resetSqlStatementCounts();
        var review = mockMvc.perform(post(action, source).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new MoveItineraryDayRequest(target))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.dayMovePreview.stays.length()").value(1))
                .andReturn();
        assertReadOnlySelectCount(2);

        var confirmation = mapper.readValue(review.getResponse().getContentAsByteArray(), ErrorResponse.class)
                .dayMovePreview().confirmation();
        resetSqlStatementCounts();
        mockMvc.perform(post(action, source).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new MoveItineraryDayRequest(target, null, confirmation, false))))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(count + 4);
        assertDeleteCount(0);

        resetSqlStatementCounts();
        mockMvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[2].entries.length()").value(count + 1))
                .andExpect(jsonPath("$.days[*].move").isNotEmpty());
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0} grouped hosts with transfers, an alternative and a stay endpoint")
    @ValueSource(ints = {3, 30})
    void dayContentsRemovalValidatesAndSavesInThreeSelects(int count) throws Exception {
        seedItineraryWithGroupedAttractions(count);
        var date = LocalDate.parse("2026-09-02");
        seedAdjacentWalks(date, 0, new BigDecimal("0.5"), "Use the footpath");
        entityManager.createNativeQuery("""
                UPDATE itinerary SET last_checked_at = CURRENT_TIMESTAMP WHERE trip_id = 1;
                UPDATE itinerary_day SET note = 'Bring the tickets' WHERE trip_id = 1 AND date = :date;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                    WHERE trip_id = 1 AND attraction_id = :alternativeAttraction;
                WITH path AS (
                    INSERT INTO itinerary_alternative(trip_id, incoming_mode, incoming_minutes, incoming_note)
                    VALUES (1, 'WALKING', 3, 'Through the arcade') RETURNING id
                )
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id, start_time,
                    planned_minutes, fixed_start, alternative_id, alternative_originator)
                SELECT 1, :date, :alternativeAttraction, 1, 'Europe/Belgrade', TIME '05:05', 10, false, id, true FROM path;
                """).setParameter("date", date).setParameter("alternativeAttraction", count * 2 + 1).executeUpdate();
        var itinerary = "/trips/1/itinerary";
        var stay = new CreateItineraryStayRequest(
                new ItineraryStayFields("Guesthouse", date, 4, "15:00", "11:00", "Booking 321"),
                null, null, "09:00", null);
        mockMvc.perform(post(itinerary + "/stays").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(stay)))
                .andExpect(status().isNoContent());
        var contents = itinerary + "/days/{date}/contents";

        resetSqlStatementCounts();
        var displayed = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(count + 2))
                .andReturn();
        assertReadOnlySelectCount(1);

        var snapshot = mapper.readValue(displayed.getResponse().getContentAsByteArray(), GetItineraryResponse.class);
        var day = snapshot.days().get(1);
        var attractions = day.entries().stream().filter(GetItineraryResponse.AttractionEntry.class::isInstance)
                .map(GetItineraryResponse.AttractionEntry.class::cast).toList();
        var removed = attractions.stream().map(attraction -> new RemoveItineraryDayContentsRequest.EntryToRemove(
                attraction.entryId(), attraction.name(), null, Stream.ofNullable(attraction.groupedAttractions()).flatMap(List::stream)
                        .map(GetItineraryResponse.AttractionEntry.GroupedAttraction::attractionId).collect(Collectors.toSet())))
                .collect(Collectors.toSet());
        var transfers = attractions.stream().map(GetItineraryResponse.AttractionEntry::outgoingTransfer)
                .filter(Objects::nonNull).toList();
        var stayEndpoint = day.entries().stream().filter(TypedItineraryEntryResponse.class::isInstance)
                .findFirst().orElseThrow().entryId();
        var path = snapshot.alternatives().getFirst();
        var ending = Set.of(new RemoveItineraryDayContentsRequest.EndingAlternative(path.alternativeId(), path.boundaryRemovalApproval()));

        var stale = new RemoveItineraryDayContentsRequest("Old note", removed, Set.of(stayEndpoint), transfers, ending);
        resetSqlStatementCounts();
        mockMvc.perform(delete(contents, date).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(stale))).andExpect(status().isConflict());
        assertReadOnlySelectCount(3);

        var approved = new RemoveItineraryDayContentsRequest(day.note(), removed, Set.of(stayEndpoint), transfers, ending);
        resetSqlStatementCounts();
        mockMvc.perform(delete(contents, date).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(approved)))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(3);
        assertInsertCount(count + 1);
        assertUpdateCount(1);
        assertDeleteCount(count + 1);

        resetSqlStatementCounts();
        mockMvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(1));
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0} retained grouped hosts and their transfers")
    @ValueSource(ints = {3, 30})
    void dayContentsRemovalZoneReviewUsesThreeSelects(int count) throws Exception {
        seedItineraryWithGroupedAttractions(count);
        seedAdjacentWalks(LocalDate.parse("2026-09-02"), 0, new BigDecimal("0.5"), "Use the footpath");
        var itinerary = "/trips/1/itinerary";
        var date = LocalDate.parse("2026-09-01");
        var journey = mapper.writeValueAsString(new AddItineraryItemRequest(date, null, "06:00", null,
                ItineraryItemKind.TRANSPORT, null, null, new TransportItemFields(
                new TransportRouteDTO(TransportMode.FLIGHT, "Belgrade", "Athens", "Europe/Athens"),
                BigDecimal.valueOf(45), false, "Ticket 41")));
        var additionApproval = assertZonePreviewBudget(post(itinerary + "/items").content(journey), 1);
        confirmZoneChange(post(itinerary + "/items").content(journey), additionApproval);
        var journeyId = typedEntryIdAtPosition(date, 1);
        var approved = new RemoveItineraryDayContentsRequest(null, Set.of(
                new RemoveItineraryDayContentsRequest.EntryToRemove(journeyId, "Belgrade \u2192 Athens", "Ticket 41", Set.of())),
                Set.of(), List.of(), Set.of());
        var contents = itinerary + "/days/{date}/contents";
        var request = mapper.writeValueAsString(approved);

        resetSqlStatementCounts();
        var review = mockMvc.perform(delete(contents, date).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(request)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.zonePreview.entries.length()").value(count)).andReturn();
        assertReadOnlySelectCount(3);

        var confirmation = mapper.readValue(review.getResponse().getContentAsByteArray(), ErrorResponse.class).zonePreview().approval();
        confirmZoneChange(delete(contents, date).content(request), confirmation);
        assertSelectCount(3);
        assertInsertCount(0);
        assertUpdateCount(count);
        assertDeleteCount(1);
    }

    private void confirmZoneChange(MockHttpServletRequestBuilder request, String approval) throws Exception {
        resetSqlStatementCounts();
        mockMvc.perform(request.header("x-api-version", "1").header("x-itinerary-zone-review", approval)
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isNoContent());
        entityManager.flush();
    }

    private long typedEntryIdAtPosition(LocalDate date, int position) {
        return (Long) entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND date = :date AND path_position = :position
                """).setParameter("date", date).setParameter("position", position).getSingleResult();
    }

    private void seedTransportEntries(LocalDate date, int count) {
        entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry(trip_id, date, path_position, zone_id, start_time, planned_minutes,
                    fixed_start, item_kind, transport_mode, transport_origin, transport_destination, item_note)
                SELECT 1, :date, position, 'Europe/Belgrade',
                    TIME '01:00' + (position - 1) * INTERVAL '20 minutes', 10, false, 'TRANSPORT',
                    'TRAIN', 'Station ' || position, 'Station ' || (position + 1), 'Ticket ' || position
                FROM generate_series(1, :count) AS items(position)
                """).setParameter("date", date).setParameter("count", count).executeUpdate();
    }

    private void seedAdjacentWalks(LocalDate date, int minutes, BigDecimal distanceKm, String note) {
        entityManager.createNativeQuery("""
                WITH connected AS (
                    UPDATE itinerary_entry departure SET transfer_to_entry_id = arrival.id, transfer_note = :note
                    FROM itinerary_entry arrival
                    WHERE departure.trip_id = 1 AND departure.date = :date
                        AND arrival.trip_id = departure.trip_id AND arrival.date = departure.date
                        AND arrival.path_position = departure.path_position + 1
                    RETURNING departure.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes, distance_km)
                SELECT id, 1, 'WALKING', :minutes, CAST(:distanceKm AS numeric) FROM connected
                """).setParameter("date", date).setParameter("minutes", minutes).setParameter("distanceKm", distanceKm)
                .setParameter("note", note).executeUpdate();
    }

    @ParameterizedTest(name = "Contribution edit with {0} hosts and {0} members on the edited entry")
    @ValueSource(ints = {3, 30})
    void editingAMembersContributionUsesTwoSelectsAndTheReloadUsesOne(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount, hostCount - 1);
        var host = entryIdAtPosition(hostCount);
        var member = 2L * hostCount;
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 0, visit_duration_max_minutes = 5
                WHERE trip_id = 1 AND attraction_id = :member
                """).setParameter("member", member).executeUpdate();
        var request = new UpdateGroupedAttractionContributionRequest(BigDecimal.valueOf(2));
        resetSqlStatementCounts();

        mockMvc.perform(put(GROUP_MEMBERS + "/{member}/duration-contribution", host, member)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(2);
        assertDeleteCount(0);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(hostCount))
                .andExpect(jsonPath("$.days[1].entries[" + (hostCount - 1) + "].groupedAttractions.length()")
                        .value(hostCount));
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0} hosts, contribution {1}, HTTP {2}")
    @CsvSource({"3,5,204", "30,5,204", "3,1,400", "30,1,400"})
    void anUnchangedOrRejectedContributionUsesTwoSelectsAndNoWrites(int hostCount, int minutes, int expectedStatus)
            throws Exception {
        seedItineraryWithGroupedAttractions(hostCount, hostCount - 1);
        var host = entryIdAtPosition(hostCount);
        var member = 2L * hostCount;
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 2, visit_duration_max_minutes = 5
                WHERE trip_id = 1 AND attraction_id = :member
                """).setParameter("member", member).executeUpdate();
        var request = new UpdateGroupedAttractionContributionRequest(BigDecimal.valueOf(minutes));
        resetSqlStatementCounts();

        mockMvc.perform(put(GROUP_MEMBERS + "/{member}/duration-contribution", host, member)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().is(expectedStatus));
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest(name = "{0}, {1} hosts and members on the edited entry")
    @MethodSource("groupEditWorkflows")
    void groupEditsKeepExactWriteAndReadSelectBudgets(String operation, int hostCount, int addedEntries,
            int removedHosts, int writeSelects, GroupEditRequest request) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount, hostCount - 1);
        var host = entryIdAtPosition(hostCount);
        var otherHost = entryIdAtPosition(hostCount - 1);
        var members = LongStream.concat(LongStream.of(2L * hostCount),
                LongStream.rangeClosed(2L * hostCount + 2, 3L * hostCount)).boxed().toList();
        var edit = request.create(mapper, hostCount, host, otherHost, members);
        resetSqlStatementCounts();

        mockMvc.perform(edit.header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(writeSelects);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].entries.length()").value(addedEntries))
                .andExpect(jsonPath("$.days[1].entries.length()").value(hostCount - removedHosts))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions").isNotEmpty());
        assertReadOnlySelectCount(1);
    }

    private static Stream<Arguments> groupEditWorkflows() {
        return Stream.of(3, 30).flatMap(size -> Stream.of(
                groupEditWorkflow("Reorder", size, 0, 0, 2, (json, count, host, other, members) ->
                        put(GROUP_MEMBERS + "/order", host).content(json.writeValueAsString(
                                new ReorderGroupedAttractionsRequest(members.reversed())))),
                groupEditWorkflow("Regroup", size, 0, 0, 2, (json, count, host, other, members) ->
                        post(GROUP_MEMBERS + "/{member}/move-to-entry/{destination}", other, members.getFirst() - 1, host)),
                groupEditWorkflow("Extract", size, 1, 0, 2, (json, count, host, other, members) ->
                        post(GROUP_MEMBERS + "/{member}/extract", host, members.getFirst())
                                .content(json.writeValueAsString(new ExtractGroupedAttractionRequest(
                                        LocalDate.parse("2026-09-01"), null, "14:00", null)))),
                groupEditWorkflow("Remove member", size, 0, 0, 2, (json, count, host, other, members) ->
                        delete(GROUP_MEMBERS + "/{member}", host, members.getFirst())),
                groupEditWorkflow("Dissolve group", size, 0, 1, 2, (json, count, host, other, members) ->
                        delete(GROUP_ENTRIES, host).content(json.writeValueAsString(
                                new RemoveItineraryEntryRequest(null, members)))),
                groupEditWorkflow("Remove host from trip", size, 0, 1, 2, (json, count, host, other, members) ->
                        delete(BOARD_ATTRACTION, count).content(json.writeValueAsString(
                                new ItineraryRemovalRequest(host, null, members)))),
                groupEditWorkflow("Remove member from trip", size, 0, 0, 2, (json, count, host, other, members) ->
                        delete(BOARD_ATTRACTION, members.getFirst()).content(json.writeValueAsString(
                                new ItineraryRemovalRequest(host)))),
                groupEditWorkflow("Exclude host from trip", size, 0, 1, 5, (json, count, host, other, members) ->
                        put("/trips/1/board/attractions/{attractionId}", count).content(json.writeValueAsString(
                                new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null,
                                        new ItineraryRemovalRequest(host, null, members)))))));
    }

    private static Arguments groupEditWorkflow(String name, int hostCount, int addedEntries,
            int removedHosts, int selects, GroupEditRequest request) {
        return Arguments.of(name, hostCount, addedEntries, removedHosts, selects, request);
    }

    @FunctionalInterface
    private interface GroupEditRequest {
        MockHttpServletRequestBuilder create(JsonMapper json, int hostCount, long host, long otherHost,
                                              List<Long> memberIds);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void joiningAnUnscheduledAttractionUsesTwoSelectsWithExistingGroups(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var hostId = entryIdAtPosition(hostCount);
        var request = new JoinItineraryAttractionRequest(2L * hostCount + 1, null, null, null);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions", 1L, hostId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void joiningAnUnscheduledAttractionWithDurationCorrectionUsesThreeSelects(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var attractionId = 2L * hostCount + 1;
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = NULL, visit_duration_max_minutes = NULL WHERE attraction_id = :id")
                .setParameter("id", attractionId).executeUpdate();
        var hostId = entryIdAtPosition(hostCount);
        var request = new JoinItineraryAttractionRequest(attractionId, null, new VisitDurationDTO(0, 5), null);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions", 1L, hostId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(3);
        assertInsertCount(1);
        assertUpdateCount(2);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void joiningAStandaloneAttractionWithAnEnteredTransferUsesTwoSelects(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var hostId = entryIdAtPosition(hostCount);
        var attractionId = 2L * hostCount + 1;
        var standaloneId = (Long) entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, DATE '2026-09-02', :attractionId, :position, 'Europe/Belgrade', TIME '23:00', 5, true)
                RETURNING id
                """).setParameter("attractionId", attractionId).setParameter("position", hostCount + 1).getSingleResult();
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET transfer_to_entry_id = :standaloneId, transfer_note = 'Across the square'
                WHERE id = :hostId;
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes) VALUES (:hostId, 1, 'WALKING', 0)
                """).setParameter("standaloneId", standaloneId).setParameter("hostId", hostId).executeUpdate();
        var transfer = new ItineraryTransferDTO(hostId, standaloneId, TransferMode.WALKING, 0, "Across the square");
        var request = new JoinItineraryAttractionRequest(attractionId, standaloneId, null, List.of(transfer));
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions", 1L, hostId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(1);
        assertDeleteCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void joiningAScheduledAttractionWithoutItsSourceEntryConfirmationUsesTwoSelects(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var hostId = entryIdAtPosition(hostCount);
        var attractionId = 2L * hostCount + 1;
        var sourceEntryId = (Long) entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, DATE '2026-09-02', :attractionId, :position, 'Europe/Belgrade', TIME '23:00', 5, true)
                RETURNING id
                """).setParameter("attractionId", attractionId).setParameter("position", hostCount + 1).getSingleResult();
        var request = Map.of("attractionId", attractionId, "standaloneEntryId", sourceEntryId);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions", 1L, hostId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isConflict());

        assertSelectCount(2);
        assertInsertCount(0);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void editingTheTotalLengthOfAnEntryWithGroupedAttractionsUsesOneSelect(int hostCount) throws Exception {
        seedItineraryWithGroupedAttractions(hostCount);
        var hostId = entryIdAtPosition(hostCount);
        var request = new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(95));
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/planned-length", hostId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 45})
    void itineraryReadUsesOneSelectRegardlessOfDayCount(int dayCount) throws Exception {
        var firstDate = LocalDate.of(2028, 2, 1);
        tripService.saveTrip("Another itinerary", firstDate, firstDate);
        var trip = tripService.saveTrip("Itinerary query budget", firstDate, firstDate.plusDays(dayCount - 1));
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade', last_checked_at = '2028-01-30T09:00:00Z'
                WHERE trip_id = :tripId
                """).setParameter("tripId", trip.getId()).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/{id}/itinerary", trip.getId()).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(dayCount));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 30})
    void itineraryReadWithUnscheduledAttractionsUsesOneSelectRegardlessOfBoardSize(int boardSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        entityManager.createNativeQuery("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Belgrade', '2026-08-31T09:00:00Z');
                INSERT INTO itinerary_day(trip_id, date)
                SELECT id, trip_start_date + day_offset
                FROM trip
                CROSS JOIN LATERAL generate_series(0, trip_end_date - trip_start_date) AS days(day_offset)
                WHERE id = 1;
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeZone").exists())
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(boardSize));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 16})
    void itineraryAndRangeImpactKeepTheirSelectBudgetsWithLinkedStays(int stayCount) throws Exception {
        seedItineraryWithStays(stayCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[*].entries[*].stay", hasSize(2 * stayCount)));

        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-02").param("toDate", "2026-10-26"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays.length()").value(2 * stayCount + 1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 16})
    void stayPreviewsUseConstantSelectBudgets(int stayCount) throws Exception {
        seedItineraryWithStays(stayCount);
        var path = "/trips/1/itinerary";
        var arrival = LocalDate.of(2026, 9, 5);
        var checkOut = typedEntryIdAtPosition(arrival, 1);
        var next = typedEntryIdAtPosition(arrival, 2);
        var stayId = entityManager.createNativeQuery("SELECT stay_id FROM itinerary_entry WHERE id = :id")
                .setParameter("id", checkOut).getSingleResult();
        var addition = new CreateItineraryStayRequest(
                new ItineraryStayFields("Guesthouse", arrival, 1, "16:00", "11:00", "Booking note"),
                next, null, "09:00", null);
        var edit = new UpdateItineraryStayRequest(new ItineraryStayFields("Hotel 1", LocalDate.of(2026, 10, 23),
                1, "15:00", "10:00", "Changed booking"), null, null, "New keys", "Pay at desk");
        resetSqlStatementCounts();

        mockMvc.perform(post(path + "/stays").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(addition)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.transfersToRemove.length()").value(1));

        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(put(path + "/stays/{stayId}", stayId).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(edit)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.entries").isNotEmpty());

        assertReadOnlySelectCount(2);
        resetSqlStatementCounts();

        mockMvc.perform(delete(path + "/entries/{id}", checkOut).header("x-api-version", "1"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.entries").isNotEmpty());

        assertReadOnlySelectCount(2);
    }

    private void seedItineraryWithStays(int count) {
        seedItineraryWithGroupedAttractions(count);
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_end_date = DATE '2026-10-25' WHERE id = 1;
                INSERT INTO itinerary_day(trip_id, date)
                SELECT 1, DATE '2026-10-01' + day_offset FROM generate_series(0, 24) AS days(day_offset);
                UPDATE itinerary SET last_checked_at = '2026-08-31T09:00:00Z' WHERE trip_id = 1;
                INSERT INTO itinerary_stay(trip_id, name, check_in_from, check_out_by, note)
                SELECT 1, 'Hotel ' || n, TIME '15:00', TIME '11:00', 'Booking ' || n
                FROM generate_series(1, :count) AS stays(n);
                WITH stays AS (
                    SELECT id, DATE '2026-09-01' + (substring(name from 7)::integer * 3) AS arrival
                    FROM itinerary_stay WHERE trip_id = 1
                )
                INSERT INTO itinerary_entry(trip_id, date, path_position, zone_id, start_time, planned_minutes, fixed_start,
                    item_kind, item_name, item_note, stay_id)
                SELECT 1, arrival, 1, 'Europe/Belgrade', TIME '18:30', 15, FALSE, 'CHECK_IN', NULL, 'Check-in ' || id, id
                FROM stays
                UNION ALL
                SELECT 1, arrival + 1, 1, 'Europe/Belgrade', TIME '09:00', 15, FALSE, 'CHECK_OUT', NULL, 'Check-out ' || id, id
                FROM stays
                UNION ALL
                SELECT 1, arrival + 1, 2, 'Europe/Belgrade', TIME '10:00', 15, FALSE, 'OTHER', 'Activity ' || id, 'Note ' || id, NULL
                FROM stays;
                WITH connected AS (
                    UPDATE itinerary_entry item SET transfer_to_entry_id = following.id, transfer_note = 'Route ' || item.id
                    FROM itinerary_entry following
                    WHERE item.trip_id = 1 AND item.item_kind = 'CHECK_OUT'
                        AND following.trip_id = 1 AND following.date = item.date AND following.path_position = 2
                    RETURNING item.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'WALKING', 5 FROM connected
                """).setParameter("count", count).executeUpdate();
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 16})
    void alternativeReadsAndCreationHaveConstantSelectBudgets(int alternativeCount) throws Exception {
        int hosts = alternativeCount + 2;
        seedItineraryWithGroupedAttractions(hosts);
        var savedOriginator = entryIdAtPosition(2);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id > 1;
                UPDATE trip_attraction SET visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = :draftAttraction;
                UPDATE itinerary_entry SET planned_minutes = 120 WHERE trip_id = 1 AND attraction_id = 1;
                UPDATE itinerary_entry SET start_time = TIME '07:30' WHERE trip_id = 1 AND attraction_id = 2;
                CREATE TEMP TABLE seeded_alternative ON COMMIT DROP AS
                    SELECT id AS entry_id, nextval('itinerary_alternative_id_seq') AS alternative_id
                    FROM itinerary_entry WHERE trip_id = 1 AND attraction_id > 2;
                INSERT INTO itinerary_alternative (id, trip_id, incoming_mode, incoming_minutes, incoming_distance_km,
                    incoming_note, outgoing_mode, outgoing_minutes, outgoing_distance_km, outgoing_note)
                SELECT alternative_id, 1, 'WALKING', 1, 0.15, 'Incoming ' || entry_id, 'BUS', 2, 2.5, 'Outgoing ' || entry_id
                FROM seeded_alternative;
                UPDATE itinerary_entry entry SET alternative_id = seed.alternative_id,
                    alternative_originator = true, path_position = 1,
                    start_time = TIME '09:00' + (entry.attraction_id - 3) * INTERVAL '45 minutes'
                FROM seeded_alternative seed WHERE entry.id = seed.entry_id;
                WITH connected AS (
                    UPDATE itinerary_entry SET transfer_to_entry_id = :savedOriginator, transfer_note = 'Across the square'
                    WHERE trip_id = 1 AND attraction_id = 1 RETURNING id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'WALKING', 0 FROM connected
                """).setParameter("savedOriginator", savedOriginator)
                .setParameter("draftAttraction", 2L * hosts + 1).executeUpdate();
        var finalMember = entityManager.createNativeQuery("SELECT min(entry_id) FROM seeded_alternative").getSingleResult();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alternatives[*].incomingTransfer", hasSize(alternativeCount)))
                .andExpect(jsonPath("$.alternatives[*].outgoingTransfer", hasSize(alternativeCount)));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        var removal = new RemoveItineraryEntryRequest(List.of(), List.of(3L + hosts));
        mockMvc.perform(delete("/trips/1/itinerary/entries/{id}", finalMember).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(removal)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.boundaryRemoval.transfers.length()").value(2));
        assertReadOnlySelectCount(2);
        resetSqlStatementCounts();

        var move = new MoveItineraryEntryRequest(LocalDate.of(2026, 9, 2), null, null);
        mockMvc.perform(put("/trips/1/itinerary/entries/{id}/position", finalMember).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(move)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.boundaryRemoval.transfers.length()").value(2));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-02").param("toDate", "2026-10-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays.length()").value(1));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        var draft = mapper.writeValueAsString(
                new ScheduleAttractionRequest(2L * hosts + 1, LocalDate.of(2026, 9, 2), "05:10", null, null));
        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(draft))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.alternativePreview").exists());
        assertReadOnlySelectCount(2);
        resetSqlStatementCounts();

        var start = mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("06:30"));
        mockMvc.perform(put("/trips/1/itinerary/entries/{id}/start", savedOriginator).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(start))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.alternativePreview.transfersToRemove.length()").value(1));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .header("x-itinerary-zone-review", "create-alternative")
                        .contentType(MediaType.APPLICATION_JSON).content(draft))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(3);
        assertInsertCount(2);
        assertUpdateCount(0);
        assertDeleteCount(0);
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{id}/start", savedOriginator).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", "create-alternative")
                        .contentType(MediaType.APPLICATION_JSON).content(start))
                .andExpect(status().isNoContent());
        entityManager.flush();
        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(2);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void tripRangeImpactUsesOneSelectRegardlessOfEntryCount(int entryCount) throws Exception {
        seedItineraryWithGroupedAttractions(entryCount);
        var transportDate = LocalDate.parse("2026-09-01");
        seedTransportEntries(transportDate, entryCount);
        seedAdjacentWalks(transportDate, 5, null, "Change platforms");
        entityManager.createNativeQuery("""
                UPDATE itinerary_day SET note = 'Pack the tickets'
                WHERE trip_id = 1 AND date = DATE '2026-09-02'
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-03").param("toDate", "2026-09-30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers.length()").value(2 * entryCount + 1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 16})
    void multiDateAlternativeReadsKeepTheirSelectBudgets(int alternativeCount) throws Exception {
        seedItineraryWithGroupedAttractions(alternativeCount);
        long draftAttraction = 2L * alternativeCount + 1;
        entityManager.createNativeQuery("""
                CREATE TEMP TABLE multi_date_alternative ON COMMIT DROP AS
                    SELECT id AS entry_id, DATE '2026-09-02' + (path_position - 1) AS departure_date,
                        nextval('itinerary_alternative_id_seq') AS alternative_id
                    FROM itinerary_entry WHERE trip_id = 1;
                INSERT INTO itinerary_alternative (id, trip_id, incoming_mode, incoming_minutes, incoming_distance_km,
                    incoming_note, outgoing_mode, outgoing_minutes, outgoing_distance_km, outgoing_note)
                SELECT alternative_id, 1, 'WALKING', 1, 0.15, 'Approach ' || entry_id, 'BUS', 2, 2.5, 'Return ' || entry_id
                FROM multi_date_alternative;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false WHERE trip_id = 1;
                UPDATE itinerary_entry entry SET alternative_id = path.alternative_id, alternative_originator = true,
                    date = path.departure_date, path_position = 1, start_time = TIME '23:30', planned_minutes = 40
                FROM multi_date_alternative path WHERE entry.id = path.entry_id;
                INSERT INTO itinerary_entry(trip_id, date, alternative_id, path_position, zone_id, start_time,
                    planned_minutes, fixed_start, item_kind, item_name, item_note)
                SELECT 1, departure_date + 1, alternative_id, 1, 'Europe/Belgrade', TIME '00:30',
                    20, false, 'OTHER', 'Activity ' || entry_id, 'Note ' || entry_id FROM multi_date_alternative;
                WITH connected AS (
                    UPDATE itinerary_entry entry SET transfer_to_entry_id = following.id, transfer_note = 'Route ' || entry.id
                    FROM multi_date_alternative path JOIN itinerary_entry following
                        ON following.alternative_id = path.alternative_id AND following.date = path.departure_date + 1
                    WHERE entry.id = path.entry_id RETURNING entry.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'WALKING', 10 FROM connected;
                INSERT INTO itinerary_entry(trip_id, date, path_position, zone_id, start_time,
                    planned_minutes, fixed_start, item_kind, item_name)
                VALUES (1, DATE '2026-09-02' + :alternativeCount, 1, 'Europe/Belgrade', TIME '11:00',
                    30, false, 'OTHER', 'Departure stop'),
                    (1, DATE '2026-09-02' + :alternativeCount, 2, 'Europe/Paris', TIME '13:00',
                    30, false, 'OTHER', 'Arrival stop');
                WITH connected AS (
                    UPDATE itinerary_entry entry SET transfer_to_entry_id = following.id, transfer_destination_zone = 'Europe/Paris'
                    FROM itinerary_entry following WHERE entry.trip_id = 1 AND following.trip_id = 1
                        AND entry.alternative_id IS NULL AND following.alternative_id IS NULL
                        AND entry.path_position = 1 AND following.path_position = 2 AND entry.date = following.date
                    RETURNING entry.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'TRAIN', 30 FROM connected;
                UPDATE trip_attraction SET visit_duration_min_minutes = 5, visit_duration_max_minutes = 5 WHERE attraction_id = :draftAttraction;
                """).setParameter("draftAttraction", draftAttraction)
                .setParameter("alternativeCount", alternativeCount).executeUpdate();
        var path = (Long) entityManager.createNativeQuery("""
                SELECT alternative_id FROM multi_date_alternative WHERE departure_date = DATE '2026-09-02'
                """).getSingleResult();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[*].entries[*].outgoingTransfer", hasSize(alternativeCount + 1)));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-02").param("toDate", "2026-10-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays.length()").value(alternativeCount + 1));
        assertReadOnlySelectCount(1);
        resetSqlStatementCounts();

        var insertion = new ScheduleAttractionRequest(draftAttraction, LocalDate.of(2026, 9, 3), "00:20",
                null, null, null, null, path);
        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(insertion)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.transfersToRemove.length()").value(1));
        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void tripShiftImpactUsesOneSelectRegardlessOfEntryCount(int entryCount) throws Exception {
        seedTripShiftContents(entryCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2026-09-03").param("toDate", "2026-10-02"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays[0].entries.length()").value(entryCount));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void applyingAnOverlappingTripShiftKeepsItsSqlBudget(int entryCount) throws Exception {
        seedTripShiftContents(entryCount);
        var targetStart = LocalDate.parse("2026-09-03");
        var targetEnd = LocalDate.parse("2026-10-02");
        var preview = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", targetStart.toString()).param("toDate", targetEnd.toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var confirmation = mapper.readTree(preview).required("confirmation").asString();
        var request = new UpdateTripRangeRequest(targetStart, targetEnd, null, null, null, confirmation);
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/range").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(5);
        assertInsertCount(0);
        assertUpdateCount(60 + entryCount + 2);
        assertDeleteCount(0);
    }

    private void seedTripShiftContents(int entryCount) {
        seedItineraryWithGroupedAttractions(entryCount);
        entityManager.createNativeQuery("""
                UPDATE trip SET name = 'Itinerary to shift' WHERE id = 1;
                UPDATE itinerary SET last_checked_at = '2026-08-31T09:00:00Z' WHERE trip_id = 1;
                UPDATE itinerary_day SET note = 'Pack the tickets'
                WHERE trip_id = 1 AND date = DATE '2026-09-02';
                WITH connected AS (
                    UPDATE itinerary_entry SET transfer_to_entry_id = following.id,
                        transfer_note = 'Route to the next stop', transfer_destination_zone = 'Europe/Rome'
                    FROM itinerary_entry following
                    WHERE itinerary_entry.trip_id = 1 AND following.trip_id = 1
                        AND following.path_position = itinerary_entry.path_position + 1
                    RETURNING itinerary_entry.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'BUS', 5 FROM connected;
                UPDATE itinerary_entry SET zone_id = 'Europe/Rome'
                WHERE trip_id = 1 AND path_position > 1;
                UPDATE itinerary_entry SET start_time = TIME '04:00' + (path_position - 1) * INTERVAL '40 minutes'
                WHERE trip_id = 1;
                """).executeUpdate();
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void entrySummariesUseOneSelectRegardlessOfEntryCount(int entryCount) {
        seedItineraryWithEntries(entryCount);
        resetSqlStatementCounts();

        var entries = itineraryRepo.findEntrySummariesByTripId(1L);

        assertThat(entries).hasSize(entryCount);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryAndOnDemandCatalogueDetailsKeepTheirSelectBudgets(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").exists())
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").exists())
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(1));

        assertReadOnlySelectCount(1);
        assertCatalogueDetailsUseOneSelect(1);
        assertCatalogueDetailsUseOneSelect(entryCount + 1L);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryReadWithPendingChangeNoticesStillUsesOneSelect(int noticeCount) throws Exception {
        seedItineraryWithEntries(noticeCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET last_checked_at = '2026-08-31T09:00:00Z' WHERE trip_id = 1
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changeNotices.length()").value(noticeCount));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryReadWithWatchedSourceNoticesUsesOneSelect(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET working_hours_calendar = CAST(:calendar AS JSONB),
                    visit_duration_min_minutes = 45, visit_duration_max_minutes = 60
                WHERE trip_id = 1 AND attraction_id <= :entryCount;
                UPDATE attraction SET tip = 'Updated tip ' || id WHERE id <= :entryCount;
                """).setParameter("entryCount", entryCount)
                .setParameter("calendar", WorkingHoursFixtures.json(WorkingHoursFixtures.daily("08:00", "20:00"))).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changeNotices.length()").value(entryCount))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges.length()").value(3));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryReadWithCurrentConditionWarningsUsesOneSelect(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE attraction SET permanently_closed_at = '2026-08-31T09:00:00' WHERE id <= :entryCount;
                UPDATE trip_attraction SET visit_duration_min_minutes = 180, visit_duration_max_minutes = 240
                WHERE trip_id = 1 AND attraction_id <= :entryCount;
                """).setParameter("entryCount", entryCount).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[1].entries[0].warnings").isNotEmpty());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @CsvSource({"3, 0", "3, 1", "30, 0", "30, 1"})
    void itineraryReadAndEntryRemovalWithMultiStepTransfersUseOneSelectEach(int entryCount, int transferMinutes) throws Exception {
        seedItineraryWithTransfers(entryCount, transferMinutes);
        entityManager.createNativeQuery("""
                UPDATE itinerary_transfer_step step SET distance_km = 0.125
                FROM itinerary_entry departure WHERE departure.id = step.from_entry_id AND departure.trip_id = 1;
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes, distance_km)
                SELECT step.from_entry_id, 2, 'BUS', 0, 0.5
                FROM itinerary_transfer_step step JOIN itinerary_entry departure ON departure.id = step.from_entry_id
                WHERE departure.trip_id = 1
                """).executeUpdate();
        resetSqlStatementCounts();

        var response = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[1].entries[0].outgoingTransfer.steps.length()").value(2))
                .andExpect(jsonPath("$.days[1].statistics.walkingDistanceKm").exists())
                .andReturn().getResponse().getContentAsString();

        assertReadOnlySelectCount(1);
        var entries = mapper.readValue(response, GetItineraryResponse.class).days().get(1).entries();
        var removed = entries.get(1);
        var removal = new RemoveItineraryEntryRequest(
                List.of(entries.getFirst().outgoingTransfer(), removed.outgoingTransfer()));
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/1/itinerary/entries/{id}", removed.entryId())
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(removal)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(1);
    }

    @ParameterizedTest(name = "{0}, {1} entries")
    @MethodSource("transferReplacementCases")
    void transferReplacementAndItineraryReadEachUseOneSelect(String scenario, int entryCount,
            List<ItineraryTransferStepDTO> before, List<ItineraryTransferStepDTO> after,
            int inserts, int deletes) throws Exception {
        seedItineraryWithTransfers(entryCount, 5);
        var first = entryIdAtPosition(1);
        var second = entryIdAtPosition(2);
        entityManager.createNativeQuery("""
                UPDATE itinerary_transfer_step SET minutes = 2, distance_km = 0.125 WHERE from_entry_id <> :edited;
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes, distance_km)
                SELECT from_entry_id, 2, 'BUS', 3, 0.5 FROM itinerary_transfer_step WHERE from_entry_id <> :edited
                """).setParameter("edited", first).executeUpdate();
        var transferUrl = "/trips/1/itinerary/transfers/{from}/{to}";
        var initial = new UpdateItineraryTransferRequest(before, "Use the north exit", null);
        mockMvc.perform(put(transferUrl, first, second).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(initial)))
                .andExpect(status().isNoContent());
        entityManager.flush();
        entityManager.clear();

        var replacement = new UpdateItineraryTransferRequest(after, "Use the south exit", null);
        resetSqlStatementCounts();

        mockMvc.perform(put(transferUrl, first, second)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(replacement)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(inserts);
        assertUpdateCount(1);
        assertDeleteCount(deletes);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[1].entries[0].outgoingTransfer.steps.length()").value(2));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Arguments> transferReplacementCases() {
        var bus = new ItineraryTransferStepDTO(TransferMode.BUS, BigDecimal.valueOf(3), new BigDecimal("0.5"));
        var walk = new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.valueOf(2), new BigDecimal("0.125"));
        var tram = new ItineraryTransferStepDTO(TransferMode.TRAM, BigDecimal.ZERO, null);
        var after = List.of(bus, walk);
        return Stream.of(3, 30).flatMap(count -> Stream.of(
                Arguments.of("Grow the sequence", count, List.of(bus), after, 1, 0),
                Arguments.of("Shrink and reorder", count, List.of(walk, tram, bus), after, 1, 1),
                Arguments.of("Change only the note", count, after, after, 0, 0)));
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryReadWithPendingTimingChangesUsesOneSelect(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET last_checked_at = '2026-08-31T09:00:00Z' WHERE trip_id = 1;
                UPDATE itinerary_entry SET included_in_last_check = true, planned_length_changed_since_check = true
                WHERE trip_id = 1;
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.changeNotices.length()").value(entryCount));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void itineraryReadWithDayNotesAndChangedAttractionNotesUsesOneSelect(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET last_checked_at = '2026-08-31T09:00:00Z' WHERE trip_id = 1;
                UPDATE itinerary_day SET note = 'Reminder for ' || date
                WHERE trip_id = 1 AND date IN ('2026-09-01', '2026-09-02');
                UPDATE itinerary_entry SET included_in_last_check = true WHERE trip_id = 1;
                UPDATE trip_attraction SET note = 'Plan for ' || attraction_id WHERE trip_id = 1;
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].note").exists())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.changeNotices.length()").value(entryCount));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void replacingADayNoteUsesOneSelectAndOneUpdate(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var dayNote = new UpdateItineraryDayNoteRequest("Bring the tickets.");
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/days/2026-09-01/note")
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(dayNote)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
             2 | start          | {"startTime":"07:01"}
            30 | start          | {"startTime":"07:01"}
             2 | end            | {"endDate":"2026-09-02","endTime":"07:31"}
            30 | end            | {"endDate":"2026-09-02","endTime":"07:31"}
             2 | planned-length | {"plannedMinutes":31}
            30 | planned-length | {"plannedMinutes":31}
            """)
    void editingTimingAndPropagatingUsesOneSelect(int entryCount, String field, String request) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 45 WHERE id = 1").executeUpdate();
        var firstEntryId = entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND path_position = 1
                """).getSingleResult();
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/{field}", firstEntryId, field)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(entryCount);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void movingTheLastGroupToAnEarlierStartAndReloadingUseOneSelectEach(int entryCount) throws Exception {
        seedItineraryWithGroupedAttractions(entryCount);
        var lastEntryId = entryIdAtPosition(entryCount);
        var request = new UpdateItineraryEntryStartRequest("04:00");
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/start", lastEntryId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(entryCount);
        assertDeleteCount(0);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions.length()").value(1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void lockingAStartAndReadingItsChangeNoticeUseOneSelectEach(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var firstEntryId = entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND path_position = 1
                """).getSingleResult();
        mockMvc.perform(itineraryCheckRequest()).andExpect(status().isNoContent());
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/fixed-start", firstEntryId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fixedStart":true}
                                """))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.changeNotices.length()").value(1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void rejectingAnAdditionAtAFixedStartUsesTwoSelects(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET fixed_start = true WHERE trip_id = 1 AND path_position = 1
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"attractionId":%d,"date":"2026-09-02","startTime":"07:00"}
                                """.formatted(entryCount + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").exists());

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 2, 30})
    void recordingACheckWithGroupsUsesFourUpdatesOneDeleteAndNoSelects(int entryCount) throws Exception {
        seedItineraryWithGroupedAttractions(entryCount);
        var confirmation = itineraryCheckRequest();
        entityManager.createNativeQuery("""
                UPDATE itinerary_day SET note = 'Reminder for ' || date WHERE trip_id = 1
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(confirmation).andExpect(status().isNoContent());

        assertSelectCount(0);
        assertInsertCount(0);
        assertUpdateCount(4);
        assertDeleteCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void rejectingAStaleCheckOnlySelectsWhetherTheItineraryStillExists(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var confirmation = itineraryCheckRequest();
        entityManager.createNativeQuery("""
                UPDATE attraction SET tip = 'New tip' WHERE id = 1
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(confirmation).andExpect(status().isConflict());

        assertSelectCount(1);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    private MockHttpServletRequestBuilder itineraryCheckRequest() throws Exception {
        var snapshot = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var request = new CheckItineraryRequest(mapper.readValue(snapshot, GetItineraryResponse.class).checkContext());
        return post("/trips/1/itinerary/check").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request));
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void movingAnEntryAndReadingTheOutcomeUseOneSelectEach(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var firstEntryId = entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND path_position = 1
                """).getSingleResult();
        var destination = new MoveItineraryEntryRequest(LocalDate.parse("2026-09-03"), null, null);
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/itinerary/entries/{entryId}/position", firstEntryId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(destination)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[2].entries.length()").value(1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void removingACheckedEntryAndReadingMultipleRemovalSummariesUseOneSelectEach(int size) throws Exception {
        seedItineraryWithEntries(size);
        mockMvc.perform(itineraryCheckRequest()).andExpect(status().isNoContent());
        entityManager.createNativeQuery("""
                INSERT INTO itinerary_entry_removal (trip_id, date, subject)
                SELECT 1, DATE '2026-09-01', 'Former attraction ' || ordinal
                FROM generate_series(1, :count) AS notices(ordinal);
                """).setParameter("count", size - 1).executeUpdate();
        var firstEntryId = entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND path_position = 1
                """).getSingleResult();
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/1/itinerary/entries/{entryId}", firstEntryId)
                        .header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(1);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(1);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(size - 1))
                .andExpect(jsonPath("$.changeNotices.length()").value(size));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}, {1} entries")
    @MethodSource("boardItineraryRemovalWorkflows")
    void previewAndReadAfterBoardItineraryRemovalUseOneSelectEach(String action, int entryCount,
            MockHttpServletRequestBuilder request, Function<ItineraryRemovalRequest, Object> body,
            int writeSelects, int writeUpdates, int writeDeletes) throws Exception {
        seedItineraryWithEntries(entryCount);
        mockMvc.perform(itineraryCheckRequest()).andExpect(status().isNoContent());
        resetSqlStatementCounts();

        var preview = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(1))
                .andReturn().getResponse().getContentAsString();

        assertReadOnlySelectCount(1);
        var entry = mapper.readValue(preview, GetItineraryResponse.class).days().get(1).entries().getFirst();
        var itineraryRemoval = new ItineraryRemovalRequest(entry.entryId());
        resetSqlStatementCounts();

        mockMvc.perform(request.header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body.apply(itineraryRemoval))))
                .andExpect(status().isNoContent());

        assertSelectCount(writeSelects);
        assertInsertCount(1);
        assertUpdateCount(writeUpdates);
        assertDeleteCount(writeDeletes);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].entries.length()").value(entryCount - 1))
                .andExpect(jsonPath("$.changeNotices.length()").value(1));

        assertReadOnlySelectCount(1);
    }

    private static Stream<Arguments> boardItineraryRemovalWorkflows() {
        return Stream.of(2, 30).flatMap(size -> Stream.of(
                boardRemovalWorkflow("Remove from trip", size, delete("/trips/1/attractions/1"),
                        itineraryRemoval -> itineraryRemoval, 1, 1, 2),
                boardRemovalWorkflow("Move to Excluded", size, put("/trips/1/board/attractions/1"),
                        itineraryRemoval -> new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, itineraryRemoval), 4, 2, 1),
                boardRemovalWorkflow("Set group to Excluded", size, put("/trips/1/attractions/1/group"),
                        itineraryRemoval -> new UpdateAttractionGroupRequest(TripAttractionGroupDTO.EXCLUDED, itineraryRemoval), 4, 2, 1)));
    }

    private static Arguments boardRemovalWorkflow(String action, int size, MockHttpServletRequestBuilder request,
            Function<ItineraryRemovalRequest, Object> body, int selects, int updates, int deletes) {
        return Arguments.of(action, size, request, body, selects, updates, deletes);
    }

    @ParameterizedTest
    @CsvSource({"2, false", "30, false", "2, true", "30, true"})
    void itineraryReadWithRepeatedClocksStillUsesOneSelect(int entryCount, boolean secondOccurrence) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, entryCount + 1);
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_start_date = DATE '2026-10-25', trip_end_date = DATE '2026-10-25' WHERE id = 1;
                INSERT INTO itinerary(trip_id, time_zone) VALUES (1, 'Europe/Belgrade');
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, DATE '2026-10-25');
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, second_start_occurrence, planned_minutes, fixed_start)
                SELECT 1, DATE '2026-10-25', position, position, 'Europe/Belgrade',
                    TIME '02:30', :secondOccurrence, 30, false
                FROM generate_series(1, :size) AS entries(position);
                """).setParameter("size", entryCount).setParameter("secondOccurrence", secondOccurrence).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].entries.length()").value(entryCount))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").exists())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").exists())
                .andExpect(jsonPath("$.unscheduledAttractions.length()").value(1));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void schedulingWithMissingInputsUsesTwoSelectsAndDoesNotWrite(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"attractionId":%d,"date":"2026-09-03"}
                                """.formatted(entryCount + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.schedulingInputs").exists());

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void anAttractionMissingFromTheTripUsesTwoSelectsAndDoesNotWrite(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var attractionNotOnBoard = entryCount + 2;
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"attractionId":%d,"date":"2026-09-03"}
                                """.formatted(attractionNotOnBoard)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").exists());

        assertReadOnlySelectCount(2);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void tripOverviewWithEntriesStillUsesOneSelect(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasItineraryEntries").exists());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void tripOverviewWithOnlyDayNotesStillUsesOneSelect(int noteCount) throws Exception {
        seedSchedulingBoard(noteCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary_day SET note = 'Reminder for ' || date
                WHERE trip_id = 1 AND date < DATE '2026-09-01' + :noteCount
                """).setParameter("noteCount", noteCount).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasItineraryDayNotes").exists());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void appendingAnEntryUsesTwoSelects(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var intent = """
                {"attractionId":%d,"date":"2026-09-02","startTime":"22:00"}
                """.formatted(entryCount + 1);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(intent))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void insertingBeforeSavedEntriesUsesTwoBulkUpdatesAndTwoSelects(int entryCount) throws Exception {
        seedItineraryWithEntries(entryCount);
        var intent = """
                {"attractionId":%d,"date":"2026-09-02","startTime":"04:00"}
                """.formatted(entryCount + 1);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(intent))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(2);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void firstEntryWithSourceCorrectionHasABoundedSqlBudget(int boardSize) throws Exception {
        seedSchedulingBoard(boardSize);
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = NULL, visit_duration_max_minutes = NULL WHERE id = 1").executeUpdate();
        var intent = new ScheduleAttractionRequest(1L, LocalDate.parse("2026-09-02"), "09:00", "Europe/Belgrade",
                new VisitDurationDTO(30, 45));
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(intent)))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(4);
        assertInsertCount(1);
        assertUpdateCount(2);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {2, 30})
    void aRepeatedStartUsesTwoSelects(int boardSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_start_date = DATE '2026-10-25', trip_end_date = DATE '2026-10-25' WHERE id = 1;
                UPDATE attraction SET city_id = NULL WHERE id = 2;
                INSERT INTO itinerary(trip_id, time_zone) VALUES (1, 'Europe/Belgrade');
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, DATE '2026-10-25');
                """).executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"attractionId":1,"date":"2026-10-25","startTime":"02:30"}
                                """))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(2);
        assertInsertCount(1);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }

    private void seedItineraryWithEntries(int entryCount) {
        seedSchedulingBoard(entryCount + 1);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade' WHERE trip_id = 1;
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                SELECT 1, DATE '2026-09-02', position, position, 'Europe/Belgrade',
                    TIME '07:00' + (position - 1) * INTERVAL '30 minutes', 30, false
                FROM generate_series(1, :size) AS entries(position);
                """).setParameter("size", entryCount).executeUpdate();
    }

    private void seedItineraryWithGroupedAttractions(int hostCount) {
        seedItineraryWithGroupedAttractions(hostCount, 0);
    }

    private void seedItineraryWithMealGroups(int mealCount) {
        seedSchedulingBoard(2 * mealCount + 1);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade' WHERE trip_id = 1;
                UPDATE attraction SET category = 'FOOD' WHERE id BETWEEN 1 AND :count;
                UPDATE attraction SET category = 'DRINK' WHERE id BETWEEN :count + 1 AND 2 * :count;
                INSERT INTO itinerary_entry(trip_id, date, path_position, zone_id, start_time, planned_minutes,
                    fixed_start, item_kind, item_name, item_note)
                SELECT 1, DATE '2026-09-02', position, 'Europe/Belgrade', TIME '07:00' + position * INTERVAL '30 minutes',
                    30, false, 'MEAL', 'Restaurant ' || position, 'Reservation ' || position
                FROM generate_series(1, :count) AS meals(position);
                INSERT INTO itinerary_grouped_attraction(trip_id, attraction_id, host_entry_id, member_position, contribution_minutes)
                SELECT 1, meal.path_position + member.id_offset, meal.id, member.position, 0
                FROM itinerary_entry meal CROSS JOIN (VALUES (1, 0), (2, :count)) AS member(position, id_offset)
                WHERE meal.trip_id = 1;
                """).setParameter("count", mealCount).executeUpdate();
    }

    private void seedItineraryWithGroupedAttractions(int hostCount, int extraMemberCount) {
        seedSchedulingBoard(2 * hostCount + 1 + extraMemberCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade' WHERE trip_id = 1;
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                SELECT 1, DATE '2026-09-02', position, position, 'Europe/Belgrade',
                    TIME '05:00' + (position - 1) * INTERVAL '35 minutes', 35, false
                FROM generate_series(1, :hostCount) AS entries(position);
                INSERT INTO itinerary_grouped_attraction(trip_id, attraction_id, host_entry_id, member_position, contribution_minutes)
                SELECT 1, attraction_id + :hostCount, id, 1, 5 FROM itinerary_entry WHERE trip_id = 1;
                INSERT INTO itinerary_grouped_attraction(trip_id, attraction_id, host_entry_id, member_position, contribution_minutes)
                SELECT 1, 2 * :hostCount + 1 + extra.position, host.id, extra.position + 1, 0
                FROM itinerary_entry host CROSS JOIN generate_series(1, :extraMembers) AS extra(position)
                WHERE host.trip_id = 1 AND host.path_position = :hostCount;
                UPDATE trip_attraction SET note = 'Updated member note ' || attraction_id
                WHERE trip_id = 1 AND attraction_id > :hostCount;
                """).setParameter("hostCount", hostCount).setParameter("extraMembers", extraMemberCount).executeUpdate();
    }

    private long entryIdAtPosition(int position) {
        return (Long) entityManager.createNativeQuery("""
                SELECT id FROM itinerary_entry WHERE trip_id = 1 AND path_position = :position
                """).setParameter("position", position).getSingleResult();
    }

    private void seedItineraryWithTransfers(int entryCount, int transferMinutes) {
        seedItineraryWithEntries(entryCount);
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET start_time =
                    TIME '07:00' + (path_position - 1) * (:minutes + 30) * INTERVAL '1 minute'
                WHERE trip_id = 1;
                WITH neighbours AS (
                    SELECT id, lead(id) OVER (ORDER BY path_position) AS next_id
                    FROM itinerary_entry WHERE trip_id = 1
                ), connected AS (
                    UPDATE itinerary_entry entry SET transfer_to_entry_id = neighbours.next_id, transfer_note = 'Route ' || entry.id
                    FROM neighbours WHERE neighbours.id = entry.id AND neighbours.next_id IS NOT NULL
                    RETURNING entry.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'WALKING', :minutes FROM connected
                """).setParameter("minutes", transferMinutes).executeUpdate();
    }

    private void seedSchedulingBoard(int boardSize) {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        entityManager.createNativeQuery("""
                UPDATE attraction SET city_id = NULL WHERE id = 2;
                INSERT INTO itinerary(trip_id) VALUES (1);
                INSERT INTO itinerary_day(trip_id, date)
                SELECT 1, DATE '2026-09-01' + day_offset FROM generate_series(0, 29) AS days(day_offset);
                """).executeUpdate();
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void prepareAdditionUsesFourSelectsRegardlessOfBoardSize(int boardSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize + 1);
        var addedId = boardSize + 1L;
        entityManager.createNativeQuery("DELETE FROM trip_attraction WHERE attraction_id = :id")
                .setParameter("id", addedId).executeUpdate();
        entityManager.createNativeQuery("SELECT setval('trip_attraction_id_seq', :lastId)")
                .setParameter("lastId", addedId).getSingleResult();
        var request = new AddAttractionUnderTripRequest(addedId, TripAttractionGroupDTO.PRIMARY);
        var json = mapper.writeValueAsString(request);
        resetSqlStatementCounts();

        mockMvc.perform(post("/trips/1/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isNoContent());

        assertSelectCount(4);
        assertInsertCount(1);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void prepareRemovalUsesNoSelectsRegardlessOfBoardSize(int boardSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        resetSqlStatementCounts();

        mockMvc.perform(delete("/trips/1/attractions/1").header("x-api-version", "1"))
                .andExpect(status().isNoContent());

        assertSelectCount(0);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(1);
    }

    @ParameterizedTest(name = "{0}, {1} attractions")
    @MethodSource("groupChangesWithoutItineraryRemoval")
    void prepareGroupChangeUsesThreeSelectsRegardlessOfBoardSize(String action, int boardSize,
            MockHttpServletRequestBuilder request, Object body) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        resetSqlStatementCounts();

        mockMvc.perform(request.header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(body)))
                .andExpect(status().isNoContent());

        assertSelectCount(3);
        assertInsertCount(0);
        assertUpdateCount(2);
        assertDeleteCount(0);
    }

    private static Stream<Arguments> groupChangesWithoutItineraryRemoval() {
        return Stream.of(1, 20).flatMap(size -> Stream.of(
                Arguments.of("Move to Secondary", size, put("/trips/1/board/attractions/1"),
                        new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.SECONDARY, null, null)),
                Arguments.of("Set group to Secondary", size, put("/trips/1/attractions/1/group"),
                        new UpdateAttractionGroupRequest(TripAttractionGroupDTO.SECONDARY))));
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 20})
    void prepareMoveBetweenNeighborsUsesSevenSelectsRegardlessOfBoardSize(int boardSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, boardSize);
        entityManager.createNativeQuery("UPDATE attraction SET city_id = 1 WHERE id IN (1, 2, 3)")
                .executeUpdate();
        resetSqlStatementCounts();

        mockMvc.perform(put("/trips/1/board/attractions/3").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"targetGroup": "PRIMARY", "previousAttractionId": 1, "nextAttractionId": 2}
                                """))
                .andExpect(status().isNoContent());
        entityManager.flush();

        assertSelectCount(7);
        assertInsertCount(0);
        assertUpdateCount(1);
        assertDeleteCount(0);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void tripMetadataUsesOneSelectRegardlessOfBoardSize(int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, resultSize);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips/1").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tripId").exists());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 20})
    void tripDateLookupUsesOneSelectRegardlessOfResultSize(int resultSize) throws Exception {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, resultSize);
        resetSqlStatementCounts();

        mockMvc.perform(get("/trips").param("date", "2026-09-15").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void bucketListRegionAndTripMappingUsesOneSelect(int resultSize) {
        KeysetTestFixtures.linkBucketListItemsToRegionsAndTrips(entityManager);
        resetSqlStatementCounts();

        var items = bucketListItemRepo.findAllOrderByOldest(BucketListStatusFilter.ALL, Limit.of(resultSize)).stream()
                .map(GetBucketListItemResponse::from).toList();

        assertThat(items).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void bucketListCityAndTripMappingUsesOneSelect(int resultSize) {
        entityManager.createNativeQuery("""
                UPDATE bucket_list_item
                SET completed_on = (SELECT trip_end_date FROM trip WHERE trip.id = bucket_list_item.id),
                    would_repeat = false, city_id = id, trip_id = id
                """).executeUpdate();
        resetSqlStatementCounts();

        var items = bucketListItemRepo.findAllOrderByOldest(BucketListStatusFilter.ALL, Limit.of(resultSize)).stream()
                .map(GetBucketListItemResponse::from).toList();

        assertThat(items).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @Test
    void bucketListMappingWithMixedOptionalRelationshipsUsesOneSelect() {
        KeysetTestFixtures.populateBucketListDetails(entityManager);
        resetSqlStatementCounts();

        var items = bucketListItemRepo.findAllOrderByOldest(BucketListStatusFilter.ALL, Limit.of(3)).stream()
                .map(GetBucketListItemResponse::from).toList();

        assertThat(items).hasSize(3);
        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @CsvSource({
            "/bucket-list/items?sd=ASC, 2",
            "/bucket-list/items?sd=DESC, 2",
            "/bucket-list/items?sd=ASC&itemId=2&updatedOn=2025-12-20T10:00:01, 1",
            "/bucket-list/items?sd=DESC&itemId=2&updatedOn=2025-12-20T10:00:01, 1"
    })
    void linkedBucketListPagesUseOneSelect(String path, int resultSize) throws Exception {
        KeysetTestFixtures.linkBucketListItemsToRegionsAndTrips(entityManager);
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @CsvSource({
            "/bucket-list/items?status=ALL, 2",
            "/bucket-list/items?status=TODO, 1",
            "/bucket-list/items?status=COMPLETED, 2",
            "/bucket-list/items?status=COMPLETED&sd=ASC&itemId=1&updatedOn=2025-12-20T10:00:00, 1"
    })
    void filteredBucketListPagesUseOneSelect(String path, int resultSize) throws Exception {
        KeysetTestFixtures.prepareMixedBucketListItems(entityManager);
        resetSqlStatementCounts();

        mockMvc.perform(get(path).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(resultSize));

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{2} {3}, generated {0}, page size {1}")
    @CsvSource({
            "6, 1, TODO, ASC", "6, 1, TODO, DESC",
            "6, 1, COMPLETED, ASC", "6, 1, COMPLETED, DESC",
            "44, 20, TODO, ASC", "44, 20, TODO, DESC",
            "44, 20, COMPLETED, ASC", "44, 20, COMPLETED, DESC"
    })
    void initialFilteredBucketListContentAndCountersUseTwoSelects(
            int generatedSize, int pageSize, BucketListStatusFilter filter, String direction) throws Exception {
        KeysetTestFixtures.insertMixedBucketListDataset(entityManager, generatedSize);
        var mvc = KeysetTestFixtures.mockMvc(context, pageSize);
        resetSqlStatementCounts();

        mvc.perform(get("/bucket-list/items")
                        .param("status", filter.name()).param("sd", direction)
                        .header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(pageSize));
        mvc.perform(get("/bucket-list/items/counts").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.all").isNumber());

        assertReadOnlySelectCount(2);
    }

    @Test
    void bucketListCountersUseOneAggregateSelect() throws Exception {
        KeysetTestFixtures.prepareMixedBucketListItems(entityManager);
        resetSqlStatementCounts();

        mockMvc.perform(get("/bucket-list/items/counts").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.all").isNumber());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest(name = "{0}, page size {1}, results {2}")
    @CsvSource({
            "ALL, 1, 1", "ALL, 2, 2", "ALL, 20, 20", "ALL, 100, 43",
            "TODO, 1, 1", "TODO, 2, 2", "TODO, 20, 20", "TODO, 100, 23",
            "COMPLETED, 1, 1", "COMPLETED, 2, 2", "COMPLETED, 20, 20", "COMPLETED, 100, 20"
    })
    void largeFilteredBucketListMappingUsesOneSelect(BucketListStatusFilter filter, int pageSize, int resultSize) {
        KeysetTestFixtures.insertMixedBucketListDataset(entityManager, 40);
        resetSqlStatementCounts();

        var items = bucketListItemRepo.findAllOrderByOldest(filter, Limit.of(pageSize)).stream()
                .map(GetBucketListItemResponse::from).toList();

        assertThat(items).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @Test
    void largeBucketListCountersUseOneAggregateSelect() throws Exception {
        KeysetTestFixtures.insertMixedBucketListDataset(entityManager, 40);
        resetSqlStatementCounts();

        mockMvc.perform(get("/bucket-list/items/counts").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.all").isNumber());

        assertReadOnlySelectCount(1);
    }

    @ParameterizedTest
    @CsvSource({
            "COUNTRY, 3",
            "CONTINENT, 3",
            "REGION, 3",
            "CITY, 3",
            "ATTRACTION, 3",
            "MAIN_ATTRACTION, 1",
            "INFORMATION_PROVIDER, 3"
    })
    void suggestionsUseOneSelect(SearchInElement searchIn, int resultSize) {
        resetSqlStatementCounts();

        var suggestions = searchService.suggestNames("test", searchIn, null);

        assertThat(suggestions).hasSize(resultSize);
        assertReadOnlySelectCount(1);
    }

    @Test
    void countryVisitSummariesUseTwoSelects() {
        resetSqlStatementCounts();

        var summaries = tripService.getCountryVisitSummaries();

        assertThat(summaries).hasSize(3);
        assertReadOnlySelectCount(2);
    }

    @Test
    void visitHistoryUsesOneSelect() {
        resetSqlStatementCounts();

        var visits = tripService.getVisitHistory(1L, List.of(1L, 2L, 3L));

        assertThat(visits).hasSize(1);
        assertReadOnlySelectCount(1);
    }

    private static void assertReadOnlySelectCount(int expectedCount) {
        assertSelectCount(expectedCount);
        assertInsertCount(0);
        assertUpdateCount(0);
        assertDeleteCount(0);
    }
}
