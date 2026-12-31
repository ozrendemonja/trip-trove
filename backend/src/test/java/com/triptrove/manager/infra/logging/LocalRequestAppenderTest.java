package com.triptrove.manager.infra.logging;

import com.triptrove.manager.domain.service.TripServiceImpl;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.core.impl.Log4jLogEvent;
import org.apache.logging.log4j.message.SimpleMessage;
import org.apache.logging.log4j.util.SortedArrayStringMap;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static java.nio.file.StandardOpenOption.APPEND;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.spy;

class LocalRequestAppenderTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void aStalledWriterCannotBlockProducersOrGrowTheQueuePast1024(@TempDir Path directory) throws Exception {
        var file = spy(new RequestEventFile(directory.toString()));
        var writerStarted = new CountDownLatch(1);
        var releaseWriter = new CountDownLatch(1);
        doAnswer(call -> {
            writerStarted.countDown();
            assertThat(releaseWriter.await(10, TimeUnit.SECONDS)).isTrue();
            return call.callRealMethod();
        }).doCallRealMethod().when(file).append(anyMap());

        var appender = new LocalRequestAppender("boundedTest", file);
        appender.start();
        try (var producer = Executors.newSingleThreadExecutor()) {
            try {
                var first = producer.submit(() -> append(appender, 0));
                assertThat(writerStarted.await(5, TimeUnit.SECONDS)).isTrue();
                first.get(5, TimeUnit.SECONDS);
                producer.submit(() -> IntStream.rangeClosed(1, 1_100).forEach(i -> append(appender, i)))
                        .get(5, TimeUnit.SECONDS);
                assertThat(directory.resolve("requests.ndjson")).doesNotExist();
            } finally {
                releaseWriter.countDown();
            }
            var active = directory.resolve("requests.ndjson");
            await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
                assertThat(active).exists();
                assertThat(Files.readString(active)).contains(id(1_024));
            });
        } finally {
            appender.stop(2, TimeUnit.SECONDS);
        }

        assertThat(Files.readAllLines(directory.resolve("requests.ndjson")))
                .map(line -> JSON.readTree(line).path("request_id").asString())
                .containsExactlyElementsOf(IntStream.rangeClosed(0, 1_024).mapToObj(LocalRequestAppenderTest::id).toList());
    }

    @Test
    void rollsAt10MiBAndRetainsOnlyTheThreePreviousFiles(@TempDir Path directory) throws Exception {
        long limit = 10 * 1024 * 1024;
        var file = new RequestEventFile(directory.toString());
        var active = directory.resolve("requests.ndjson");
        file.append(Map.of("message", "generation-0"));

        var lastThatFits = Map.<String, Object>of("message", "fits-at-the-limit");
        pad(active, limit - (JSON.writeValueAsBytes(lastThatFits).length + 1));
        file.append(lastThatFits);
        assertThat(Files.size(active)).isEqualTo(limit);
        assertThat(directory.resolve("requests.ndjson.1")).doesNotExist();

        for (int generation = 1; generation <= 4; generation++) {
            file.append(Map.of("message", "generation-" + generation));
            assertThat(Files.size(active)).isLessThan(limit);
            pad(active, limit);
        }

        try (var files = Files.list(directory)) {
            assertThat(files.map(path -> path.getFileName().toString()).toList())
                    .containsExactlyInAnyOrder("requests.ndjson", "requests.ndjson.1", "requests.ndjson.2", "requests.ndjson.3");
        }
        assertThat(firstMessage(active)).isEqualTo("generation-4");
        assertThat(firstMessage(directory.resolve("requests.ndjson.1"))).isEqualTo("generation-3");
        assertThat(firstMessage(directory.resolve("requests.ndjson.2"))).isEqualTo("generation-2");
        assertThat(firstMessage(directory.resolve("requests.ndjson.3"))).isEqualTo("generation-1");
    }

    private static void append(LocalRequestAppender appender, int index) {
        var event = Log4jLogEvent.newBuilder().setLoggerName(TripServiceImpl.class.getName()).setLevel(Level.INFO)
                .setMessage(new SimpleMessage("Updating the trip name"))
                .setContextData(new SortedArrayStringMap(Map.of(RequestLogging.REQUEST_ID, id(index))))
                .build();
        appender.append(event);
    }

    private static String id(int index) {
        return new UUID(0x4000L, 0x8000000000000000L + index).toString();
    }

    private static void pad(Path file, long size) throws IOException {
        int overhead = JSON.writeValueAsBytes(Map.of("padding", "")).length + 1;
        int unfilled = Math.toIntExact(size - Files.size(file)) - overhead;
        Files.writeString(file, JSON.writeValueAsString(Map.of("padding", "x".repeat(unfilled))) + "\n", APPEND);
    }

    private static String firstMessage(Path file) throws IOException {
        try (var lines = Files.lines(file)) {
            return JSON.readTree(lines.findFirst().orElseThrow()).path("message").asString();
        }
    }
}
