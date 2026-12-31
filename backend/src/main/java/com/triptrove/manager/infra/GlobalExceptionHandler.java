package com.triptrove.manager.infra;

import com.triptrove.manager.application.dto.ItineraryAlternativePreviewResponse;
import com.triptrove.manager.application.dto.ItineraryBoundaryRemovalResponse;
import com.triptrove.manager.application.dto.ItineraryStayPreviewResponse;
import com.triptrove.manager.application.dto.ItineraryTransferRemovalResponse;
import com.triptrove.manager.application.dto.VisitDurationDTO;
import com.triptrove.manager.application.dto.error.ErrorCodeResponse;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.AttractionToSchedule.MissingInputs;
import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.ItineraryDayMoveDetails;
import com.triptrove.manager.domain.model.ItineraryDependency;
import com.triptrove.manager.domain.model.ItineraryItemFit;
import com.triptrove.manager.domain.model.ItineraryMoveStartChoices;
import com.triptrove.manager.domain.model.ItineraryAlternativePreview;
import com.triptrove.manager.domain.model.ItineraryBoundaryRemovalPreview;
import com.triptrove.manager.domain.model.ItineraryStayPreview;
import com.triptrove.manager.domain.model.ItineraryTimingIssue;
import com.triptrove.manager.domain.model.ItineraryTransferRemovalSummary;
import com.triptrove.manager.domain.model.ItineraryZonePreview;
import com.triptrove.manager.domain.model.ItineraryZoneStartChoices;
import com.triptrove.manager.domain.model.VisitDuration;
import com.triptrove.manager.infra.logging.RequestLogging;
import lombok.RequiredArgsConstructor;
import lombok.extern.log4j.Log4j2;
import org.springframework.beans.TypeMismatchException;
import org.springframework.context.MessageSource;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Log4j2
@RequiredArgsConstructor
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {
    private static final String DEFAULT_SERVER_ERROR_MESSAGE = "An unexpected server error occurred. Please try again later.";

    private final MessageSource messageSource;

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(HttpMessageNotReadableException exception,
                                                                  HttpHeaders headers, HttpStatusCode status,
                                                                  WebRequest request) {
        String message = exception.getCause() == null
                ? "Request body is required."
                : "Request body must contain valid JSON with the expected field types.";

        return handleExceptionInternal(exception, new ErrorResponse(ErrorCodeResponse.BAD_REQUEST, message), headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleTypeMismatch(TypeMismatchException exception, HttpHeaders headers,
                                                        HttpStatusCode status, WebRequest request) {
        String name = exception instanceof MethodArgumentTypeMismatchException argumentException
                ? argumentException.getName() : exception.getPropertyName();
        Class<?> requiredType = exception.getRequiredType();
        String expected = requiredType == null ? "a value of the expected type"
                : requiredType.isEnum() ? "one of " + Arrays.toString(requiredType.getEnumConstants())
                : "a valid " + requiredType.getSimpleName() + " value";
        String message = (name == null ? "Request value" : "Parameter '" + name + "'") + " must be " + expected + ".";

        return handleExceptionInternal(exception, new ErrorResponse(ErrorCodeResponse.BAD_REQUEST, message), headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
                                                                  HttpHeaders headers, HttpStatusCode status,
                                                                  WebRequest request) {
        String message = ex.getBindingResult().getAllErrors()
                .stream()
                .map(error -> {
                    String fieldName = error instanceof FieldError fieldError ? fieldError.getField() : error.getObjectName();
                    String errorMessage = messageSource.getMessage(error, request.getLocale());
                    return fieldName + " = " + errorMessage;
                })
                .collect(Collectors.joining("; ", "{", "}"));

        log.atWarn().log("Validation failed: '{}'", message);

        return handleExceptionInternal(ex, new ErrorResponse(ErrorCodeResponse.BAD_REQUEST, message), headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(HandlerMethodValidationException ex,
                                                                            HttpHeaders headers, HttpStatusCode status,
                                                                            WebRequest request) {
        if (ex.isForReturnValue()) {
            return handleExceptionInternal(ex, null, headers, status, request);
        }

        var message = ex.getParameterValidationResults()
                .stream()
                .flatMap(result -> result.getResolvableErrors().stream().map(error -> {
                    String fieldName = error instanceof FieldError fieldError ? fieldError.getField()
                            : error instanceof ObjectError objectError ? objectError.getObjectName()
                            : result.getMethodParameter().getParameterName();
                    if (fieldName == null) {
                        fieldName = "argument[" + result.getMethodParameter().getParameterIndex() + "]";
                    }

                    return fieldName + " = " + messageSource.getMessage(error, request.getLocale());
                }))
                .collect(Collectors.joining("; ", "{", "}"));

        log.atWarn().log("Validation failed: '{}'", message);

        return handleExceptionInternal(ex, new ErrorResponse(ErrorCodeResponse.BAD_REQUEST, message), headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception exception, Object body, HttpHeaders headers,
                                                             HttpStatusCode status, WebRequest request) {
        if (status.is5xxServerError()) {
            log.error("Request failed with HTTP {}", status.value(), exception);
        }
        var response = super.handleExceptionInternal(exception, body, headers, status, request);
        if (response != null && response.getBody() instanceof ErrorResponse error) {
            RequestLogging.recordError(request, error.errorCode(), false, exception);
        }
        return response;
    }

    @Override
    protected ResponseEntity<Object> createResponseEntity(Object body, HttpHeaders headers, HttpStatusCode status,
                                                          WebRequest request) {
        ErrorResponse response;
        if (status.is5xxServerError()) {
            response = new ErrorResponse(ErrorCodeResponse.INTERNAL_SERVER_ERROR, DEFAULT_SERVER_ERROR_MESSAGE);
        } else if (body instanceof ErrorResponse errorResponse) {
            response = errorResponse;
        } else {
            String message = body instanceof ProblemDetail problem ? problem.getDetail() : null;
            if (message == null || message.isBlank()) {
                HttpStatus httpStatus = HttpStatus.resolve(status.value());
                message = httpStatus == null ? "Request could not be processed." : httpStatus.getReasonPhrase();
            }
            ErrorCodeResponse errorCode = status.value() == HttpStatus.NOT_FOUND.value()
                    ? ErrorCodeResponse.OBJECT_NOT_FOUND : ErrorCodeResponse.BAD_REQUEST;
            response = new ErrorResponse(errorCode, message);
        }

        return ResponseEntity.status(status).headers(headers).contentType(MediaType.APPLICATION_JSON).body(response);
    }

    @ExceptionHandler(BaseApiException.class)
    protected ResponseEntity<ErrorResponse> onBaseApiException(BaseApiException exception, WebRequest request) {
        var responseCode = ErrorCodeResponse.from(exception.getErrorCode());
        var userMessage = userMessage(exception);
        var context = exception.getContext();
        MissingInputs schedulingInputs = null;
        ItineraryMoveStartChoices moveStartChoices = null;
        var zonePreview = !context.isEmpty() && context.getLast() instanceof ItineraryZonePreview preview ? preview : null;
        var stayPreview = !context.isEmpty() && context.getLast() instanceof ItineraryStayPreview preview
                ? ItineraryStayPreviewResponse.from(preview) : null;
        var alternativePreview = !context.isEmpty() && context.getLast() instanceof ItineraryAlternativePreview preview
                ? ItineraryAlternativePreviewResponse.from(preview) : null;
        var boundaryRemoval = !context.isEmpty() && context.getLast() instanceof ItineraryBoundaryRemovalPreview preview
                ? ItineraryBoundaryRemovalResponse.from(preview) : null;
        var dayMovePreview = !context.isEmpty() && context.getLast() instanceof ItineraryDayMoveDetails preview ? preview : null;
        var visitDuration = !context.isEmpty() && context.getLast() instanceof VisitDuration duration
                ? VisitDurationDTO.from(duration) : null;
        ItineraryZoneStartChoices zoneStartChoices = null;
        List<ItineraryTransferRemovalResponse> transfersToRemove = null;
        if (exception.getErrorCode() == BaseApiException.ErrorCode.ITINERARY_INPUT_REQUIRED
                && exception.getContext().getLast() instanceof MissingInputs inputs) {
            schedulingInputs = inputs;
            log.warn("Scheduling needs more input: {}", inputs);
        } else if (exception.getErrorCode() == BaseApiException.ErrorCode.ITINERARY_MOVE_START_CHOICE_REQUIRED
                && exception.getContext().getFirst() instanceof ItineraryMoveStartChoices choices) {
            moveStartChoices = choices;
            log.warn("Moving an itinerary entry requires a start choice: {}", choices);
        } else if (alternativePreview != null) {
            log.info("The new itinerary alternative requires confirmation");
        } else if (stayPreview != null) {
            log.info("The linked stay change requires confirmation: {}", stayPreview.action());
        } else if (dayMovePreview != null) {
            log.info("Itinerary day move requires review: {}", userMessage);
        } else if (zonePreview != null) {
            if (zonePreview.approval() == null) {
                log.warn("Itinerary zone edit blocked: {}", exception.getCause());
            } else {
                log.info("Itinerary zone edit requires review of {} entries", zonePreview.entries().size());
            }
        } else if (exception.getErrorCode() == BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES
                && exception.getContext().size() > 1
                && exception.getContext().get(1) instanceof ItineraryZoneStartChoices choices) {
            zoneStartChoices = choices;
            log.info("An itinerary zone edit requires a start choice for {}", choices.name());
        } else if (exception.getErrorCode() == BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES
                && exception.getContext().size() > 1
                && exception.getContext().getFirst() == ItineraryDependency.TRANSFERS_TO_REMOVE
                && exception.getContext().get(1) instanceof ItineraryTransferRemovalSummary[] removals) {
            transfersToRemove = Arrays.stream(removals).map(ItineraryTransferRemovalResponse::from).toList();
            log.warn("Itinerary change must list {} transfers to remove", removals.length);
        } else {
            log.error("Domain error {} - {}: ", exception.getErrorCode(), userMessage, exception);
        }

        Integer maximumPlannedMinutes = null;
        if (!exception.getContext().isEmpty()
                && exception.getContext().getLast() instanceof ItineraryItemFit fit) {
            maximumPlannedMinutes = fit.maximumPlannedMinutes();
        }
        boolean review = schedulingInputs != null || moveStartChoices != null || alternativePreview != null
                || stayPreview != null || boundaryRemoval != null || zoneStartChoices != null || transfersToRemove != null
                || (zonePreview != null && zonePreview.approval() != null)
                || (dayMovePreview != null && !dayMovePreview.blocked());
        RequestLogging.recordError(request, responseCode, review, exception);
        return ResponseEntity.status(httpStatus(responseCode)).contentType(MediaType.APPLICATION_JSON)
                .body(new ErrorResponse(responseCode, userMessage, schedulingInputs, moveStartChoices, transfersToRemove,
                        maximumPlannedMinutes, zonePreview, zoneStartChoices, stayPreview, alternativePreview, boundaryRemoval,
                        dayMovePreview, visitDuration));
    }

    @ExceptionHandler(Exception.class)
    protected ResponseEntity<ErrorResponse> onOtherException(Exception exception, WebRequest request) {
        if (NestedExceptionUtils.getMostSpecificCause(exception) instanceof BaseApiException domainException) {
            return onBaseApiException(domainException, request);
        }
        log.error("Unexpected request failure", exception);
        RequestLogging.recordError(request, ErrorCodeResponse.INTERNAL_SERVER_ERROR, false, exception);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).contentType(MediaType.APPLICATION_JSON)
                .body(new ErrorResponse(ErrorCodeResponse.INTERNAL_SERVER_ERROR, DEFAULT_SERVER_ERROR_MESSAGE));
    }

    private String userMessage(BaseApiException exception) {
        var key = "error." + exception.getErrorCode();
        if (exception.getErrorCode() == BaseApiException.ErrorCode.RESOURCE_HAS_DEPENDENCIES
                && !exception.getContext().isEmpty()
                && exception.getContext().getFirst() instanceof ItineraryDependency dependency) {
            key += "." + dependency;
        }
        if (!exception.getContext().isEmpty() && exception.getContext().getFirst() instanceof ItineraryTimingIssue issue) {
            key += "." + issue;
        }
        return messageSource.getMessage(key,
                exception.getContext().stream().map(String::valueOf).toArray(),
                "Request could not be processed due to a domain constraint.", Locale.ENGLISH);
    }

    private HttpStatus httpStatus(ErrorCodeResponse errorCode) {
        return switch (errorCode) {
            case NAME_CONFLICT, ISO_CODE_CONFLICT, RESOURCE_HAS_DEPENDENCIES,
                 ATTRACTION_ALREADY_ADDED_TO_TRIP, ITINERARY_CHECK_STALE -> HttpStatus.CONFLICT;
            case OBJECT_NOT_FOUND -> HttpStatus.NOT_FOUND;
            case BAD_REQUEST -> HttpStatus.BAD_REQUEST;
            case INTERNAL_SERVER_ERROR -> HttpStatus.INTERNAL_SERVER_ERROR;
        };
    }
}
