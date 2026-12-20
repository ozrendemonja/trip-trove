package com.triptrove.manager.application.controller;

import com.triptrove.manager.application.dto.*;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.TripBoardItem;
import com.triptrove.manager.domain.model.ItineraryRemoval;
import com.triptrove.manager.domain.model.ItineraryZoneReview;
import com.triptrove.manager.domain.service.TripService;
import com.triptrove.manager.infra.WebConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping(path = "/trips", version = WebConfig.V1)
@RequiredArgsConstructor
@Tag(name = "Trips")
public class TripController {
    private final TripService tripService;

    @PostMapping()
    @Operation(summary = "Save new trip", responses = {
            @ApiResponse(description = "Trip saved successfully", responseCode = "201"),
            @ApiResponse(description = "Trip already exists for the given date interval”", responseCode = "409", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public ResponseEntity<Void> saveTrip(@RequestBody @Valid SaveTripRequest tripRequest) {
        var trip = tripService.saveTrip(tripRequest.tripName(), tripRequest.fromDate(), tripRequest.toDate());

        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(trip.getId())
                .toUri();
        return ResponseEntity.created(location).build();
    }

    @GetMapping()
    @Operation(summary = "List keyset-paginated trips by last modification time (creation time if never modified), then identifier. " +
            "Use the requested direction for both keys, or descending if none is provided. " +
            "With date, return all matching trips without pagination in creation-time descending order.", parameters = {
            @Parameter(name = "sd", description = "ASC for Oldest or DESC for Newest; defaults to DESC. Ignored for date lookup."),
            @Parameter(name = "date", description = "Return all trips whose date range includes this date, without pagination.")
    }, responses = {
            @ApiResponse(responseCode = "200", description = "Content array; cursor pagination ends on an empty array",
                    content = @Content(mediaType = "application/json", array = @ArraySchema(schema = @Schema(implementation = GetTripResponse.class)))),
            @ApiResponse(responseCode = "400", description = "Invalid cursor, direction, or date",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public List<GetTripResponse> getTrips(
            @RequestParam(defaultValue = "DESC", name = "sd") SortDirectionParameter sortDirection,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @Valid @ParameterObject TripParameter after) {
        if (date != null) {
            return tripService.getTripsContaining(date).stream()
                    .map(GetTripResponse::from)
                    .toList();
        }
        var afterTrip = after.toScrollPosition();
        return tripService.getTrips(afterTrip, sortDirection.toSortDirection())
                .stream()
                .map(GetTripResponse::from)
                .toList();
    }

    @GetMapping("/{id:\\d+}")
    @Operation(summary = "Retrieve trip by id", responses = {
            @ApiResponse(description = "Requested trip overview", responseCode = "200"),
    })
    public GetTripOverviewResponse getTrip(@PathVariable Long id) {
        return GetTripOverviewResponse.from(tripService.getTrip(id));
    }

    @GetMapping("/{id:\\d+}/itinerary")
    @Operation(summary = "Retrieve the trip's itinerary with its days in date order", responses = {
            @ApiResponse(description = "Itinerary details", responseCode = "200"),
            @ApiResponse(description = "Itinerary not found", responseCode = "404",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public GetItineraryResponse getItinerary(@PathVariable Long id) {
        return GetItineraryResponse.from(tripService.getItinerary(id));
    }

    @PostMapping("/{id:\\d+}/itinerary/check")
    @Operation(summary = "Record a manual check of the whole itinerary")
    @ApiResponse(responseCode = "204", description = "Itinerary check recorded",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "404", description = "Itinerary not found",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "409", description = "Displayed check context is stale; reload before confirming again",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> checkItinerary(@PathVariable Long id, @Valid @RequestBody CheckItineraryRequest request) {
        tripService.markItineraryChecked(id, request.checkContext());
        return itineraryUpdated(id);
    }

    @PutMapping("/{id:\\d+}/itinerary/days/{date}/note")
    @Operation(summary = "Set or clear a day's itinerary note")
    @ApiResponse(responseCode = "204", description = "Day note updated",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid date or note",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "Day not found in the trip",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> updateItineraryDayNote(@PathVariable Long id,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @Valid @RequestBody UpdateItineraryDayNoteRequest request) {
        tripService.updateItineraryDayNote(id, date, request.note());
        return itineraryUpdated(id);
    }

    private static ResponseEntity<Void> itineraryUpdated(Long id) {
        URI location = ServletUriComponentsBuilder.fromCurrentContextPath()
                .path("/trips/{id}/itinerary")
                .buildAndExpand(id)
                .toUri();
        return ResponseEntity.noContent().location(location).build();
    }

    @PutMapping("/{id:\\d+}/name")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update trip name", responses = {
            @ApiResponse(description = "Trip name is updated", responseCode = "204"),
    })
    public void updateTripDetail(@PathVariable Long id, @RequestBody @Valid UpdateTripNameRequest tripNameRequest) {
        tripService.updateTripName(id, tripNameRequest.tripName());
    }

    @GetMapping("/{id:\\d+}/range/impact")
    @Operation(summary = "Map the itinerary onto proposed dates without saving")
    @ApiResponse(responseCode = "200", description = "Trip range impact",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = TripRangeImpactResponse.class)))
    @ApiResponse(responseCode = "400", description = "Invalid proposed dates",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "Itinerary not found",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "409", description = "The chosen date-change intent no longer applies",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public TripRangeImpactResponse getTripRangeImpact(@PathVariable Long id, @Valid @ParameterObject UpdateTripRangeRequest range) {
        return TripRangeImpactResponse.from(tripService.getTripRangeImpact(id, range.toChange()));
    }

    @PutMapping("/{id:\\d+}/range")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update trip range", responses = {
            @ApiResponse(description = "Trip range is updated", responseCode = "204"),
            @ApiResponse(description = "Invalid dates, clock resolution or itinerary timing", responseCode = "400",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(description = "The impact needs review, would omit itinerary content, or conflicts with another trip",
                    responseCode = "409",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public void updateTripRange(@PathVariable Long id, @RequestBody @Valid UpdateTripRangeRequest tripRangeRequest) {
        tripService.updateTripRange(id, tripRangeRequest.toChange());
    }

    @DeleteMapping(path = "/{id:\\d+}")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete trip by its id", responses = {
            @ApiResponse(description = "Deleted trip by its id", responseCode = "204"),
    })
    public void detachAttraction(@PathVariable Long id) {
        tripService.deleteTrip(id);
    }

    @PostMapping("/{id:\\d+}/attractions")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Add attraction under trip", responses = {
            @ApiResponse(description = "Attraction added successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction already added under the given trip", responseCode = "409", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void attachAttraction(@PathVariable Long id, @RequestBody @Valid AddAttractionUnderTripRequest attraction) {
        tripService.attachAttraction(id, attraction.attractionId(), attraction.attractionGroup().toGroup());
    }

    @PostMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/review")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Review attraction under trip", responses = {
            @ApiResponse(description = "Attraction reviewed successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void reviewAttraction(@PathVariable Long id, @PathVariable Long attractionId, @RequestBody @Valid ReviewTripAttractionRequest request) {
        tripService.reviewAttraction(id, attractionId,
                request.rating().toRating(),
                request.reviewNote());
    }

    @DeleteMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/review")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Clear review for attraction under trip", responses = {
            @ApiResponse(description = "Attraction review cleared successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void clearReview(@PathVariable Long id, @PathVariable Long attractionId) {
        tripService.clearReview(id, attractionId);
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/group")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction group under trip", responses = {
            @ApiResponse(description = "Attraction group updated successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))}),
            @ApiResponse(description = "The itinerary removal is missing or no longer matches the itinerary", responseCode = "409",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public void updateAttractionGroup(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateAttractionGroupRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        tripService.updateAttractionGroup(id, attractionId, request.attractionGroup().toGroup(),
                reviewedRemoval(request.toItineraryRemoval(), zoneReview));
    }

        @PutMapping("/{id:\\d+}/board/attractions/{attractionId:\\d+}")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Move attraction on trip board",
            description = "Moves an attraction to the target board group between the requested neighboring attractions.",
            responses = {
                    @ApiResponse(description = "Attraction moved successfully", responseCode = "204"),
                    @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                            {@Content(mediaType = "application/json", schema =
                            @Schema(implementation = ErrorResponse.class))}),
                    @ApiResponse(description = "The itinerary removal is missing or no longer matches the itinerary", responseCode = "409",
                            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
            })
    public void moveAttractionOnBoard(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid MoveAttractionOnBoardRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        tripService.moveAttractionOnBoard(id, attractionId, request.targetGroup().toGroup(),
                request.previousAttractionId(), request.nextAttractionId(),
                reviewedRemoval(request.toItineraryRemoval(), zoneReview));
    }

        @PutMapping("/{id:\\d+}/board")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Arrange trip board", responses = {
            @ApiResponse(description = "Trip board arranged successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))}),
            @ApiResponse(description = "A scheduled attraction cannot be excluded", responseCode = "409",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public void arrangeTripBoard(@PathVariable Long id, @RequestBody @Valid ArrangeTripBoardRequest request) {
        var boardItems = request.attractions().stream()
                .map(item -> new TripBoardItem(item.attractionId(), item.group().toGroup()))
                .toList();
        tripService.arrangeTripBoard(id, boardItems);
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/must-visit")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction must visit under trip", responses = {
            @ApiResponse(description = "Attraction must visit updated successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void updateAttractionMustVisit(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateTripAttractionMustVisitRequest request) {
        tripService.updateAttractionMustVisit(id, attractionId, request.mustVisit());
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/would-visit-again")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update would visit again flag for attraction under trip", responses = {
            @ApiResponse(description = "Would visit again updated successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void updateAttractionWouldVisitAgain(@PathVariable Long id, @PathVariable Long attractionId, @RequestBody @Valid UpdateTripAttractionWouldVisitAgainRequest request) {
        tripService.updateAttractionWouldVisitAgain(id, attractionId, request.wouldVisitAgain());
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/working-hours")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction working hours under trip", responses = {
            @ApiResponse(description = "Attraction working hours updated successfully", responseCode = "204"),
            @ApiResponse(description = "Missing or invalid working hours calendar", responseCode = "400", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))}),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void updateAttractionWorkingHours(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateTripAttractionWorkingHoursRequest request) {
        tripService.updateAttractionWorkingHours(id, attractionId, request.toDomain());
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/visit-time")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction visit duration under trip", responses = {
            @ApiResponse(description = "Attraction visit duration updated successfully", responseCode = "204"),
            @ApiResponse(description = "Missing or invalid visit duration", responseCode = "400", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))}),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void updateAttractionVisitTime(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateTripAttractionVisitTimeRequest request) {
        tripService.updateAttractionVisitDuration(id, attractionId, request.toDomain());
    }

    @PutMapping("/{id:\\d+}/attractions/{attractionId:\\d+}/note")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction note under trip", responses = {
            @ApiResponse(description = "Attraction note updated successfully", responseCode = "204"),
            @ApiResponse(description = "Attraction not found under trip", responseCode = "404", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public void updateAttractionNote(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateTripAttractionNoteRequest request) {
        tripService.updateAttractionNote(id, attractionId, request.note());
    }

    @DeleteMapping("/{id:\\d+}/attractions/{attractionId:\\d+}")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Remove attraction from trip", responses = {
            @ApiResponse(description = "Attraction removed from trip", responseCode = "204"),
            @ApiResponse(description = "The itinerary removal is missing or no longer matches the itinerary", responseCode = "409",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public void detachAttraction(@PathVariable Long id, @PathVariable Long attractionId,
            @RequestBody(required = false) @Valid ItineraryRemovalRequest itineraryRemoval,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        tripService.detachAttraction(id, attractionId,
                reviewedRemoval(itineraryRemoval == null ? null : itineraryRemoval.toItineraryRemoval(), zoneReview));
    }

    private static ItineraryRemoval reviewedRemoval(ItineraryRemoval removal, String zoneReview) {
        return removal == null ? null : removal.withZoneReview(ItineraryZoneReview.parse(zoneReview));
    }

    @GetMapping("/{id:\\d+}/attractions")
    @Operation(summary = "Get all attractions for a trip", responses = {
            @ApiResponse(description = "List of attractions under the trip", responseCode = "200"),
    })
    public List<GetTripAttractionResponse> getAttractions(@PathVariable Long id) {
        return tripService.getAttractions(id).stream()
                .map(GetTripAttractionResponse::from)
                .toList();
    }

    @GetMapping("/countries/summary")
    @Operation(summary = "Countries summary for trips", responses = {
            @ApiResponse(description = "Countries summary", responseCode = "204"),
    })
    public GetCountriesSummaryResponse getCountriesSummary() {
        var countriesSummary = tripService.getCountriesSummary();
        return GetCountriesSummaryResponse.from(countriesSummary);
    }

    @GetMapping("/countries/visit-summary")
    @Operation(summary = "Per-country visit summary based on attractions and trip statuses", responses = {
            @ApiResponse(description = "Per-country visit summary list", responseCode = "200"),
    })
    public List<GetCountryVisitSummaryResponse> getCountryVisitSummaries() {
        return tripService.getCountryVisitSummaries()
                .stream()
                .map(GetCountryVisitSummaryResponse::from)
                .toList();
    }

    @PostMapping("/{id:\\d+}/attractions/visit-history")
    @Operation(summary = "Get past visit history for the given attractions, excluding the current trip", responses = {
            @ApiResponse(description = "Visit history grouped by attraction id", responseCode = "200"),
    })
    public List<GetAttractionVisitHistoryResponse> getAttractionVisitHistory(@PathVariable Long id,
                                                                             @RequestBody @Valid GetVisitHistoryRequest request) {
        var history = tripService.getVisitHistory(id, request.attractionIds());
        return GetAttractionVisitHistoryResponse.from(history);
    }

}