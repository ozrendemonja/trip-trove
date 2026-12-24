package com.triptrove.manager;

import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.test.web.servlet.client.RestTestClient.RequestHeadersSpec;

import java.time.Duration;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureRestTestClient
@ContextConfiguration(classes = AbstractIntegrationTest.TestcontainersConfiguration.class,
        initializers = OtlpTestReceiver.Initializer.class)
class ApiContractTest extends AbstractIntegrationTest {
    @Autowired
    private RestTestClient client;

    @Autowired
    private Environment environment;

    @Autowired
    private OtlpTestReceiver receiver;

    @ParameterizedTest(name = "{0}")
    @MethodSource("unmatchedTripRequests")
    void tripRoutesOnlyMatchTheExactVersionHeader(RequestHeadersSpec<?> request) {
        request.exchange()
                .expectStatus().isNotFound()
                .expectBody()
                .jsonPath("$.errorCode").isEqualTo("OBJECT_NOT_FOUND")
                .jsonPath("$.errorMessage").isEqualTo("No static resource trips.");
    }

    private static Stream<Named<RequestHeadersSpec<?>>> unmatchedTripRequests(@Autowired RestTestClient client) {
        return Stream.of(
                Named.of("missing version", client.get().uri("/trips")),
                Named.of("empty version", client.get().uri("/trips").header("x-api-version", "")),
                Named.of("unsupported version", client.post().uri("/trips").header("x-api-version", "2")),
                Named.of("minor version", client.get().uri("/trips").header("x-api-version", "1.0")),
                Named.of("prefixed version", client.get().uri("/trips").header("x-api-version", "v1")));
    }

    @Test
    void browserCanNegotiateTheVersionHeaderBeforeSendingIt() {
        client.options().uri("/trips")
                .header(HttpHeaders.ORIGIN, "http://localhost:8085")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "x-api-version")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:8085")
                .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS, "x-api-version");
    }

    @Test
    void browserCanReadErrorsRaisedBeforeAHandlerIsSelected() {
        client.patch().uri("/trips")
                .header(HttpHeaders.ORIGIN, "http://localhost:8085")
                .header("x-api-version", "1")
                .exchange()
                .expectStatus().isEqualTo(HttpStatus.METHOD_NOT_ALLOWED)
                .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:8085")
                .expectBody()
                .jsonPath("$.errorCode").isEqualTo("BAD_REQUEST")
                .jsonPath("$.errorMessage").isEqualTo("Method 'PATCH' is not supported.");
    }

    @Test
    void swaggerUiLoadsTheUnversionedApiDocument() {
        client.get().uri("/swagger-ui/index.html").exchange().expectStatus().isOk();
        client.get().uri("/api-docs/swagger-config").exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.url").isEqualTo("/api-docs");
    }

    @Test
    void openApiIsUnversionedAndDocumentsTheTripVersionHeader() {
        client.get().uri("/api-docs").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.paths['/trips'].get.parameters[?(@.in == 'header' && @.name == 'x-api-version')].schema.enum[*]")
                .isEqualTo(List.of("1"));
    }

    @Test
    void openApiDescribesTheInclusiveCoordinateBounds() {
        client.get().uri("/api-docs").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.components.schemas.LocationDTO.properties.latitude.minimum").isEqualTo(-90)
                .jsonPath("$.components.schemas.LocationDTO.properties.latitude.maximum").isEqualTo(90)
                .jsonPath("$.components.schemas.LocationDTO.properties.longitude.minimum").isEqualTo(-180)
                .jsonPath("$.components.schemas.LocationDTO.properties.longitude.maximum").isEqualTo(180);
    }

    @Test
    void actuatorServesHealthAndJvmMetricsOnlyOnTheManagementPort() {
        var managementPort = environment.getProperty("local.management.port", Integer.class);
        assertThat(managementPort).as("loopback management port").isPositive();
        var managementUrl = "http://127.0.0.1:" + managementPort;

        client.get().uri(managementUrl + "/actuator/health").exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.status").isEqualTo("UP");
        client.get().uri(managementUrl + "/actuator/metrics/jvm.memory.used").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.name").isEqualTo("jvm.memory.used")
                .jsonPath("$.measurements[0].value").isNumber();
        client.get().uri(managementUrl + "/actuator/env").exchange().expectStatus().isNotFound();

        client.get().uri("/actuator/health").exchange().expectStatus().isNotFound();
        client.get().uri("/actuator/metrics/jvm.memory.used").exchange().expectStatus().isNotFound();
    }

    @Test
    void collectorAddressAloneDoesNotEnableOtlpExport() {
        client.get().uri("/api-docs").exchange().expectStatus().isOk();

        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5))
                .untilAsserted(() -> assertThat(receiver.requests()).isEmpty());
    }
}
