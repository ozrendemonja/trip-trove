package com.triptrove.manager.infra.logging;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.logging.log4j.core.Appender;
import org.apache.logging.log4j.core.Core;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;
import org.apache.logging.log4j.core.config.plugins.Plugin;
import org.apache.logging.log4j.core.config.plugins.PluginAttribute;
import org.apache.logging.log4j.core.config.plugins.PluginFactory;
import org.apache.logging.log4j.message.Message;
import org.apache.logging.log4j.message.ObjectMessage;
import tools.jackson.core.JacksonException;

import java.io.IOException;
import java.nio.file.InvalidPathException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

@Plugin(name = "LocalRequestEvents", category = Core.CATEGORY_NAME, elementType = Appender.ELEMENT_TYPE)
public final class LocalRequestAppender extends AbstractAppender {
    private static final Logger DELIVERY_LOG = LogManager.getLogger(LocalRequestAppender.class.getName() + ".delivery");
    private static final Pattern REQUEST_UUID =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    private static final int QUEUE_CAPACITY = 1_024;
    private static final int MAX_CAUSES = 4;
    private static final int MAX_FRAMES = 12;
    private static final long RETRY_DELAY = TimeUnit.SECONDS.toNanos(1);
    private static final long WARNING_INTERVAL = TimeUnit.MINUTES.toNanos(1);

    private final RequestEventFile file;
    private final AtomicLong dropped = new AtomicLong();
    private final ThreadPoolExecutor writer = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(QUEUE_CAPACITY),
            Thread.ofPlatform().name("triptrove-local-request-logs").daemon().inheritInheritableThreadLocals(false).factory(),
            (task, executor) -> dropped.incrementAndGet());
    private final ScheduledExecutorService reporter = Executors.newSingleThreadScheduledExecutor(
            Thread.ofPlatform().name("triptrove-local-log-health").daemon().inheritInheritableThreadLocals(false).factory());
    private long retryAt = System.nanoTime();
    private long warnAt = retryAt;

    LocalRequestAppender(String name, RequestEventFile file) {
        super(name, null, null, true, Property.EMPTY_ARRAY);
        this.file = file;
    }

    @PluginFactory
    public static LocalRequestAppender create(@PluginAttribute("name") String name,
                                              @PluginAttribute("directory") String directory) {
        return new LocalRequestAppender(name, new RequestEventFile(directory));
    }

    @Override
    public void start() {
        super.start();
        // A stalled filesystem must not prevent reporting a saturated queue.
        reporter.scheduleWithFixedDelay(this::reportDrops, 1, 1, TimeUnit.SECONDS);
    }

    @Override
    public void append(LogEvent event) {
        if (!(event.getContextData().getValue(RequestLogging.REQUEST_ID) instanceof String id)
                || !REQUEST_UUID.matcher(id).matches()) {
            return;
        }

        var logger = event.getLoggerName();
        var message = event.getMessage();
        var row = new LinkedHashMap<String, Object>();
        row.put("ts", Instant.ofEpochMilli(event.getTimeMillis()).toString());
        row.put("request_id", id);
        row.put("level", event.getLevel().name());
        if (RequestCompletion.class.getName().equals(logger)
                && message instanceof ObjectMessage object && object.getParameter() instanceof RequestCompletion completion) {
            row.put("event", "request_complete");
            row.put("method", completion.method());
            row.put("route", completion.route());
            row.put("status", completion.status());
            row.put("duration_ms", completion.durationMs());
            row.put("outcome", completion.outcome());
            if (completion.errorCode() != null) {
                row.put("error_code", completion.errorCode().name());
            }
            row.put("message", completion.message());
        } else {
            var template = approvedTemplate(logger, message);
            if (template == null) {
                return;
            }
            row.put("event", "application");
            row.put("logger", logger.substring(logger.lastIndexOf('.') + 1));
            row.put("message", template);
        }
        if (event.getThrown() != null) {
            row.put("exception_type", boundedName(event.getThrown().getClass().getName()));
            row.put("stack_trace", safeTrace(event.getThrown()));
        }

        // The worker never receives a LogEvent, parameter objects, the MDC, or a Throwable.
        writer.execute(() -> write(row));
    }

    @SuppressWarnings("deprecation") // An exact allowlist match is safe regardless of the Message implementation.
    private static String approvedTemplate(String logger, Message message) {
        var format = message.getFormat();
        return LocalLogTemplates.allows(logger, format) ? format : null;
    }

    private static String safeTrace(Throwable failure) {
        var trace = new StringBuilder();
        for (int cause = 0; failure != null && cause < MAX_CAUSES; cause++, failure = failure.getCause()) {
            if (cause > 0) {
                trace.append("\nCaused by: ");
            }
            trace.append(boundedName(failure.getClass().getName()));
            var frames = failure.getStackTrace();
            for (int i = 0; i < Math.min(frames.length, MAX_FRAMES); i++) {
                var frame = frames[i];
                trace.append("\n\tat ").append(boundedName(frame.getClassName())).append('.')
                        .append(boundedName(frame.getMethodName())).append(':').append(frame.getLineNumber());
            }
        }
        return trace.toString();
    }

    private static String boundedName(String name) {
        return name.substring(0, Math.min(name.length(), 160));
    }

    private void write(Map<String, Object> row) {
        if (System.nanoTime() - retryAt >= 0) {
            try {
                file.append(row);
            } catch (IOException | InvalidPathException | SecurityException | JacksonException unavailable) {
                retryAt = System.nanoTime() + RETRY_DELAY;
                dropped.incrementAndGet();
            }
        } else {
            dropped.incrementAndGet();
        }
    }

    private void reportDrops() {
        long now = System.nanoTime();
        if (now - warnAt >= 0 && dropped.get() > 0) {
            warnAt = now + WARNING_INTERVAL;
            DELIVERY_LOG.warn("Local request logging dropped {} event(s): output unavailable or queue full.",
                    dropped.getAndSet(0));
        }
    }

    @Override
    public boolean stop(long timeout, TimeUnit timeUnit) {
        setStopping();
        writer.shutdown();
        long waitMillis = timeout > 0 ? Math.min(timeUnit.toMillis(timeout), 2_000) : 2_000;
        try {
            if (!writer.awaitTermination(waitMillis, TimeUnit.MILLISECONDS)) {
                writer.shutdownNow();
            }
        } catch (InterruptedException interrupted) {
            writer.shutdownNow();
            Thread.currentThread().interrupt();
        } finally {
            reporter.shutdownNow();
            setStopped();
        }
        return true;
    }
}
