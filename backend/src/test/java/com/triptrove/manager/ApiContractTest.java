package com.triptrove.manager;

import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.test.web.servlet.client.RestTestClient.RequestHeadersSpec;

import java.util.List;
import java.util.stream.Stream;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureRestTestClient
class ApiContractTest extends AbstractIntegrationTest {
    @Autowired
    private RestTestClient client;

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
}
