package com.triptrove.manager;

import com.jayway.jsonpath.JsonPath;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.triptrove.manager.application.dto.*;
import com.triptrove.manager.application.dto.error.ErrorCodeResponse;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.Rating;
import com.triptrove.manager.domain.model.TripAttractionGroup;
import com.triptrove.manager.domain.model.TripAttractionStatus;
import com.triptrove.manager.domain.repo.AttractionRepo;
import com.triptrove.manager.domain.repo.TripAttractionRepo;
import com.triptrove.manager.domain.repo.TripRepo;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.Month;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Transactional
@AutoConfigureMockMvc
@Sql(value = "/db/attractions-test-data.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
public class TripTest extends AbstractIntegrationTest {
    private final static ObjectMapper mapper = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private TripRepo tripRepo;

    @Autowired
    private AttractionRepo attractionRepo;

    @Autowired
    private TripAttractionRepo tripAttractionRepo;

    @BeforeAll
    static void setupAll() {
        mapper.registerModule(new JavaTimeModule());
    }

    private record InvalidFieldSize(String attractionName, String attractionAddress, String tip, String infoFrom,
                                    String[] errorMessages) {
    }

    @BeforeAll
    static void setup() {
        mapper.registerModule(new JavaTimeModule());
    }

    @Test
    void tripShouldBeReturnedInThreePagesInDescendingOrderWhenNoOrderIsSent() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripResponse[] response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(2);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2025, Month.DECEMBER, 14));
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2025, Month.DECEMBER, 17));
        assertThat(response[1].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[1].fromDate()).isEqualTo(LocalDate.of(2025, Month.OCTOBER, 14));
        assertThat(response[1].toDate()).isEqualTo(LocalDate.of(2025, Month.OCTOBER, 19));

        jsonResponse = mockMvc.perform(get("/trips").contentType(MediaType.APPLICATION_JSON).param("tripId", response[1].tripId().toString()).param("updatedOn", response[1].changedOn().toString()).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(2);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 10));
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 19));
        assertThat(response[1].tripName()).isEqualTo("Test trip name 3");
        assertThat(response[1].toDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 23));
        assertThat(response[1].fromDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 12));

        jsonResponse = mockMvc.perform(get("/trips").contentType(MediaType.APPLICATION_JSON).param("tripId", response[1].tripId().toString()).param("updatedOn", response[1].changedOn().toString()).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 1");
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2024, Month.SEPTEMBER, 2));
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2024, Month.AUGUST, 20));
    }

    @Test
    void tripShouldBeReturnedInThreePagesInAscendingOrderWhenASCOrderIsSent() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips").param("sd", "ASC").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripResponse[] response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(2);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 1");
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2024, Month.SEPTEMBER, 2));
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2024, Month.AUGUST, 20));
        assertThat(response[1].tripName()).isEqualTo("Test trip name 3");
        assertThat(response[1].toDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 23));
        assertThat(response[1].fromDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 12));


        jsonResponse = mockMvc.perform(get("/trips").contentType(MediaType.APPLICATION_JSON).param("sd", "ASC").param("tripId", response[1].tripId().toString()).param("updatedOn", response[1].changedOn().toString()).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(2);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 10));
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 19));
        assertThat(response[1].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[1].fromDate()).isEqualTo(LocalDate.of(2025, Month.OCTOBER, 14));
        assertThat(response[1].toDate()).isEqualTo(LocalDate.of(2025, Month.OCTOBER, 19));

        jsonResponse = mockMvc.perform(get("/trips").contentType(MediaType.APPLICATION_JSON).param("sd", "ASC").param("tripId", response[1].tripId().toString()).param("updatedOn", response[1].changedOn().toString()).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].tripName()).isEqualTo("Test trip name 2");
        assertThat(response[0].fromDate()).isEqualTo(LocalDate.of(2025, Month.DECEMBER, 14));
        assertThat(response[0].toDate()).isEqualTo(LocalDate.of(2025, Month.DECEMBER, 17));
    }

    @Test
    void tripsContainingDateShouldBeReturnedWithoutPagination() throws Exception {
        var selectedDate = LocalDate.of(2025, Month.SEPTEMBER, 15);

        var jsonResponse = mockMvc.perform(get("/trips").param("date", selectedDate.toString()).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripResponse[] response = mapper.readValue(jsonResponse, GetTripResponse[].class);
        assertThat(response).hasSize(2).allSatisfy(trip -> {
            assertThat(trip.fromDate()).isBeforeOrEqualTo(selectedDate);
            assertThat(trip.toDate()).isAfterOrEqualTo(selectedDate);
        });
        assertThat(response).extracting(GetTripResponse::tripName).containsExactlyInAnyOrder("Test trip name 2", "Test trip name 3");
    }

    @Test
    void tripShouldBeSuccessfullySavedWhenNameAndRangeIsNotPresent() throws Exception {
        String tripName = "Test trip name";
        var request = new SaveTripRequest(tripName, LocalDate.now().minusDays(10), LocalDate.now());

        mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isCreated()).andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/trips/" + tripRepo.findByName(tripName).getFirst().getId()));

        assertThat(tripRepo.findByName(tripName).getFirst().getName()).isEqualTo(tripName);
    }

    @Test
    void tripShouldBeSuccessfullySavedWhenNameIsAlreadyPresentButUnderDifferentRange() throws Exception {
        String tripName = "Test trip name 1";
        var request = new SaveTripRequest(tripName, LocalDate.now().minusDays(10), LocalDate.now());

        var location = mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON)
                        .header("x-api-version", "1").content(mapper.writeValueAsString(request)))
                .andExpect(status().isCreated()).andExpect(header().exists(HttpHeaders.LOCATION))
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);

        mockMvc.perform(get(location).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tripName").value(tripName))
                .andExpect(jsonPath("$.fromDate").value(request.fromDate().toString()))
                .andExpect(jsonPath("$.toDate").value(request.toDate().toString()));
    }

    @Test
    void tripShouldNotBeSavedWhenNameAndRangeOverlapWithAlreadyAddedTrip() throws Exception {
        String tripName = "Test trip name 1";
        var request = new SaveTripRequest(tripName, LocalDate.of(2024, Month.SEPTEMBER, 1), LocalDate.of(2024, Month.SEPTEMBER, 8));

        var jsonResponse = mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.NAME_CONFLICT);
        assertThat(actual.errorMessage()).isEqualTo("Name 'Test trip name 1' is already in use. Please choose another name.");
    }

    private record InvalidTripData(String tripName, LocalDate fromDate, LocalDate toDate, String[] errorMessages) {
    }

    @ParameterizedTest
    @MethodSource({"provideInvalidTripName", "provideInvalidTripRangeData"})
    void tripShouldNotBeSavedWhenTripDetailsAreIncorrect(InvalidTripData input) throws Exception {
        var request = new SaveTripRequest(input.tripName, input.fromDate, input.toDate);

        var jsonResponse = mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage().substring(1, actual.errorMessage().length() - 1)).isEqualTo(input.errorMessages()[0]);
    }

    @Test
    void shouldReturnTripWhenGivenIdIsPresent() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 1).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        var response = mapper.readValue(jsonResponse, GetTripOverviewResponse.class);
        assertThat(response.tripName()).isEqualTo("Test trip name 1");
        assertThat(response.fromDate()).isEqualTo(LocalDate.of(2024, Month.AUGUST, 20));
        assertThat(response.toDate()).isEqualTo(LocalDate.of(2024, Month.SEPTEMBER, 2));
        assertThat(response.archived()).isTrue();
    }

    @Test
    void shouldReturnNotFoundWhenGivenIdIsNotPresent() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 100).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void shouldUpdateTripNameWhenNewNameUnderPresentedRangeIsNotPresent() throws Exception {
        String tripName = "Test trip name 2";
        var request = new UpdateTripNameRequest(tripName);

        mockMvc.perform(put("/trips/" + 1 + "/name").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        assertThat(tripRepo.findByName(tripName).getFirst().getName()).isEqualTo(tripName);
    }

    @Test
    void shouldNotUpdateTripNameWhenTripIdIsUnknown() throws Exception {
        String tripName = "Test trip name 2";
        var request = new UpdateTripNameRequest(tripName);

        var jsonResponse = mockMvc.perform(put("/trips/" + 100 + "/name").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @ParameterizedTest
    @MethodSource("provideInvalidTripName")
    void shouldNotUpdateTripNameWhenTripNameIsIncorrect(InvalidTripData input) throws Exception {
        var request = new UpdateTripNameRequest(input.tripName);

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/name").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage().substring(1, actual.errorMessage().length() - 1)).isEqualTo(input.errorMessages()[0]);
    }

    private static Stream<Arguments> provideInvalidTripName() {
        String[] emptyStringMessage = {"tripName = Trip name may not be null or empty"};
        String[] tooLongNameMessage = {"tripName = Trip name may not be longer then 512"};

        return Stream.of(arguments(Named.of("null name", new InvalidTripData(null, LocalDate.of(2024, Month.SEPTEMBER, 1), LocalDate.of(2024, Month.SEPTEMBER, 8), emptyStringMessage))), arguments(Named.of("empty name", new InvalidTripData("", LocalDate.of(2024, Month.SEPTEMBER, 1), LocalDate.of(2024, Month.SEPTEMBER, 8), emptyStringMessage))), arguments(Named.of("blank name", new InvalidTripData("      ", LocalDate.of(2024, Month.SEPTEMBER, 1), LocalDate.of(2024, Month.SEPTEMBER, 8), emptyStringMessage))), arguments(Named.of("Too long name", new InvalidTripData("abcd".repeat(128) + "e", LocalDate.of(2024, Month.SEPTEMBER, 1), LocalDate.of(2024, Month.SEPTEMBER, 8), tooLongNameMessage))));
    }

    @Test
    void shouldPreventUpdatingTripNameWhenNewTripNameAlreadyExistsUnderGivenRange() throws Exception {
        String tripName = "Test trip name 2";
        var request = new UpdateTripNameRequest(tripName);

        var jsonResponse = mockMvc.perform(put("/trips/" + 3 + "/name").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.NAME_CONFLICT);
        assertThat(actual.errorMessage()).isEqualTo("Name 'Test trip name 2' is already in use. Please choose another name.");
    }

    @Test
    void shouldUpdateTripRangeWhenNewRangeDoesNotOverlapWithSameNamedRanges() throws Exception {
        LocalDate fromDate = LocalDate.now().minusDays(10);
        LocalDate toDate = LocalDate.now().minusDays(2);
        var original = new SaveTripRequest("Trip to reschedule", fromDate.minusDays(30), toDate.minusDays(30));
        var trip = mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON)
                        .header("x-api-version", "1").content(mapper.writeValueAsString(original)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
        var impact = mockMvc.perform(get(trip + "/range/impact").header("x-api-version", "1")
                        .param("fromDate", fromDate.toString()).param("toDate", toDate.toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String confirmation = JsonPath.read(impact, "$.confirmation");
        var request = new UpdateTripRangeRequest(fromDate, toDate, null, null, null, confirmation);

        mockMvc.perform(put(trip + "/range").contentType(MediaType.APPLICATION_JSON)
                        .header("x-api-version", "1").content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get(trip).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fromDate").value(fromDate.toString()))
                .andExpect(jsonPath("$.toDate").value(toDate.toString()));
    }

    @Test
    void shouldNotUpdateTripRangeWhenTripIdIsUnknown() throws Exception {
        LocalDate fromDate = LocalDate.now().minusDays(10);
        LocalDate toDate = LocalDate.now().minusDays(2);
        var request = new UpdateTripRangeRequest(fromDate, toDate);

        var jsonResponse = mockMvc.perform(put("/trips/" + 100 + "/range").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void shouldNotUpdateTripRangeWhenNewRangeOverlapsWithSameNamedRanges() throws Exception {
        LocalDate fromDate = LocalDate.of(2025, Month.OCTOBER, 19);
        LocalDate toDate = LocalDate.of(2025, Month.OCTOBER, 21);
        var request = new UpdateTripRangeRequest(fromDate, toDate);

        var jsonResponse = mockMvc.perform(put("/trips/" + 3 + "/range").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.NAME_CONFLICT);
        assertThat(actual.errorMessage()).isEqualTo("Name 'Test trip name 2' is already in use. Please choose another name.");
    }

    @ParameterizedTest
    @MethodSource("provideInvalidTripRangeData")
    void shouldNotUpdateTripRangeWhenNewRangeIsInvalid(InvalidTripData input) throws Exception {
        var request = new UpdateTripRangeRequest(input.fromDate, input.toDate);

        var jsonResponse = mockMvc.perform(put("/trips/" + 2 + "/range").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage().substring(1, actual.errorMessage().length() - 1)).isEqualTo(input.errorMessages()[0]);
    }

    private static Stream<Arguments> provideInvalidTripRangeData() {
        String[] fromDateNullMessage = {"fromDate = must not be null"};
        String[] toDateNullMessage = {"toDate = must not be null"};
        String[] toDateBeforeFromDateMessage = {"fromDateNotAfterToDate = fromDate must be on or before toDate"};
        String[] dateToEarlyInPastMessage = {"datesNotBefore1960 = Dates must not be before 1960-01-01"};

        return Stream.of(arguments(Named.of("null from date", new InvalidTripData("Test trip name", null, LocalDate.of(2024, Month.SEPTEMBER, 8), fromDateNullMessage))), arguments(Named.of("null to date", new InvalidTripData("Test trip name", LocalDate.of(2024, Month.SEPTEMBER, 1), null, toDateNullMessage))), arguments(Named.of("from date is too far in the past", new InvalidTripData("Test trip name", LocalDate.of(1959, Month.SEPTEMBER, 1), LocalDate.of(1960, Month.JANUARY, 1), dateToEarlyInPastMessage))), arguments(Named.of("from date is after to date", new InvalidTripData("Test trip name", LocalDate.of(2024, Month.SEPTEMBER, 10), LocalDate.of(2024, Month.JANUARY, 1), toDateBeforeFromDateMessage))));
    }

    @Test
    void shouldDeleteTripWhenAllConditionsAreSatisfied() throws Exception {
        assertThat(tripRepo.findById(2L)).isNotEmpty();

        mockMvc.perform(delete("/trips/" + 3).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        assertThat(tripRepo.findById(3L)).isEmpty();
    }

    @Test
    void shouldNotDeleteTripWhenTripIdIsUnknown() throws Exception {
        assertThat(tripRepo.findById(2L)).isNotEmpty();

        var jsonResponse = mockMvc.perform(delete("/trips/" + 100).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void shouldNotDeleteTripWhenTripHasAttractionUnder() throws Exception {
        var jsonResponse = mockMvc.perform(delete("/trips/" + 1).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.RESOURCE_HAS_DEPENDENCIES);
        assertThat(actual.errorMessage()).isEqualTo("This item cannot be deleted because other items depend on it.");
    }

    @Test
    void conditionalDeletionPreservesATripAndItsAttractionsWhenItIsNotEmpty() {
        assertThat(tripRepo.deleteIfEmpty(1L)).isFalse();

        assertThat(tripRepo.existsById(1L)).isTrue();
        assertThat(tripAttractionRepo.existsByTripId(1L)).isTrue();
    }

    @Test
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    @Sql(value = "/db/attractions-test-data.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_METHOD)
    @Sql(value = "/db/attractions-test-data.sql", executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD)
    void rejectedPrepareChangeShouldKeepEarlierConfirmedChanges() throws Exception {
        mockMvc.perform(delete("/trips/1/attractions/1").header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        var confirmed = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        mockMvc.perform(post("/trips/1/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"attractionId": 999, "attractionGroup": "PRIMARY"}
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("OBJECT_NOT_FOUND"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The requested resource '999' could not be found. Please refresh and try again."));

        var afterRejection = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readTree(afterRejection)).isEqualTo(mapper.readTree(confirmed));

        mockMvc.perform(post("/trips/1/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"attractionId": 4, "attractionGroup": "PRIMARY"}
                                """))
                .andExpect(status().isNoContent());

        var saved = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var board = mapper.readValue(saved, GetTripAttractionResponse[].class);
        assertThat(board).extracting(GetTripAttractionResponse::attractionId)
                .containsExactly(2L, 3L, 4L);
        assertThat(List.of(board).subList(0, 2))
                .containsExactly(mapper.readValue(confirmed, GetTripAttractionResponse[].class));
    }

    @Test
    void preparedAttractionsShouldBePositionedWithSeparateMoveRequests() throws Exception {
        entityManager.createNativeQuery("""
                UPDATE attraction SET name = 'Prepare neighbour ' || id,
                    city_id = 1, region_id = 1, country_id = 1
                WHERE id IN (1, 2, 3, 4, 5)
                """).executeUpdate();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET attraction_group = 'PRIMARY', board_position = attraction_id
                WHERE trip_id = 1
                """).executeUpdate();

        mockMvc.perform(delete("/trips/1/attractions/1").header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/trips/1/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"attractionId": 4, "attractionGroup": "PRIMARY"}
                                """))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/1/board/attractions/4").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"targetGroup": "PRIMARY", "previousAttractionId": 2, "nextAttractionId": 3}
                                """))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/trips/1/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"attractionId": 5, "attractionGroup": "PRIMARY"}
                                """))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/1/board/attractions/5").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"targetGroup": "PRIMARY", "previousAttractionId": 4, "nextAttractionId": 3}
                                """))
                .andExpect(status().isNoContent());
        var afterAdditions = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(afterAdditions, GetTripAttractionResponse[].class))
                .extracting(GetTripAttractionResponse::attractionId).containsExactly(2L, 4L, 5L, 3L);

        mockMvc.perform(put("/trips/1/board/attractions/3").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"targetGroup": "PRIMARY", "previousAttractionId": 2, "nextAttractionId": 4}
                                """))
                .andExpect(status().isNoContent());
        var afterMove = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(afterMove, GetTripAttractionResponse[].class))
                .extracting(GetTripAttractionResponse::attractionId).containsExactly(2L, 3L, 4L, 5L);
    }

    @Test
    void prepareChangesShouldSeedMustVisitOnceAndKeepCatalogueTipsOutOfTripNotes() throws Exception {
        var body = """
                {"attractionId": 1, "attractionGroup": "PRIMARY"}
                """;
        mockMvc.perform(post("/trips/3/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/trips/3/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].mustVisit").value(true))
                .andExpect(jsonPath("$[0].note").isEmpty())
                .andExpect(jsonPath("$[0].tip").value("Test tip"));

        mockMvc.perform(put("/trips/3/attractions/1/must-visit").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"mustVisit": false}
                                """))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/3/attractions/1/note").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"note": "Existing trip note"}
                                """))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/3/board/attractions/1").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"targetGroup": "SECONDARY"}
                                """))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/3/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].mustVisit").value(false))
                .andExpect(jsonPath("$[0].note").value("Existing trip note"))
                .andExpect(jsonPath("$[0].tip").value("Test tip"));
    }

    @Test
    void attractionShouldBeAddedUnderTripWhenValidRequestIsSent() throws Exception {
        var request = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(4);
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().getAttraction().getId()).isEqualTo(4);
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().getStatus()).isEqualTo(TripAttractionStatus.PLANNED);
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().getNote()).isNull();
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().getRating()).isNull();
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().isMustVisit()).isEqualTo(false);
    }

    @Test
    void shouldInheritMustVisitFromAttractionWhenAttractionIsAddedUnderTrip() throws Exception {
        var request = new AddAttractionUnderTripRequest(5L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4))
                .andExpect(jsonPath("$[?(@.attractionId == 5)].mustVisit").value(true));
    }

    @Test
    void shouldReturnMustVisitInResponseWhenAttractionIsAddedUnderTrip() throws Exception {
        var addRequest = new AddAttractionUnderTripRequest(5L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        var jsonResponse = mockMvc.perform(get("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        var added = java.util.Arrays.stream(response).filter(r -> r.attractionId().equals(5L)).findFirst().orElseThrow();
        assertThat(added.mustVisit()).isTrue();
    }

    @Test
    void mustVisitShouldNotChangeWhenAttractionMustVisitIsUpdatedAfterBeingAdded() throws Exception {
        var addRequest = new AddAttractionUnderTripRequest(5L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        // Update must visit to false on the trip attraction
        var updateRequest = new UpdateTripAttractionMustVisitRequest(false);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 5 + "/must-visit").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(updateRequest))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(5L)).findFirst().orElseThrow();
        assertThat(tripAttraction.isMustVisit()).isFalse();
        // The base attraction should remain unchanged
        assertThat(tripAttraction.getAttraction().isMustVisit()).isTrue();
    }

    @Test
    void shouldStartWithEmptyTripNoteWhenAttractionWithCatalogueTipIsAdded() throws Exception {
        var request = new AddAttractionUnderTripRequest(1L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 3 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/3/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].attractionId").value(1))
                .andExpect(jsonPath("$[0].note").isEmpty())
                .andExpect(jsonPath("$[0].tip").value("Test tip"));
    }

    @Test
    void shouldReturnEmptyNoteInResponseWhenAttractionIsAddedUnderTrip() throws Exception {
        var addRequest = new AddAttractionUnderTripRequest(1L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 3 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        var jsonResponse = mockMvc.perform(get("/trips/" + 3 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        var added = java.util.Arrays.stream(response).filter(r -> r.attractionId().equals(1L)).findFirst().orElseThrow();
        assertThat(added.note()).isNull();
        assertThat(added.tip()).isEqualTo("Test tip");
    }

    @Test
    void noteShouldNotChangeAttractionTipWhenNoteIsUpdatedAfterBeingAdded() throws Exception {
        var addRequest = new AddAttractionUnderTripRequest(1L, TripAttractionGroupDTO.PRIMARY);

        mockMvc.perform(post("/trips/" + 3 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        // Update note on the trip attraction
        var updateRequest = new UpdateTripAttractionNoteRequest("Custom note");

        mockMvc.perform(put("/trips/" + 3 + "/attractions/" + 1 + "/note").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(updateRequest))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(3L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getNote()).isEqualTo("Custom note");
        // The base attraction tip should remain unchanged
        assertThat(tripAttraction.getAttraction().getTip().orElse(null)).isEqualTo("Test tip");
    }

    @ParameterizedTest
    @MethodSource("provideValidMustVisitValues")
    void mustVisitShouldBeUpdatedWhenValidValueIsProvided(Boolean mustVisit) throws Exception {
        var request = new UpdateTripAttractionMustVisitRequest(mustVisit);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/must-visit").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.isMustVisit()).isEqualTo(mustVisit);
    }

    private static Stream<Arguments> provideValidMustVisitValues() {
        return Stream.of(arguments(Named.of("must visit set to true", true)), arguments(Named.of("must visit set to false", false)));
    }

    @ParameterizedTest
    @MethodSource("provideInvalidMustVisitTargets")
    void mustVisitShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new UpdateTripAttractionMustVisitRequest(false);

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/must-visit").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidMustVisitTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @Test
    void mustVisitShouldNotBeUpdatedWhenValueIsNull() throws Exception {
        var request = new UpdateTripAttractionMustVisitRequest(null);

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/must-visit").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{mustVisit = must not be null}");
    }

    @ParameterizedTest
    @MethodSource("provideValidWouldVisitAgainValues")
    void wouldVisitAgainShouldBeUpdatedWhenValidValueIsProvided(Boolean wouldVisitAgain) throws Exception {
        var request = new UpdateTripAttractionWouldVisitAgainRequest(wouldVisitAgain);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/would-visit-again").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.isWouldVisitAgain()).isEqualTo(wouldVisitAgain);
    }

    private static Stream<Arguments> provideValidWouldVisitAgainValues() {
        return Stream.of(arguments(Named.of("would visit again set to true", true)), arguments(Named.of("would visit again set to false", false)));
    }

    @Test
    void wouldVisitAgainShouldBeReturnedInGetAttractionsResponse() throws Exception {
        var existing = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        existing.setWouldVisitAgain(true);
        tripRepo.save(tripRepo.findById(1L).get());

        var jsonResponse = mockMvc.perform(get("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        var updated = java.util.Arrays.stream(response).filter(r -> r.attractionId().equals(1L)).findFirst().orElseThrow();
        assertThat(updated.wouldVisitAgain()).isTrue();
    }

    @ParameterizedTest
    @MethodSource("provideInvalidWouldVisitAgainTargets")
    void wouldVisitAgainShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new UpdateTripAttractionWouldVisitAgainRequest(false);

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/would-visit-again").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidWouldVisitAgainTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @Test
    void wouldVisitAgainShouldNotBeUpdatedWhenValueIsNull() throws Exception {
        var request = new UpdateTripAttractionWouldVisitAgainRequest(null);

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/would-visit-again").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{wouldVisitAgain = must not be null}");
    }

    @Test
    void wouldVisitAgainShouldBeClearedWhenReviewIsCleared() throws Exception {
        var existing = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        existing.setWouldVisitAgain(true);
        tripRepo.save(tripRepo.findById(1L).get());

        mockMvc.perform(delete("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.isWouldVisitAgain()).isFalse();
    }

    @ParameterizedTest
    @MethodSource("provideInvalidWorkingHoursTargets")
    void workingHoursShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = WorkingHoursFixtures.dailyRequest("09:00", "17:00");

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/working-hours").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidWorkingHoursTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidWorkingHoursRequests")
    void invalidWorkingHoursDoesNotClearOrReplaceTheCalendar(String scenario, Object request,
                                                             String errorMessage) throws Exception {
        var saved = WorkingHoursFixtures.nightMuseum();
        putWorkingHours(new UpdateTripAttractionWorkingHoursRequest(saved));

        mockMvc.perform(put("/trips/1/attractions/1/working-hours")
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(errorMessage));
        entityManager.flush();
        entityManager.clear();

        var response = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readTree(response).at("/0/workingHours")).isEqualTo(mapper.valueToTree(saved));
    }

    private static Stream<Arguments> invalidWorkingHoursRequests() {
        var invalidJson = "Request body must contain valid JSON with the expected field types.";
        var invalidCalendar = "{workingHours.validCalendar = Provide a complete working hours calendar with valid day rules, clocks, admission times and dates}";
        var saved = WorkingHoursFixtures.nightMuseum();
        var closed = new WorkingDayDTO("CLOSED", null);
        return Stream.of(
                arguments("missing workingHours does not mean clear", Map.of(), invalidJson),
                arguments("old hours text", Map.of("workingHours", "09:00-17:00"), invalidJson),
                arguments("missing week", calendarWithout("week"), invalidJson),
                arguments("missing season", calendarWithout("season"), invalidJson),
                arguments("missing exceptions", calendarWithout("exceptions"), invalidJson),
                arguments("incomplete week", new UpdateTripAttractionWorkingHoursRequest(
                        new WorkingHoursDTO(Map.of(DayOfWeek.MONDAY, closed), saved.season(), saved.exceptions())), invalidCalendar),
                arguments("closed with periods", calendarWithMonday(new WorkingDayDTO("CLOSED",
                        List.of(new OpeningPeriodDTO("09:00", "12:00", null, null)))), invalidCalendar),
                arguments("empty periods", calendarWithMonday(new WorkingDayDTO(null, List.of())), invalidCalendar),
                arguments("no day state", calendarWithMonday(new WorkingDayDTO(null, null)), invalidCalendar),
                arguments("numeric day state", calendarWithNumericDayState(), invalidCalendar),
                arguments("missing closing clock", calendarWithMonday(new WorkingDayDTO(null,
                        List.of(new OpeningPeriodDTO("09:00", null, null, null)))), invalidCalendar),
                arguments("24:00 opening clock", calendarWithMonday(new WorkingDayDTO(null,
                        List.of(new OpeningPeriodDTO("24:00", "02:00", null, null)))), invalidCalendar),
                arguments("equal clocks", calendarWithMonday(new WorkingDayDTO(null,
                        List.of(new OpeningPeriodDTO("00:00", "00:00", null, null)))), invalidCalendar),
                arguments("cutoff at closing", calendarWithMonday(new WorkingDayDTO(null,
                        List.of(new OpeningPeriodDTO("20:00", "02:00", null, "02:00")))), invalidCalendar),
                arguments("nonexistent exception date", new UpdateTripAttractionWorkingHoursRequest(
                        new WorkingHoursDTO(saved.week(), saved.season(), Map.of("2027-02-29", closed))), invalidCalendar),
                arguments("non-ISO exception date", new UpdateTripAttractionWorkingHoursRequest(
                        new WorkingHoursDTO(saved.week(), saved.season(), Map.of("2027-7-02", closed))), invalidCalendar),
                arguments("reversed coverage", new UpdateTripAttractionWorkingHoursRequest(
                        new WorkingHoursDTO(saved.week(), new WorkingHoursSeasonDTO("2027-06-24", "2027-06-23",
                                "2027-07-01", saved.season().weekdays()), saved.exceptions())), invalidCalendar),
                arguments("empty seasonal change", new UpdateTripAttractionWorkingHoursRequest(
                        new WorkingHoursDTO(saved.week(), new WorkingHoursSeasonDTO("2027-06-24", "2027-07-06",
                                "2027-07-01", Map.of()), saved.exceptions())), invalidCalendar));
    }

    private static UpdateTripAttractionWorkingHoursRequest calendarWithMonday(WorkingDayDTO monday) {
        var saved = WorkingHoursFixtures.nightMuseum();
        var week = new EnumMap<>(saved.week());
        week.put(DayOfWeek.MONDAY, monday);
        return new UpdateTripAttractionWorkingHoursRequest(new WorkingHoursDTO(week, saved.season(), saved.exceptions()));
    }

    private static Map<String, ObjectNode> calendarWithout(String field) {
        ObjectNode calendar = mapper.valueToTree(WorkingHoursFixtures.nightMuseum());
        calendar.remove(field);
        return Map.of("workingHours", calendar);
    }

    private static Map<String, ObjectNode> calendarWithNumericDayState() {
        ObjectNode calendar = mapper.valueToTree(WorkingHoursFixtures.nightMuseum());
        calendar.withObject("/week").putObject("MONDAY").put("state", 0);
        return Map.of("workingHours", calendar);
    }

    @ParameterizedTest
    @ValueSource(strings = {"00:00", "24:00"})
    void midnightClosesRoundTripAsOneClockAndExplicitNullClears(String midnight) throws Exception {
        initializeItineraryForVisitDurationReadBack();
        var daily = WorkingHoursDTO.from(WorkingHoursFixtures.daily("20:00", "24:00"));
        var week = new EnumMap<>(daily.week());
        week.put(DayOfWeek.MONDAY, new WorkingDayDTO(null, List.of(new OpeningPeriodDTO("20:00", midnight, null, null))));
        putWorkingHours(new UpdateTripAttractionWorkingHoursRequest(new WorkingHoursDTO(week, null, Map.of())));
        entityManager.flush();
        entityManager.clear();

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].workingHours.week.MONDAY.periods[0].closes").value("24:00"))
                .andExpect(jsonPath("$[0].workingHours.season").hasJsonPath());

        putWorkingHours(new UpdateTripAttractionWorkingHoursRequest(null));

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].workingHours").doesNotHaveJsonPath());
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.unscheduledAttractions[0].workingHours").doesNotHaveJsonPath());
    }

    private void putWorkingHours(UpdateTripAttractionWorkingHoursRequest request) throws Exception {
        mockMvc.perform(put("/trips/1/attractions/1/working-hours")
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent()).andExpect(content().string(""));
    }

    @ParameterizedTest
    @CsvSource({"45, 60", "0, 0", "0, 5", "2147483647, 2147483647"})
    void visitDurationRoundTripsThroughBoardAndItinerary(int minMinutes, int maxMinutes) throws Exception {
        initializeItineraryForVisitDurationReadBack();
        putVisitDuration(1, new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(minMinutes, maxMinutes)));
        entityManager.flush();
        entityManager.clear();

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].visitDuration.minMinutes").value(minMinutes))
                .andExpect(jsonPath("$[0].visitDuration.maxMinutes").value(maxMinutes))
                .andExpect(jsonPath("$[0].visitTime").doesNotHaveJsonPath());
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration.minMinutes").value(minMinutes))
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration.maxMinutes").value(maxMinutes));
    }

    @ParameterizedTest
    @MethodSource("provideInvalidVisitTimeTargets")
    void visitDurationShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(120, 120));

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/visit-time").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidVisitTimeTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidDurationRequests")
    void invalidDurationRequestsDoNotClearOrReplaceTheEstimate(String scenario, Map<String, ?> request,
                                                                String errorMessage) throws Exception {
        putVisitDuration(1, new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(45, 60)));

        mockMvc.perform(put("/trips/1/attractions/1/visit-time")
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(errorMessage));
        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].visitDuration.minMinutes").value(45))
                .andExpect(jsonPath("$[0].visitDuration.maxMinutes").value(60));
    }

    private static Stream<Arguments> invalidDurationRequests() {
        var invalidJson = "Request body must contain valid JSON with the expected field types.";
        return Stream.of(
                arguments("missing visitDuration", Map.of(), invalidJson),
                arguments("old visitTime field", Map.of("visitTime", "45m"), invalidJson),
                arguments("text instead of bounds", Map.of("visitDuration", "45m"), invalidJson),
                arguments("missing maximum", Map.of("visitDuration", Map.of("minMinutes", 45)),
                        "{visitDuration.maxMinutes = must not be null}"),
                arguments("null minimum", Map.of("visitDuration", mapper.createObjectNode()
                                .putNull("minMinutes").put("maxMinutes", 60)),
                        "{visitDuration.minMinutes = must not be null}"),
                arguments("fractional minutes", Map.of("visitDuration", Map.of("minMinutes", 2.5, "maxMinutes", 5)), invalidJson),
                arguments("coercible string", Map.of("visitDuration", Map.of("minMinutes", "2", "maxMinutes", 5)), invalidJson),
                arguments("integer overflow", Map.of("visitDuration", Map.of("minMinutes", 2, "maxMinutes", 2147483648L)), invalidJson),
                arguments("negative minutes", Map.of("visitDuration", Map.of("minMinutes", -2, "maxMinutes", 5)),
                        "{visitDuration.minMinutes = must be greater than or equal to 0}"),
                arguments("reversed range", Map.of("visitDuration", Map.of("minMinutes", 60, "maxMinutes", 45)),
                        "{visitDuration.ordered = Maximum visit duration must be at least the minimum}"));
    }

    private void putVisitDuration(long tripId, UpdateTripAttractionVisitTimeRequest request) throws Exception {
        mockMvc.perform(put("/trips/{tripId}/attractions/1/visit-time", tripId)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));
    }

    private void initializeItineraryForVisitDurationReadBack() {
        entityManager.createNativeQuery("""
                INSERT INTO itinerary(trip_id) VALUES (1);
                INSERT INTO itinerary_day(trip_id, date)
                SELECT id, day::date FROM trip
                CROSS JOIN LATERAL generate_series(trip_start_date, trip_end_date, INTERVAL '1 day') day
                WHERE id = 1;
                """).executeUpdate();
    }

    @ParameterizedTest
    @MethodSource("provideValidNoteValues")
    void noteShouldBeUpdatedWhenValidValueIsProvided(String note) throws Exception {
        var request = new UpdateTripAttractionNoteRequest(note);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/note").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getNote()).isEqualTo(note);
    }

    private static Stream<Arguments> provideValidNoteValues() {
        return Stream.of(arguments(Named.of("valid note", "Visit in the morning")), arguments(Named.of("null note", (String) null)));
    }

    @ParameterizedTest
    @MethodSource("provideInvalidNoteTargets")
    void noteShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new UpdateTripAttractionNoteRequest("Visit in the morning");

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/note").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidNoteTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @Test
    void noteShouldNotBeUpdatedWhenValueIsTooLong() throws Exception {
        var request = new UpdateTripAttractionNoteRequest("a".repeat(513));

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/note").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{note = Note may not be longer then 512}");
    }

    @Test
    void attractionShouldNotBeAddedUnderTripWhenInvalidTripIdIsSent() throws Exception {
        var request = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.PRIMARY);

        var jsonResponse = mockMvc.perform(post("/trips/" + 100 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void attractionShouldNotBeAddedUnderTripWhenInvalidAttractionIdIsSent() throws Exception {
        var request = new AddAttractionUnderTripRequest(100L, TripAttractionGroupDTO.PRIMARY);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void attractionShouldNotBeAddedUnderTripWhenItsAlreadyThere() throws Exception {
        var request = new AddAttractionUnderTripRequest(1L, TripAttractionGroupDTO.PRIMARY);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.ATTRACTION_ALREADY_ADDED_TO_TRIP);
        assertThat(actual.errorMessage()).isEqualTo("This attraction is already part of the trip.");
    }

    @Test
    void attractionShouldBeReviewedUnderTripWhenValidRequestIsSent() throws Exception {
        String updatedNote = "Updated note";
        var request = new ReviewTripAttractionRequest(RatingDTO.VERY_GOOD, updatedNote);

        mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getRating()).isEqualTo(Rating.VERY_GOOD);
        assertThat(tripAttraction.getReviewNote()).isEqualTo(updatedNote);
        assertThat(tripAttraction.getStatus()).isEqualTo(TripAttractionStatus.VISITED);
    }

    @Test
    void attractionShouldNotBeReviewedWhenTooLongNoteIsGiven() throws Exception {
        var request = new ReviewTripAttractionRequest(RatingDTO.EXCELLENT, "abcd".repeat(128) + "e");

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{reviewNote = Review note may not be longer then 512}");
    }

    @Test
    void attractionShouldBeDeletedFromTripWhenValidRequestIsSent() throws Exception {
        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(3);

        mockMvc.perform(delete("/trips/" + 1 + "/attractions/" + 3).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(2);
        assertThat(tripRepo.findById(1L).get().getAttractions().getLast().getAttraction().getId()).isEqualTo(2);
    }

    @Test
    void attractionShouldNotBeDeletedFromTripWhenAttractionIdDoestExist() throws Exception {
        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(3);

        var jsonResponse = mockMvc.perform(delete("/trips/" + 1 + "/attractions/" + 10).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(3);
        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '10' could not be found. Please refresh and try again.");
    }

    @ParameterizedTest
    @MethodSource("provideAllAttractionGroups")
    void attractionShouldBeAddedWithCorrectGroupWhenGroupIsProvided(TripAttractionGroupDTO group) throws Exception {
        var request = new AddAttractionUnderTripRequest(4L, group);

        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().getLast();
        assertThat(tripAttraction.getAttraction().getId()).isEqualTo(4);
        assertThat(tripAttraction.getStatus()).isEqualTo(TripAttractionStatus.PLANNED);
        assertThat(tripAttraction.getAttractionGroup()).isEqualTo(TripAttractionGroup.valueOf(group.name()));
        assertThat(tripAttraction.getRating()).isNull();
        assertThat(tripAttraction.getNote()).isNull();
        assertThat(tripAttraction.getReviewNote()).isNull();
    }

    private static Stream<Arguments> provideAllAttractionGroups() {
        return Stream.of(arguments(Named.of("PRIMARY group", TripAttractionGroupDTO.PRIMARY)), arguments(Named.of("SECONDARY group", TripAttractionGroupDTO.SECONDARY)), arguments(Named.of("EXCLUDED group", TripAttractionGroupDTO.EXCLUDED)));
    }

    @ParameterizedTest
    @MethodSource("provideInvalidAddAttractionRequests")
    void attractionShouldNotBeAddedWhenRequiredFieldsAreMissing(AddAttractionUnderTripRequest request, String expectedMessage) throws Exception {
        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo(expectedMessage);
    }

    private static Stream<Arguments> provideInvalidAddAttractionRequests() {
        return Stream.of(arguments(Named.of("null attractionId", new AddAttractionUnderTripRequest(null, TripAttractionGroupDTO.PRIMARY)), "{attractionId = must not be null}"), arguments(Named.of("null attractionGroup", new AddAttractionUnderTripRequest(4L, null)), "{attractionGroup = must not be null}"));
    }

    @Test
    void attractionNoteShouldBeClearedWhenReviewedWithNullNote() throws Exception {
        var request = new ReviewTripAttractionRequest(RatingDTO.DISLIKED, null);

        mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 3 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(3L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getRating()).isEqualTo(Rating.DISLIKED);
        assertThat(tripAttraction.getReviewNote()).isNull();
    }

    private record InvalidReviewTarget(Long tripId, Long attractionId, Long missingResourceId) {
    }

    @ParameterizedTest
    @MethodSource("provideInvalidReviewTargets")
    void attractionShouldNotBeReviewedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new ReviewTripAttractionRequest(RatingDTO.VERY_GOOD, "Some note");

        var jsonResponse = mockMvc.perform(post("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidReviewTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @Test
    void reviewNoteShouldNotAffectAttractionNoteWhenAttractionIsReviewed() throws Exception {
        var request = new ReviewTripAttractionRequest(RatingDTO.EXCELLENT, "Amazing place");

        mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 3 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(3L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getReviewNote()).isEqualTo("Amazing place");
        assertThat(tripAttraction.getNote()).isEqualTo("test note");
    }

    @Test
    void reviewNoteShouldBeReturnedInResponseWhenAttractionHasBeenReviewed() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 2 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].attractionId()).isEqualTo(1);
        assertThat(response[0].status()).isEqualTo(TripAttractionStatusDTO.VISITED);
        assertThat(response[0].rating()).isEqualTo(RatingDTO.VERY_GOOD);
        assertThat(response[0].reviewNote()).isEqualTo("Great experience");
    }

    @Test
    void clearReviewShouldKeepAttractionInTrip() throws Exception {
        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(3);

        mockMvc.perform(delete("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        assertThat(tripRepo.findById(1L).get().getAttractions()).hasSize(3);
        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getStatus()).isEqualTo(TripAttractionStatus.PLANNED);
        assertThat(tripAttraction.getRating()).isNull();
        assertThat(tripAttraction.getReviewNote()).isNull();
    }

    @ParameterizedTest
    @MethodSource("provideInvalidReviewTargets")
    void clearReviewShouldReturnNotFoundWhenTripOrAttractionDoesNotExist(InvalidReviewTarget input) throws Exception {
        var jsonResponse = mockMvc.perform(delete("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    @Test
    void attractionShouldNotBeDeletedFromTripWhenTripIdDoesNotExist() throws Exception {
        var jsonResponse = mockMvc.perform(delete("/trips/" + 100 + "/attractions/" + 1).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '1' could not be found. Please refresh and try again.");
    }

    @Test
    void shouldReturnAllAttractionsWhenTripHasAttractions() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        assertThat(response).hasSize(3);
        assertThat(response[0].attractionId()).isEqualTo(1);
        assertThat(response[0].status()).isEqualTo(TripAttractionStatusDTO.PLANNED);
        assertThat(response[0].rating()).isEqualTo(RatingDTO.EXCELLENT);
        assertThat(response[0].note()).isNull();
        assertThat(response[0].reviewNote()).isNull();
        assertThat(response[1].attractionId()).isEqualTo(2);
        assertThat(response[1].status()).isEqualTo(TripAttractionStatusDTO.PLANNED);
        assertThat(response[1].rating()).isEqualTo(RatingDTO.AVERAGE);
        assertThat(response[1].note()).isNull();
        assertThat(response[1].reviewNote()).isNull();
        assertThat(response[2].attractionId()).isEqualTo(3);
        assertThat(response[2].status()).isEqualTo(TripAttractionStatusDTO.PLANNED);
        assertThat(response[2].rating()).isEqualTo(RatingDTO.EXCELLENT);
        assertThat(response[2].note()).isEqualTo("test note");
        assertThat(response[2].reviewNote()).isNull();
    }

    @Test
    void shouldReturnEmptyListWhenTripHasNoAttractions() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 3 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        assertThat(response).isEmpty();
    }

    @Test
    void shouldReturnNotFoundWhenGettingAttractionsForNonExistentTrip() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 100 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '100' could not be found. Please refresh and try again.");
    }

    @Test
    void countriesSummaryShouldCountAllCountriesWhenAtLeastOneMustVisitAttractionIsVisited() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/countries/summary").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetCountriesSummaryResponse response = mapper.readValue(jsonResponse, GetCountriesSummaryResponse.class);
        assertThat(response.visitedCount()).isEqualTo(1);
        assertThat(response.totalCount()).isEqualTo(195);
    }

    @Test
    void countriesSummaryShouldCountOnlyCountriesWhenAtLeastOneMustVisitAttractionIsVisited() throws Exception {
        tripRepo.deleteUnscheduledTripAttraction(2L, 1L);

        var jsonResponse = mockMvc.perform(get("/trips/countries/summary").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetCountriesSummaryResponse response = mapper.readValue(jsonResponse, GetCountriesSummaryResponse.class);
        assertThat(response.visitedCount()).isEqualTo(0);
        assertThat(response.totalCount()).isEqualTo(195);
    }

    @ParameterizedTest
    @MethodSource("provideAllAttractionGroupsForUpdate")
    void attractionGroupShouldBeUpdatedWhenValidGroupIsProvided(TripAttractionGroupDTO group) throws Exception {
        var request = new UpdateAttractionGroupRequest(group);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getAttractionGroup()).isEqualTo(TripAttractionGroup.valueOf(group.name()));
    }

    private static Stream<Arguments> provideAllAttractionGroupsForUpdate() {
        return Stream.of(arguments(Named.of("PRIMARY group", TripAttractionGroupDTO.PRIMARY)), arguments(Named.of("SECONDARY group", TripAttractionGroupDTO.SECONDARY)), arguments(Named.of("EXCLUDED group", TripAttractionGroupDTO.EXCLUDED)));
    }

    @Test
    void movingAttractionOnBoardShouldPreserveRequestedOrder() throws Exception {
        var addRequest = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.PRIMARY);
        mockMvc.perform(post("/trips/1/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        var moveRequest = new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.PRIMARY, null, 1L);
        mockMvc.perform(put("/trips/1/board/attractions/4").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(moveRequest))).andExpect(status().isNoContent());

        var jsonResponse = mockMvc.perform(get("/trips/1/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        var primaryAttractions = java.util.Arrays.stream(response).filter(item -> item.attractionGroup() == TripAttractionGroupDTO.PRIMARY).filter(item -> "Test city 0".equals(item.cityName())).toList();
        assertThat(primaryAttractions).extracting(GetTripAttractionResponse::attractionId).containsExactly(4L, 1L);
    }

    @Test
    void attractionGroupShouldNotBeUpdatedWhenTripIdDoesNotExist() throws Exception {
        var request = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.SECONDARY);

        var jsonResponse = mockMvc.perform(put("/trips/" + 100 + "/attractions/" + 1 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '1' could not be found. Please refresh and try again.");
    }

    @Test
    void attractionGroupShouldNotBeUpdatedWhenAttractionIsNotUnderTrip() throws Exception {
        var request = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.SECONDARY);

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 4 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '4' could not be found. Please refresh and try again.");
    }

    @Test
    void attractionGroupShouldNotBeUpdatedWhenGroupIsNull() throws Exception {
        var request = new UpdateAttractionGroupRequest(null);

        var jsonResponse = mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{attractionGroup = must not be null}");
    }


    @Test
    void visitHistoryShouldReturnPastVisitedAttractionsFromOtherTrips() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of(1L, 2L, 3L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].attractionId()).isEqualTo(1L);
        assertThat(response[0].visits()).hasSize(1);
        var visit = response[0].visits().getFirst();
        assertThat(visit.tripId()).isEqualTo(2L);
        assertThat(visit.tripName()).isEqualTo("Test trip name 3");
        assertThat(visit.tripFromDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 12));
        assertThat(visit.tripToDate()).isEqualTo(LocalDate.of(2025, Month.SEPTEMBER, 23));
        assertThat(visit.rating()).isEqualTo(RatingDTO.VERY_GOOD);
        assertThat(visit.reviewNote()).isEqualTo("Great experience");
        assertThat(visit.wouldVisitAgain()).isFalse();
    }

    @Test
    void visitHistoryShouldReportWouldVisitAgainForPastVisit() throws Exception {
        // Flag the past visit (attraction 1 under trip 2) as "would visit again".
        mockMvc.perform(put("/trips/" + 2 + "/attractions/" + 1 + "/would-visit-again").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(new UpdateTripAttractionWouldVisitAgainRequest(true)))).andExpect(status().isNoContent());

        var request = new GetVisitHistoryRequest(List.of(1L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].attractionId()).isEqualTo(1L);
        assertThat(response[0].visits()).hasSize(1);
        assertThat(response[0].visits().getFirst().wouldVisitAgain()).isTrue();
    }

    @Test
    void visitHistoryShouldExcludeVisitsFromCurrentTrip() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of(1L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 2 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).isEmpty();
    }

    @Test
    void visitHistoryShouldExcludePlannedAttractions() throws Exception {
        // Attractions 2 and 3 are only PLANNED (never VISITED) so no history should be returned.
        var request = new GetVisitHistoryRequest(java.util.List.of(2L, 3L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).isEmpty();
    }

    @Test
    void visitHistoryShouldReturnEmptyListWhenAttractionIdsIsEmpty() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of());

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).isEmpty();
    }

    @Test
    void visitHistoryShouldIgnoreUnknownAttractionIds() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of(1L, 999L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].attractionId()).isEqualTo(1L);
        assertThat(response[0].visits()).hasSize(1);
        assertThat(response[0].visits().getFirst().tripId()).isEqualTo(2L);
    }

    @Test
    void visitHistoryShouldReturnBadRequestWhenAttractionIdsIsNull() throws Exception {
        var request = new GetVisitHistoryRequest(null);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{attractionIds = must not be null}");
    }


    @Test
    void visitHistoryShouldReturnBadRequestWhenAttractionIdsExceedsMaxSize() throws Exception {
        var ids = new java.util.ArrayList<Long>();
        for (long i = 1; i <= 101; i++) {
            ids.add(i);
        }
        var request = new GetVisitHistoryRequest(ids);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{attractionIds = attractionIds may not contain more than 100 elements}");
    }

    @Test
    void visitHistoryShouldAcceptExactlyMaxSizeAttractionIds() throws Exception {
        var ids = new java.util.ArrayList<Long>();
        for (long i = 1; i <= 100; i++) {
            ids.add(i);
        }
        var request = new GetVisitHistoryRequest(ids);

        mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk());
    }

    @Test
    void tripShouldNotBeArchivedAfterClearingTheReviewOfAPrimaryAttraction() throws Exception {
        var tripId = 1L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();

        mockMvc.perform(delete("/trips/" + tripId + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var response = mapper.readValue(jsonResponse, GetTripOverviewResponse.class);

        assertThat(response.archived()).isFalse();
    }

    @Test
    void tripShouldBeArchivedAgainAfterTheLastMissingReviewIsAdded() throws Exception {
        var tripId = 5L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();

        var reviewRequest = new ReviewTripAttractionRequest(RatingDTO.VERY_GOOD, "Re-reviewed");
        mockMvc.perform(post("/trips/" + tripId + "/attractions/" + 3 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(reviewRequest))).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();
    }

    @Test
    void tripShouldNotBeArchivedAfterAttachingANewUnreviewedPrimaryAttraction() throws Exception {
        var tripId = 1L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();

        var addRequest = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.PRIMARY);
        mockMvc.perform(post("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();
    }

    @Test
    void tripShouldBeArchivedAgainAfterMovingTheLastUnreviewedAttractionToExcluded() throws Exception {
        var tripId = 5L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();

        var groupRequest = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.EXCLUDED);
        mockMvc.perform(put("/trips/" + tripId + "/attractions/" + 3 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(groupRequest))).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();
    }

    @Test
    void tripShouldBecomeUnarchivedWhenAnExcludedAttractionIsPromotedToPrimaryWithoutReview() throws Exception {
        var tripId = 1L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();

        var addExcludedRequest = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.EXCLUDED);
        mockMvc.perform(post("/trips/" + tripId + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addExcludedRequest))).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();

        var promoteRequest = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.PRIMARY);
        mockMvc.perform(put("/trips/" + tripId + "/attractions/" + 4 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(promoteRequest))).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();
    }

    @Test
    void tripShouldBeArchivedAfterDetachingTheLastUnreviewedAttraction() throws Exception {
        var tripId = 5L;
        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();

        mockMvc.perform(delete("/trips/" + tripId + "/attractions/" + 3).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNoContent());

        jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isTrue();
    }

    @Test
    void tripWithOnlyExcludedAttractionsShouldNotBeArchived() throws Exception {
        var tripId = 3L;
        var addRequest = new AddAttractionUnderTripRequest(4L, TripAttractionGroupDTO.EXCLUDED);
        mockMvc.perform(post("/trips/" + tripId + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(addRequest))).andExpect(status().isNoContent());

        var jsonResponse = mockMvc.perform(get("/trips/" + tripId).contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(jsonResponse, GetTripOverviewResponse.class).archived()).isFalse();
    }

    @Test
    void shouldUpdateAttractionGroupWhenValidGroupIsSent() throws Exception {
        var request = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.SECONDARY);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getAttractionGroup()).isEqualTo(TripAttractionGroup.SECONDARY);
    }

    @ParameterizedTest
    @MethodSource("provideInvalidAttractionGroupTargets")
    void attractionGroupShouldNotBeUpdatedWhenTripOrAttractionIsNotFound(InvalidReviewTarget input) throws Exception {
        var request = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.PRIMARY);

        var jsonResponse = mockMvc.perform(put("/trips/" + input.tripId + "/attractions/" + input.attractionId + "/group").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '%d' could not be found. Please refresh and try again.".formatted(input.missingResourceId));
    }

    private static Stream<Arguments> provideInvalidAttractionGroupTargets() {
        return Stream.of(arguments(Named.of("non-existent trip", new InvalidReviewTarget(100L, 1L, 1L))), arguments(Named.of("attraction not under trip", new InvalidReviewTarget(1L, 4L, 4L))));
    }

    @Test
    void shouldReturnAllAttractionsForTripWhenTripExists() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 1 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetTripAttractionResponse[] response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);
        assertThat(response).hasSize(3);
        assertThat(java.util.Arrays.stream(response).map(GetTripAttractionResponse::attractionId)).containsExactlyInAnyOrder(1L, 2L, 3L);
    }

    @Test
    void shouldReturnNotFoundWhenGettingAttractionsForNonExistingTrip() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/" + 999 + "/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.OBJECT_NOT_FOUND);
        assertThat(actual.errorMessage()).isEqualTo("The requested resource '999' could not be found. Please refresh and try again.");
    }

    @Test
    void attractionShouldNotBeReviewedWhenRatingIsNull() throws Exception {
        var request = new ReviewTripAttractionRequest(null, "Some note");

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{rating = must not be null}");
    }

    @Test
    void shouldReturnVisitHistoryForGivenAttractionsExcludingCurrentTrip() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of(1L));

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).hasSize(1);
        assertThat(response[0].attractionId()).isEqualTo(1L);
        assertThat(response[0].visits()).hasSize(1);
        assertThat(response[0].visits().getFirst().tripId()).isEqualTo(2L);
        assertThat(response[0].visits().getFirst().rating()).isEqualTo(RatingDTO.VERY_GOOD);
        assertThat(response[0].visits().getFirst().reviewNote()).isEqualTo("Great experience");
    }

    @Test
    void visitHistoryShouldBeRejectedWhenAttractionIdsIsNull() throws Exception {
        var request = new GetVisitHistoryRequest(null);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{attractionIds = must not be null}");
    }

    @Test
    void visitHistoryShouldBeRejectedWhenMoreThan100AttractionIdsAreSent() throws Exception {
        var tooMany = java.util.stream.LongStream.rangeClosed(1, 101).boxed().toList();
        var request = new GetVisitHistoryRequest(tooMany);

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();

        var actual = mapper.readValue(jsonResponse, ErrorResponse.class);
        assertThat(actual.errorCode()).isEqualTo(ErrorCodeResponse.BAD_REQUEST);
        assertThat(actual.errorMessage()).isEqualTo("{attractionIds = attractionIds may not contain more than 100 elements}");
    }

    @Test
    void visitHistoryShouldBeEmptyWhenNoAttractionIdsAreSent() throws Exception {
        var request = new GetVisitHistoryRequest(java.util.List.of());

        var jsonResponse = mockMvc.perform(post("/trips/" + 1 + "/attractions/visit-history").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        GetAttractionVisitHistoryResponse[] response = mapper.readValue(jsonResponse, GetAttractionVisitHistoryResponse[].class);
        assertThat(response).isEmpty();
    }

    @Test
    void shouldReturnCountriesSummary() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/countries/summary").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        var response = mapper.readValue(jsonResponse, GetCountriesSummaryResponse.class);
        assertThat(response.visitedCount()).isEqualTo(1);
        assertThat(response.totalCount()).isEqualTo(195);
    }

    @Test
    void shouldReturnCountryVisitSummaries() throws Exception {
        var response = getCountryVisitSummaries();
        assertThat(response).isNotEmpty();
        assertThat(java.util.Arrays.stream(response).map(GetCountryVisitSummaryResponse::countryName)).contains("Test country 0");
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void shouldNotReportUnvisitedPermanentlyClosedAttractionAsRemaining(boolean mustVisit) throws Exception {
        permanentlyCloseAttraction(5L, mustVisit);

        var country = findCountryVisitSummary("Test country 0");

        assertThat(country.visitedMustVisit()).isEqualTo(1);
        assertThat(country.unvisitedMustVisit()).isZero();
        assertThat(country.unvisitedOther()).isZero();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void shouldOmitCountryWhoseOnlyAttractionIsUnvisitedAndPermanentlyClosed(boolean mustVisit) throws Exception {
        permanentlyCloseAttraction(4L, mustVisit);

        var response = getCountryVisitSummaries();

        assertThat(java.util.Arrays.stream(response).map(GetCountryVisitSummaryResponse::countryName)).doesNotContain("Test country 2");
    }

    @ParameterizedTest
    @CsvSource({"true, 1, 0", "false, 0, 1"})
    void shouldReportVisitedPermanentlyClosedAttraction(boolean mustVisit, long expectedVisitedMustVisit, long expectedVisitedOther) throws Exception {
        permanentlyCloseAttraction(1L, mustVisit);

        var country = findCountryVisitSummary("Test country 0");

        assertThat(country.visitedMustVisit()).isEqualTo(expectedVisitedMustVisit);
        assertThat(country.visitedOther()).isEqualTo(expectedVisitedOther);
    }

    @Test
    void shouldExposePermanentClosureInTripAttractionResponse() throws Exception {
        permanentlyCloseAttraction(1L, true);

        var jsonResponse = mockMvc.perform(get("/trips/1/attractions").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var response = mapper.readValue(jsonResponse, GetTripAttractionResponse[].class);

        assertThat(java.util.Arrays.stream(response).filter(attraction -> attraction.attractionId().equals(1L)).map(GetTripAttractionResponse::permanentlyClosedAt)).allMatch(java.util.Objects::nonNull);
    }

    private void permanentlyCloseAttraction(long attractionId, boolean mustVisit) throws Exception {
        var attraction = attractionRepo.findById(attractionId).orElseThrow();
        attraction.setMustVisit(mustVisit);
        attractionRepo.saveAndFlush(attraction);

        var request = new UpdateAttractionPermanentlyClosedRequest(true);
        mockMvc.perform(put("/attractions/" + attractionId + "/permanently-closed").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());
    }

    private GetCountryVisitSummaryResponse findCountryVisitSummary(String countryName) throws Exception {
        return java.util.Arrays.stream(getCountryVisitSummaries()).filter(country -> country.countryName().equals(countryName)).findFirst().orElseThrow();
    }

    private GetCountryVisitSummaryResponse[] getCountryVisitSummaries() throws Exception {
        var jsonResponse = mockMvc.perform(get("/trips/countries/visit-summary").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readValue(jsonResponse, GetCountryVisitSummaryResponse[].class);
    }

    @Test
    void shouldSaveTripWhenNameIsAtMaxLength() throws Exception {
        var tripName = "a".repeat(512);
        var request = new SaveTripRequest(tripName, LocalDate.now().minusDays(10), LocalDate.now());

        mockMvc.perform(post("/trips").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isCreated());

        assertThat(tripRepo.findByName(tripName).getFirst().getName()).isEqualTo(tripName);
    }

    @Test
    void shouldReviewAttractionWhenReviewNoteIsAtMaxLength() throws Exception {
        var reviewNote = "a".repeat(512);
        var request = new ReviewTripAttractionRequest(RatingDTO.EXCELLENT, reviewNote);

        mockMvc.perform(post("/trips/" + 1 + "/attractions/" + 1 + "/review").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getRating()).isEqualTo(Rating.EXCELLENT);
        assertThat(tripAttraction.getReviewNote()).isEqualTo(reviewNote);
    }

    @Test
    void shouldUpdateAttractionNoteWhenNoteIsAtMaxLength() throws Exception {
        var note = "a".repeat(512);
        var request = new UpdateTripAttractionNoteRequest(note);

        mockMvc.perform(put("/trips/" + 1 + "/attractions/" + 1 + "/note").contentType(MediaType.APPLICATION_JSON).header("x-api-version", "1").content(mapper.writeValueAsString(request))).andExpect(status().isNoContent());

        var tripAttraction = tripRepo.findById(1L).get().getAttractions().stream().filter(ta -> ta.getAttraction().getId().equals(1L)).findFirst().orElseThrow();
        assertThat(tripAttraction.getNote()).isEqualTo(note);
    }

    @Test
    void explicitNullRemovesOnlyTheCurrentTripsVisitDuration() throws Exception {
        initializeItineraryForVisitDurationReadBack();
        putVisitDuration(1, new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(0, 0)));
        putVisitDuration(2, new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(0, 5)));
        putVisitDuration(1, new UpdateTripAttractionVisitTimeRequest(null));

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].visitDuration").doesNotHaveJsonPath());
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration").doesNotHaveJsonPath());
        mockMvc.perform(get("/trips/2/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].visitDuration.minMinutes").value(0))
                .andExpect(jsonPath("$[0].visitDuration.maxMinutes").value(5));
    }

}