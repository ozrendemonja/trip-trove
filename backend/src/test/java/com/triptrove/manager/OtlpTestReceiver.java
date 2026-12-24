package com.triptrove.manager;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.springframework.boot.test.util.TestPropertyValues;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.support.GenericApplicationContext;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

final class OtlpTestReceiver {
    private final HttpServer server;
    private final Map<String, byte[]> requests = new ConcurrentHashMap<>();

    private OtlpTestReceiver() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not start the OTLP test receiver", e);
        }
        server.createContext("/", this::receive);
        server.start();
    }

    Map<String, byte[]> requests() {
        return Map.copyOf(requests);
    }

    private void receive(HttpExchange exchange) throws IOException {
        try (exchange) {
            requests.put(exchange.getRequestURI().getPath(), exchange.getRequestBody().readAllBytes());
            exchange.getResponseHeaders().set("Content-Type", "application/x-protobuf");
            exchange.sendResponseHeaders(200, -1);
        }
    }

    static class Initializer implements ApplicationContextInitializer<GenericApplicationContext> {
        @Override
        public void initialize(GenericApplicationContext context) {
            var receiver = new OtlpTestReceiver();
            var beanFactory = context.getDefaultListableBeanFactory();
            beanFactory.registerSingleton("otlpTestReceiver", receiver);
            beanFactory.registerDisposableBean("otlpTestReceiver", () -> receiver.server.stop(0));
            TestPropertyValues.of(
                    "OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:" + receiver.server.getAddress().getPort(),
                    "management.otlp.metrics.export.step=500ms",
                    "management.opentelemetry.tracing.export.schedule-delay=500ms",
                    "management.tracing.sampling.probability=1.0"
            ).applyTo(context);
        }
    }
}
