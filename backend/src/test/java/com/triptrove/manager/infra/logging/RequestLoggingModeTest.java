package com.triptrove.manager.infra.logging;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.WriterAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

class RequestLoggingModeTest {
    @Test
    void disabledProfileHasNeitherRequestHeaderNorStructuredOutput(@TempDir Path temp) {
        var directory = temp.resolve("events");
        try (var app = RequestLoggingTestApplication.start("test", directory)) {
            var client = RequestLoggingTestApplication.client(app);
            preflight(client).expectStatus().isOk().expectHeader().doesNotExist("X-Request-ID");
            assertThat(app.getBeansOfType(RequestLogging.class)).isEmpty();
            var logContext = (LoggerContext) LogManager.getContext(false);
            assertThat(logContext.getConfiguration().getAppenders()).doesNotContainKey("LocalRequestEvents");
        }
        assertThat(directory).doesNotExist();
    }

    @Test
    void unavailableOutputDoesNotBreakStartupOrHttpResponses(@TempDir Path temp) throws Exception {
        var blocked = Files.createFile(temp.resolve("not-a-directory"));
        var output = new StringWriter();
        try (var app = RequestLoggingTestApplication.start("test,local-logs", blocked.resolve("events"))) {
            var logContext = (LoggerContext) LogManager.getContext(false);
            var diagnostic = logContext.getConfiguration().getLoggerConfig(LocalRequestAppender.class.getName() + ".delivery");
            assertThat(diagnostic.getAppenders()).containsOnlyKeys("Console");
            var capture = WriterAppender.newBuilder().setName("DeliveryDiagnosticCapture").setTarget(output)
                    .setLayout(PatternLayout.newBuilder().setPattern("%m%n").build()).build();
            capture.start();
            diagnostic.addAppender(capture, null, null);
            try {
                var client = RequestLoggingTestApplication.client(app);
                preflight(client).expectStatus().isOk().expectHeader().value("X-Request-ID",
                        id -> assertThat(UUID.fromString(id).version()).isEqualTo(4));
                await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                        assertThat(output.toString()).contains("Local request logging dropped 1 event(s): output unavailable or queue full."));

                preflight(client).expectStatus().isOk().expectHeader().exists("X-Request-ID");
                preflight(client).expectStatus().isOk().expectHeader().exists("X-Request-ID");
            } finally {
                diagnostic.removeAppender(capture.getName());
                capture.stop();
            }
        }
        assertThat(blocked.resolve("events")).doesNotExist();
        assertThat(output.toString()).containsOnlyOnce("Local request logging dropped").doesNotContain(blocked.toString());
    }

    private static RestTestClient.ResponseSpec preflight(RestTestClient client) {
        return client.options().uri("/trips").header(HttpHeaders.ORIGIN, "http://localhost:8085")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "x-api-version").exchange();
    }
}
