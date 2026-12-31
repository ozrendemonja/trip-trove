package com.triptrove.manager.infra.logging;

import com.triptrove.manager.application.dto.error.ErrorCodeResponse;
import org.apache.logging.log4j.Level;

record RequestCompletion(String method, String route, int status, long durationMs, boolean escaped, boolean review,
                         ErrorCodeResponse errorCode) {
    String outcome() {
        if (serverError()) {
            return "server_error";
        }
        if (review) {
            return "review";
        }
        return status >= 400 ? "rejected" : "success";
    }

    Level level() {
        if (serverError()) {
            return Level.ERROR;
        }
        return status >= 400 && !review ? Level.WARN : Level.INFO;
    }

    String message() {
        return switch (outcome()) {
            case "server_error" -> "Unexpected request failure";
            case "review" -> "Itinerary change requires review";
            case "rejected" -> "Request rejected";
            default -> "Request completed";
        };
    }

    private boolean serverError() {
        return escaped || status >= 500;
    }
}
