package com.triptrove.manager.infra.logging;

import com.triptrove.manager.application.dto.MoveItineraryDayRequest;
import com.triptrove.manager.application.dto.SaveTripRequest;
import com.triptrove.manager.application.dto.UpdateItineraryDayNoteRequest;
import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryDay;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.Trip;
import com.triptrove.manager.domain.model.TripOverviewSummary;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import com.triptrove.manager.domain.repo.TripRepo;
import com.triptrove.manager.domain.service.ItineraryDayEditor;
import com.triptrove.manager.domain.service.TripServiceImpl;
import jakarta.servlet.ServletException;
import org.apache.logging.log4j.CloseableThreadContext;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.ThreadContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.AutoClose;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.IntStream;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RequestLoggingTest {
    private static final String REQUEST_HEADER = "X-Request-ID";
    private static final String VERSION_HEADER = "x-api-version";
    private static final String SAVE_TEMPLATE = "Processing save trip request for trip '{}'";
    private static final LocalDate FROM = LocalDate.of(2026, 12, 24);
    private static final LocalDate TO = FROM.plusDays(2);
    private static final JsonMapper JSON = JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();

    @TempDir
    static Path directory;

    @AutoClose
    private ConfigurableApplicationContext app;
    private RestTestClient client;
    private TripRepo trips;
    private ItineraryRepo itineraries;
    private ItineraryDayEditor dayEditor;

    @BeforeAll
    void startServer() {
        app = RequestLoggingTestApplication.start("test,local-logs", directory);
        client = RequestLoggingTestApplication.client(app);
        trips = app.getBean(TripRepo.class);
        itineraries = app.getBean(ItineraryRepo.class);
        dayEditor = app.getBean(ItineraryDayEditor.class);
    }

    @AfterEach
    void resetFixtures() {
        reset(trips, itineraries, dayEditor);
    }

    @Test
    void correlatesAReadByNormalizedRouteAndIgnoresTheSuppliedId() throws Exception {
        when(trips.findOverviewSummaryById(96371L)).thenReturn(Optional.of(
                new TripOverviewSummary(96371L, "dummy-private-trip-name", FROM, TO, FROM.atStartOfDay(), false, false, false)));
        var supplied = UUID.randomUUID().toString();

        var headers = client.get().uri("/trips/96371").header(VERSION_HEADER, "1").header(REQUEST_HEADER, supplied)
                .exchange().expectStatus().isOk().expectBody().jsonPath("$.tripId").isEqualTo(96371)
                .returnResult().getResponseHeaders();

        var id = requestId(headers);
        assertThat(id).isNotEqualTo(supplied);
        var events = eventsFor(id, 2);
        assertThat(events.getFirst().propertyNames()).containsExactlyInAnyOrder("ts", "event", "request_id", "level", "logger", "message");
        assertThat(events.getFirst().path("logger").asString()).isEqualTo("TripServiceImpl");
        assertThat(events.getFirst().path("message").asString()).isEqualTo("Getting trip with id '{}'");
        assertCompletion(events, "GET", "/trips/{id}", 200, "success", null, "INFO");
        assertThat(Files.readString(activeFile())).doesNotContain(supplied, "/trips/96371", "with id '96371'", "dummy-private-trip-name");
    }

    @Test
    void preservesNoContentAndLocationForAnItineraryWrite() {
        when(itineraries.findDayByTripIdAndDate(81L, FROM)).thenReturn(Optional.of(mock(ItineraryDay.class)));

        var headers = client.put().uri("/trips/81/itinerary/days/{date}/note", FROM).header(VERSION_HEADER, "1")
                .contentType(MediaType.APPLICATION_JSON).body(new UpdateItineraryDayNoteRequest("dummy-private-note"))
                .exchange().expectStatus().isNoContent()
                .expectHeader().value("Location", location -> assertThat(location).endsWith("/trips/81/itinerary"))
                .expectBody().isEmpty().getResponseHeaders();

        assertCompletion(eventsFor(requestId(headers), 1), "PUT", "/trips/{id}/itinerary/days/{date}/note",
                204, "success", null, "INFO");
    }

    @Test
    void recordsMissingApiVersionAsUnmatched() {
        var headers = client.get().uri("/trips/74231").exchange().expectStatus().isNotFound().expectBody()
                .jsonPath("$.errorCode").isEqualTo("OBJECT_NOT_FOUND")
                .jsonPath("$.errorMessage").isEqualTo("No static resource trips/74231.")
                .returnResult().getResponseHeaders();

        assertCompletion(eventsFor(requestId(headers), 1), "GET", "unmatched", 404, "rejected", "OBJECT_NOT_FOUND", "WARN");
    }

    @Test
    void recordsDtoValidationWithoutInvokingTheService() {
        var headers = saveTrip(new SaveTripRequest("", FROM, TO)).exchange().expectStatus().isBadRequest().expectBody()
                .jsonPath("$.errorCode").isEqualTo("BAD_REQUEST")
                .jsonPath("$.errorMessage").isEqualTo("{tripName = Trip name may not be null or empty}")
                .returnResult().getResponseHeaders();

        assertCompletion(eventsFor(requestId(headers), 1), "POST", "/trips", 400, "rejected", "BAD_REQUEST", "WARN");
    }

    @Test
    void distinguishesAnItineraryReviewFromAnOrdinaryConflict() throws Exception {
        var preview = new ItineraryDayMoveDetails(false, false, List.of(), List.of(), List.of(), "dummy-private-confirmation");
        doThrow(new BaseApiException(RESOURCE_HAS_DEPENDENCIES, ItineraryDependency.DAY_MOVE_REVIEW_REQUIRED, preview))
                .when(dayEditor).move(82L, FROM, TO, Map.of(), null, false);

        var headers = client.post().uri("/trips/82/itinerary/days/{date}/move", FROM).header(VERSION_HEADER, "1")
                .contentType(MediaType.APPLICATION_JSON).body(new MoveItineraryDayRequest(TO))
                .exchange().expectStatus().isEqualTo(409).expectBody()
                .jsonPath("$.errorCode").isEqualTo("RESOURCE_HAS_DEPENDENCIES")
                .jsonPath("$.errorMessage").isEqualTo("Review the proposed day move before saving it.")
                .jsonPath("$.dayMovePreview.confirmation").isEqualTo("dummy-private-confirmation")
                .returnResult().getResponseHeaders();

        assertCompletion(eventsFor(requestId(headers), 1), "POST", "/trips/{tripId}/itinerary/days/{date}/move",
                409, "review", "RESOURCE_HAS_DEPENDENCIES", "INFO");
        assertThat(Files.readString(activeFile())).doesNotContain("dummy-private-confirmation");
    }

    @Test
    void unexpectedFailureWritesSafeBoundedNdjsonWithoutChangingThePublicError() throws Exception {
        var cause = new IllegalArgumentException("dummy-cause-secret\ncause details");
        var failure = new IllegalStateException("dummy-exception-password\nexception details", cause);
        failure.setStackTrace(IntStream.range(0, 40)
                .mapToObj(index -> new StackTraceElement("com.triptrove.FakeFailure", "frame" + index, "dummy-frame-file", 78))
                .toArray(StackTraceElement[]::new));
        String title = "dummy-request-body-trip-name";
        when(trips.existsByNameAndDatesBetween(title, FROM, TO)).thenAnswer(invocation -> {
            try (var ignored = CloseableThreadContext.put("extra", "dummy-mdc-secret")) {
                LogManager.getLogger(TripServiceImpl.class).warn("Unapproved dynamic message: " + title);
                LogManager.getLogger(TripServiceImpl.class).info("Found {} trips", "dummy-format-argument");
                LogManager.getLogger("org.hibernate.SQL").trace("SELECT dummy-sql-secret");
                LogManager.getLogger("org.hibernate.orm.jdbc.bind").trace("dummy-sql-bind");
                LogManager.getLogger("com.thirdparty").warn("dummy-root-logger");
            }
            throw failure;
        });

        var headers = client.post().uri("/trips?query=dummy-query-token").header(VERSION_HEADER, "1")
                .header(HttpHeaders.AUTHORIZATION, "Bearer dummy-auth-token")
                .header(HttpHeaders.COOKIE, "session=dummy-session-cookie")
                .contentType(MediaType.APPLICATION_JSON).body(new SaveTripRequest(title, FROM, TO))
                .exchange().expectStatus().isEqualTo(500).expectBody()
                .jsonPath("$.errorCode").isEqualTo("INTERNAL_SERVER_ERROR")
                .jsonPath("$.errorMessage").isEqualTo("An unexpected server error occurred. Please try again later.")
                .jsonPath("$.stack_trace").doesNotExist().jsonPath("$.exception_type").doesNotExist()
                .returnResult().getResponseHeaders();

        var events = eventsFor(requestId(headers), 3);
        assertThat(events.subList(0, 2)).extracting(event -> event.path("message").asString())
                .containsExactly(SAVE_TEMPLATE, "Found {} trips");
        var completion = assertCompletion(events, "POST", "/trips", 500, "server_error", "INTERNAL_SERVER_ERROR", "ERROR");
        assertThat(completion.path("exception_type").asString()).isEqualTo("java.lang.IllegalStateException");
        assertThat(completion.path("stack_trace").asString())
                .startsWith("java.lang.IllegalStateException\n\tat com.triptrove.FakeFailure.frame0:78\n")
                .contains("Caused by: java.lang.IllegalArgumentException\n\tat ")
                .doesNotContain("frame39", "dummy-frame-file");
        assertThat(Files.readString(activeFile())).contains("\\nCaused by:")
                .doesNotContain(title, "Unapproved dynamic message", "dummy-mdc-secret", "dummy-format-argument",
                        "dummy-query-token", "dummy-auth-token", "dummy-session-cookie", "dummy-sql-secret",
                        "dummy-sql-bind", "dummy-root-logger", "dummy-exception-password", "dummy-cause-secret");
    }

    @Test
    void reportsAnEscapingFilterExceptionOnceAfterTheContainerErrorDispatch() throws Exception {
        var headers = client.get().uri("/test-escaping-filter").accept(MediaType.APPLICATION_JSON)
                .exchange().expectStatus().isEqualTo(500).expectBody()
                .jsonPath("$.status").isEqualTo(500).returnResult().getResponseHeaders();

        var events = eventsFor(requestId(headers), 2);
        assertThat(events.getFirst().path("message").asString()).isEqualTo("Getting trip with id '{}'");
        var completion = assertCompletion(events, "GET", "unmatched",
                500, "server_error", null, "ERROR");
        assertThat(completion.path("exception_type").asString()).isEqualTo("jakarta.servlet.ServletException");
        assertThat(completion.path("stack_trace").asString()).contains("Caused by: java.lang.IllegalStateException");
        assertThat(Files.readString(activeFile())).doesNotContain("dummy-outer-dispatch-message", "dummy-inner-dispatch-message",
                "dummy-error-dispatch");
    }

    @Test
    void overlappingIdenticalSavesKeepTheirLogsAndOutcomesSeparate() throws Exception {
        var data = new SaveTripRequest("dummy-overlapping-trip", FROM, TO);
        var firstAtRepo = new CountDownLatch(1);
        var secondAtRepo = new CountDownLatch(1);
        var firstContext = new AtomicReference<String>();
        var secondContext = new AtomicReference<String>();
        when(trips.existsByNameAndDatesBetween(data.tripName(), FROM, TO)).thenAnswer(invocation -> {
            firstContext.set(ThreadContext.get(RequestLogging.REQUEST_ID));
            firstAtRepo.countDown();
            assertThat(secondAtRepo.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(ThreadContext.get(RequestLogging.REQUEST_ID)).isEqualTo(firstContext.get());
            return false;
        }).thenAnswer(invocation -> {
            secondContext.set(ThreadContext.get(RequestLogging.REQUEST_ID));
            secondAtRepo.countDown();
            return true;
        });
        when(trips.save(any(Trip.class))).thenAnswer(invocation -> {
            Trip trip = invocation.getArgument(0);
            trip.setId(83L);
            return trip;
        });

        try (var workers = Executors.newFixedThreadPool(2)) {
            var successful = workers.submit(() -> requestId(saveTrip(data).exchange().expectStatus().isCreated()
                    .expectHeader().value("Location", location -> assertThat(location).endsWith("/trips/83"))
                    .expectBody().isEmpty().getResponseHeaders()));
            assertThat(firstAtRepo.await(5, TimeUnit.SECONDS)).isTrue();
            var conflict = workers.submit(() -> requestId(saveTrip(data).exchange().expectStatus().isEqualTo(409)
                    .expectBody().jsonPath("$.errorCode").isEqualTo("NAME_CONFLICT")
                    .jsonPath("$.errorMessage").isEqualTo("Name 'dummy-overlapping-trip' is already in use. Please choose another name.")
                    .returnResult().getResponseHeaders()));

            var successId = successful.get(5, TimeUnit.SECONDS);
            var conflictId = conflict.get(5, TimeUnit.SECONDS);
            assertThat(successId).isEqualTo(firstContext.get()).isNotEqualTo(conflictId);
            assertThat(conflictId).isEqualTo(secondContext.get());
            var saved = eventsFor(successId, 4);
            assertThat(saved.subList(0, 3)).extracting(event -> event.path("message").asString())
                    .containsExactly(SAVE_TEMPLATE, "Trip '{}' is unique within the specified date range", "Trip '{}' successfully saved");
            assertCompletion(saved, "POST", "/trips", 201, "success", null, "INFO");
            var rejected = eventsFor(conflictId, 2);
            assertThat(rejected.getFirst().path("message").asString()).isEqualTo(SAVE_TEMPLATE);
            assertCompletion(rejected, "POST", "/trips", 409, "rejected", "NAME_CONFLICT", "WARN");
        }
    }

    @Test
    void reusedWorkerClearsTheIdAfterFailureAndRestoresAnyPriorContext() throws Exception {
        var filter = app.getBean(RequestLogging.class).requestCorrelationFilter().getFilter();
        try (var worker = Executors.newSingleThreadExecutor()) {
            worker.submit(() -> {
                var failed = new MockHttpServletResponse();
                assertThatThrownBy(() -> filter.doFilter(new MockHttpServletRequest("GET", "/trips"), failed, (req, res) -> {
                    assertThat(ThreadContext.get(RequestLogging.REQUEST_ID)).isEqualTo(failed.getHeader(REQUEST_HEADER));
                    throw new ServletException("test failure");
                })).isInstanceOf(ServletException.class);
                assertThat(ThreadContext.get(RequestLogging.REQUEST_ID)).isNull();

                var next = new MockHttpServletResponse();
                try (var prior = CloseableThreadContext.put(RequestLogging.REQUEST_ID, "outer-context")) {
                    filter.doFilter(new MockHttpServletRequest("GET", "/trips"), next, (req, res) ->
                            assertThat(ThreadContext.get(RequestLogging.REQUEST_ID))
                                    .isEqualTo(next.getHeader(REQUEST_HEADER)).isNotEqualTo(failed.getHeader(REQUEST_HEADER)));
                    assertThat(ThreadContext.get(RequestLogging.REQUEST_ID)).isEqualTo("outer-context");
                }
                assertThat(ThreadContext.get(RequestLogging.REQUEST_ID)).isNull();
                return null;
            }).get(5, TimeUnit.SECONDS);
        }
    }

    private RestTestClient.RequestHeadersSpec<?> saveTrip(SaveTripRequest request) {
        return client.post().uri("/trips").header(VERSION_HEADER, "1").contentType(MediaType.APPLICATION_JSON).body(request);
    }

    private static String requestId(HttpHeaders headers) {
        assertThat(headers.get(REQUEST_HEADER)).hasSize(1);
        String id = headers.getFirst(REQUEST_HEADER);
        assertThat(UUID.fromString(id).version()).isEqualTo(4);
        return id;
    }

    private static Path activeFile() {
        return directory.resolve("requests.ndjson");
    }

    private static List<JsonNode> eventsFor(String id, int count) {
        var events = await().atMost(Duration.ofSeconds(5)).ignoreException(NoSuchFileException.class).until(() -> {
            var text = Files.readString(activeFile());
            return text.substring(0, text.lastIndexOf('\n') + 1).lines()
                    .map(JSON::readTree).filter(event -> id.equals(event.path("request_id").asString())).toList();
        }, rows -> rows.size() >= count);
        assertThat(events).hasSize(count);
        return events;
    }

    private static JsonNode assertCompletion(List<JsonNode> events, String method, String route, int status,
                                             String outcome, String errorCode, String level) {
        var completion = events.getLast();
        assertThat(events).filteredOn(event -> "request_complete".equals(event.path("event").asString())).containsExactly(completion);
        assertThat(completion.path("method").asString()).isEqualTo(method);
        assertThat(completion.path("route").asString()).isEqualTo(route);
        assertThat(completion.path("status").isIntegralNumber()).isTrue();
        assertThat(completion.path("status").asInt()).isEqualTo(status);
        assertThat(completion.path("duration_ms").isIntegralNumber()).isTrue();
        assertThat(completion.path("duration_ms").asLong()).isNotNegative();
        assertThat(completion.path("outcome").asString()).isEqualTo(outcome);
        assertThat(completion.path("error_code").asString(null)).isEqualTo(errorCode);
        assertThat(completion.path("level").asString()).isEqualTo(level);
        assertThat(completion.path("message").asString()).isNotBlank();
        assertThat(completion.path("ts").asString()).endsWith("Z");
        assertThat(Instant.parse(completion.path("ts").asString())).isBeforeOrEqualTo(Instant.now());
        return completion;
    }
}
