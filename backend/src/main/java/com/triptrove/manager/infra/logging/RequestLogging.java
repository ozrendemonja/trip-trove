package com.triptrove.manager.infra.logging;

import com.triptrove.manager.application.dto.error.ErrorCodeResponse;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletRequestEvent;
import jakarta.servlet.ServletRequestListener;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.logging.log4j.CloseableThreadContext;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.logging.log4j.message.ObjectMessage;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.boot.web.servlet.ServletListenerRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.resource.ResourceHttpRequestHandler;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

@Configuration(proxyBeanMethods = false)
@Profile("local-logs")
public class RequestLogging {
    static final String REQUEST_ID = "request_id";
    private static final String REQUEST_STATE = RequestLogging.class.getName() + ".state";
    private static final String REQUEST_ID_HEADER = "X-Request-ID";
    private static final Logger COMPLETIONS = LogManager.getLogger(RequestCompletion.class);
    private static final Pattern PATH_VARIABLE_CONSTRAINT = Pattern.compile("\\{([\\w-]+):(?:[^{}]|\\{[^{}]*\\})*\\}");

    @Bean
    FilterRegistrationBean<Filter> requestCorrelationFilter() {
        var registration = new FilterRegistrationBean<Filter>(RequestLogging::correlate);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registration.setDispatcherTypes(DispatcherType.REQUEST, DispatcherType.ERROR, DispatcherType.ASYNC);
        return registration;
    }

    @Bean
    ServletListenerRegistrationBean<ServletRequestListener> requestCompletionListener() {
        return new ServletListenerRegistrationBean<>(new ServletRequestListener() {
            @Override
            public void requestDestroyed(ServletRequestEvent event) {
                complete(event.getServletRequest());
            }
        });
    }

    private static void correlate(ServletRequest incoming, ServletResponse outgoing, FilterChain chain)
            throws IOException, ServletException {
        var request = (HttpServletRequest) incoming;
        var response = (HttpServletResponse) outgoing;
        var state = (RequestState) request.getAttribute(REQUEST_STATE);
        if (state == null) {
            state = new RequestState(response, safeMethod(request.getMethod()));
            request.setAttribute(REQUEST_STATE, state);
        }
        try (var ignored = CloseableThreadContext.put(REQUEST_ID, state.id)) {
            if (!response.isCommitted()) {
                response.setHeader(REQUEST_ID_HEADER, state.id);
            }
            try {
                chain.doFilter(request, response);
            } catch (IOException | ServletException | RuntimeException | Error failure) {
                state.escaped = failure;
                throw failure;
            } finally {
                // Do not replace the original route with the container's error handler.
                if (request.getDispatcherType() != DispatcherType.ERROR
                        && request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) instanceof String pattern
                        && !("/**".equals(pattern)
                                && request.getAttribute(HandlerMapping.BEST_MATCHING_HANDLER_ATTRIBUTE) instanceof ResourceHttpRequestHandler)) {
                    state.route = PATH_VARIABLE_CONSTRAINT.matcher(pattern).replaceAll("{$1}");
                }
            }
        }
    }

    public static void recordError(WebRequest request, ErrorCodeResponse errorCode, boolean review, Throwable failure) {
        if (request.getAttribute(REQUEST_STATE, WebRequest.SCOPE_REQUEST) instanceof RequestState state) {
            state.errorCode = errorCode;
            state.review = review;
            state.handled = failure;
        }
    }

    private static void complete(ServletRequest request) {
        if (!(request.getAttribute(REQUEST_STATE) instanceof RequestState state)) {
            return;
        }
        // The container calls this after handling any ERROR dispatch, with the original response still available.
        request.removeAttribute(REQUEST_STATE);
        int status = state.response.getStatus();
        Throwable escaped = state.escaped;
        if (escaped == null && state.handled == null
                && request.getAttribute(RequestDispatcher.ERROR_EXCEPTION) instanceof Throwable failure) {
            escaped = failure;
        }
        if (escaped != null && status < 400 && !state.response.isCommitted()) {
            status = HttpServletResponse.SC_INTERNAL_SERVER_ERROR;
        }
        var completion = new RequestCompletion(state.method, state.route, status,
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - state.startedAt),
                escaped != null, state.review && status >= 400, escaped == null ? state.errorCode : null);
        try (var ignored = CloseableThreadContext.put(REQUEST_ID, state.id)) {
            COMPLETIONS.log(completion.level(), new ObjectMessage(completion), escaped == null ? state.handled : escaped);
        }
    }

    private static String safeMethod(String method) {
        return switch (method) {
            case "GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "TRACE", "CONNECT" -> method;
            default -> "OTHER";
        };
    }

    private static final class RequestState {
        private final String id = UUID.randomUUID().toString();
        private final long startedAt = System.nanoTime();
        private final HttpServletResponse response;
        private final String method;
        private String route = "unmatched";
        private ErrorCodeResponse errorCode;
        private boolean review;
        private Throwable handled;
        private Throwable escaped;

        private RequestState(HttpServletResponse response, String method) {
            this.response = response;
            this.method = method;
        }
    }
}
