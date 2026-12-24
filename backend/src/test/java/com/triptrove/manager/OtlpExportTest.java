package com.triptrove.manager;

import io.opentelemetry.proto.collector.metrics.v1.ExportMetricsServiceRequest;
import io.opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest;
import io.opentelemetry.proto.metrics.v1.Metric;
import io.opentelemetry.proto.metrics.v1.ScopeMetrics;
import io.opentelemetry.proto.resource.v1.Resource;
import io.opentelemetry.proto.trace.v1.ScopeSpans;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.time.Duration;

import static io.opentelemetry.proto.trace.v1.Span.SpanKind.SPAN_KIND_SERVER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureRestTestClient
@ActiveProfiles("otlp")
@ContextConfiguration(classes = AbstractIntegrationTest.TestcontainersConfiguration.class,
        initializers = OtlpTestReceiver.Initializer.class)
@DirtiesContext
class OtlpExportTest extends AbstractIntegrationTest {
    @Autowired
    private RestTestClient client;

    @Autowired
    private OtlpTestReceiver receiver;

    @Test
    void otlpProfileExportsJvmMetricsAndServerTracesUnderTheSameServiceName() {
        client.get().uri("/api-docs").exchange().expectStatus().isOk();

        await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> {
            var requests = receiver.requests();
            assertThat(requests).containsKeys("/v1/metrics", "/v1/traces");

            var metrics = ExportMetricsServiceRequest.parseFrom(requests.get("/v1/metrics"));
            assertThat(metrics.getResourceMetricsList()).singleElement().satisfies(resource -> {
                assertServiceName(resource.getResource());
                assertThat(resource.getScopeMetricsList())
                        .flatExtracting(ScopeMetrics::getMetricsList)
                        .extracting(Metric::getName)
                        .contains("jvm.memory.used");
            });

            var traces = ExportTraceServiceRequest.parseFrom(requests.get("/v1/traces"));
            assertThat(traces.getResourceSpansList()).singleElement().satisfies(resource -> {
                assertServiceName(resource.getResource());
                assertThat(resource.getScopeSpansList())
                        .flatExtracting(ScopeSpans::getSpansList)
                        .anySatisfy(span -> assertThat(span.getKind()).isEqualTo(SPAN_KIND_SERVER));
            });
        });
    }

    private static void assertServiceName(Resource resource) {
        assertThat(resource.getAttributesList()).anySatisfy(attribute -> {
            assertThat(attribute.getKey()).isEqualTo("service.name");
            assertThat(attribute.getValue().getStringValue()).isEqualTo("trip-trove");
        });
    }
}
