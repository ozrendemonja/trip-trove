package com.triptrove.manager.application.controller;

import com.triptrove.manager.application.dto.AddItineraryItemRequest;
import com.triptrove.manager.application.dto.CreateItineraryStayRequest;
import com.triptrove.manager.application.dto.ExtractGroupedAttractionRequest;
import com.triptrove.manager.application.dto.ItineraryItemFields;
import com.triptrove.manager.application.dto.ItineraryTransferDTO;
import com.triptrove.manager.application.dto.JoinItineraryAttractionRequest;
import com.triptrove.manager.application.dto.MoveItineraryDayRequest;
import com.triptrove.manager.application.dto.MoveItineraryEntryRequest;
import com.triptrove.manager.application.dto.RemoveItineraryDayContentsRequest;
import com.triptrove.manager.application.dto.RemoveItineraryEntryRequest;
import com.triptrove.manager.application.dto.ReorderGroupedAttractionsRequest;
import com.triptrove.manager.application.dto.ScheduleAttractionRequest;
import com.triptrove.manager.application.dto.TransportItemFields;
import com.triptrove.manager.application.dto.UpdateGroupedAttractionContributionRequest;
import com.triptrove.manager.application.dto.UpdateItineraryBoundaryTransferRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryEndRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryFixedStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryPlannedLengthRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryStayRequest;
import com.triptrove.manager.application.dto.UpdateItineraryTimeZoneRequest;
import com.triptrove.manager.application.dto.UpdateItineraryTransferRequest;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.ItineraryBoundaryTransfer.Direction;
import com.triptrove.manager.domain.model.ItineraryZoneReview;
import com.triptrove.manager.domain.service.ItineraryDayEditor;
import com.triptrove.manager.domain.service.ItineraryScheduling;
import com.triptrove.manager.domain.service.ItineraryEntryEditor;
import com.triptrove.manager.domain.service.ItineraryStayEditor;
import com.triptrove.manager.infra.WebConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.net.URI;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping(path = "/trips/{tripId:\\d+}/itinerary", version = WebConfig.V1)
@RequiredArgsConstructor
@Tag(name = "Trips")
public class ItineraryEntryController {
    private final ItineraryScheduling scheduling;
    private final ItineraryEntryEditor entryEditor;
    private final ItineraryStayEditor stayEditor;
    private final ItineraryDayEditor dayEditor;

    @PostMapping("/days/{date}/move")
    @Operation(summary = "Move or swap the contents of two days in the same itinerary")
    @ApiResponse(responseCode = "204", description = "Itinerary day plans moved or swapped",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid date or a blocked timing proposal",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "409", description = "The day move requires review or cannot be applied",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> moveItineraryDay(@PathVariable Long tripId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestBody @Valid MoveItineraryDayRequest request) {
        dayEditor.move(tripId, date, request.targetDate(),
                request.startOffsets() == null ? Map.of() : request.startOffsets(), request.confirmation(), request.reviewOnly());
        return itineraryUpdated(tripId);
    }

    @DeleteMapping("/days/{date}/contents")
    @Operation(summary = "Remove the confirmed plans of one itinerary day without changing the trip dates")
    @ApiResponse(responseCode = "204", description = "Day plans removed",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid date, confirmation or a blocked timing proposal",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "409", description = "There are no plans to remove or the removal must be reviewed again",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> removeItineraryDayContents(@PathVariable Long tripId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestBody @Valid RemoveItineraryDayContentsRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        dayEditor.removeContents(tripId, date, request.toApproval(), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/time-zone")
    @Operation(summary = "Correct the initial itinerary time zone")
    @EntryUpdateResponses
    @ZoneReviewResponse
    public ResponseEntity<Void> updateItineraryTimeZone(@PathVariable Long tripId,
            @RequestBody @Valid UpdateItineraryTimeZoneRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.correctInitialZone(tripId, request.timeZone(), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PostMapping("/attractions")
    @Operation(summary = "Schedule an attraction on an itinerary day")
    @ApiResponse(responseCode = "204", description = "Attraction scheduled successfully",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid proposed interval or missing scheduling inputs",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "Trip or trip attraction not found",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @TransferConflictResponse
    public ResponseEntity<Void> scheduleAttraction(@PathVariable Long tripId,
            @RequestBody @Valid ScheduleAttractionRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        scheduling.scheduleAttractionOnDay(tripId, request.date(), request.toSchedulingInput(), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PostMapping("/items")
    @Operation(summary = "Add a timed meal, transport or other item to an itinerary day")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "The insertion position or transfers to remove changed",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> addItineraryItem(@PathVariable Long tripId, @RequestBody @Valid AddItineraryItemRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.addItem(tripId, request.toItemToAdd(), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PostMapping("/stays")
    @Operation(summary = "Add a stay and its check-in and check-out in one operation")
    @EntryUpdateResponses
    @StayReviewResponse
    public ResponseEntity<Void> addItineraryStay(@PathVariable Long tripId,
            @RequestBody @Valid CreateItineraryStayRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String review) {
        stayEditor.add(tripId, request.toStayToAdd(), ItineraryZoneReview.parse(review));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/stays/{stayId:\\d+}")
    @Operation(summary = "Edit a stay, relocating its existing endpoints together when dates change")
    @EntryUpdateResponses
    @StayReviewResponse
    public ResponseEntity<Void> updateItineraryStay(@PathVariable Long tripId, @PathVariable Long stayId,
            @RequestBody @Valid UpdateItineraryStayRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String review) {
        stayEditor.update(tripId, stayId, request.toStayToEdit(), ItineraryZoneReview.parse(review));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/item")
    @Operation(summary = "Edit a meal or other item's name, planned length, start lock and note")
    @TimingUpdateResponses
    public ResponseEntity<Void> updateItineraryItem(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid ItineraryItemFields request) {
        entryEditor.updateItem(tripId, entryId, request.name(), request.plannedMinutes().intValueExact(),
                request.fixedStart(), request.note());
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/transport")
    @Operation(summary = "Edit a transport item's route, length or arrival, start lock and note")
    @TimingUpdateResponses
    @ZoneReviewResponse
    public ResponseEntity<Void> updateItineraryTransport(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid TransportItemFields request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.updateTransport(tripId, entryId, request.toItem(), request.toLength(), request.fixedStart(),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PostMapping("/entries/{hostEntryId:\\d+}/grouped-attractions")
    @Operation(summary = "Join a trip attraction to an attraction entry, or a dish or drink to a meal")
    @EntryUpdateResponses
    @TransferConflictResponse
    public ResponseEntity<Void> joinItineraryAttraction(@PathVariable Long tripId,
            @PathVariable Long hostEntryId,
            @RequestBody @Valid JoinItineraryAttractionRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        var transfersToRemoveWithSourceEntry =
                ItineraryTransferDTO.toSummaries(request.transfersToRemoveWithSourceEntry());
        entryEditor.joinAttraction(tripId, hostEntryId, request.attractionId(), request.sourceEntryId(),
                request.toVisitDuration(), transfersToRemoveWithSourceEntry, request.boundaryApproval(),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{hostEntryId:\\d+}/grouped-attractions/{attractionId:\\d+}/duration-contribution")
    @Operation(summary = "Replace a member's saved duration contribution on an attraction entry")
    @TimingUpdateResponses
    @ApiResponse(responseCode = "409", description = "The attraction is no longer grouped on the requested entry",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> updateGroupedAttractionContribution(@PathVariable Long tripId,
            @PathVariable Long hostEntryId, @PathVariable Long attractionId,
            @RequestBody @Valid UpdateGroupedAttractionContributionRequest request) {
        entryEditor.updateGroupedAttractionContribution(tripId, hostEntryId, attractionId,
                request.contributionMinutes().intValueExact());
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{hostEntryId:\\d+}/grouped-attractions/order")
    @Operation(summary = "Save the order of the grouped attractions on an itinerary entry")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "The requested members do not match the saved group",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> reorderGroupedAttractions(@PathVariable Long tripId, @PathVariable Long hostEntryId,
            @RequestBody @Valid ReorderGroupedAttractionsRequest request) {
        entryEditor.reorderGroupedAttractions(tripId, hostEntryId, request.attractionIds());
        return itineraryUpdated(tripId);
    }

    @PostMapping("/entries/{hostEntryId:\\d+}/grouped-attractions/{attractionId:\\d+}/move-to-entry/{destinationEntryId:\\d+}")
    @Operation(summary = "Move a grouped attraction between attraction entries or between meals")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "The attraction is no longer grouped on the requested entry",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> moveGroupedAttraction(@PathVariable Long tripId, @PathVariable Long hostEntryId,
            @PathVariable Long attractionId, @PathVariable @Positive Long destinationEntryId) {
        entryEditor.moveGroupedAttraction(tripId, hostEntryId, attractionId, destinationEntryId);
        return itineraryUpdated(tripId);
    }

    @PostMapping("/entries/{hostEntryId:\\d+}/grouped-attractions/{attractionId:\\d+}/extract")
    @Operation(summary = "Extract a member of an attraction entry using its saved contribution as planned length")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "The group, destination or transfers to remove changed",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> extractGroupedAttraction(@PathVariable Long tripId, @PathVariable Long hostEntryId,
            @PathVariable Long attractionId, @RequestBody @Valid ExtractGroupedAttractionRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        var start = request.startTime() == null ? null : LocalTime.parse(request.startTime());
        entryEditor.extractGroupedAttraction(tripId, hostEntryId, attractionId, request.date(), request.alternativeId(),
                request.beforeEntryId(),
                start, ItineraryTransferDTO.toSummaries(request.transfersToRemoveAtInsertionPoint()),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @DeleteMapping("/entries/{hostEntryId:\\d+}/grouped-attractions/{attractionId:\\d+}")
    @Operation(summary = "Remove a grouped attraction without removing it from the trip")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "The attraction is no longer grouped on the requested entry",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> removeGroupedAttraction(@PathVariable Long tripId, @PathVariable Long hostEntryId,
            @PathVariable Long attractionId) {
        entryEditor.removeGroupedAttraction(tripId, hostEntryId, attractionId);
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/start")
    @Operation(summary = "Set an entry's local start, keeping its length and moving it into an earlier gap if it fits")
    @TimingUpdateResponses
    @ApiResponse(responseCode = "409", description = "Review disconnected transfers, zone changes or a proposed alternative",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> updateItineraryEntryStart(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid UpdateItineraryEntryStartRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.updateItineraryEntryStart(tripId, entryId, LocalTime.parse(request.startTime()),
                ItineraryTransferDTO.toSummaries(request.transfersToRemove()), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/end")
    @Operation(summary = "Set an itinerary entry's local end date and clock, keeping its start")
    @TimingUpdateResponses
    @ZoneReviewResponse
    public ResponseEntity<Void> updateItineraryEntryEnd(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid UpdateItineraryEntryEndRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.updateItineraryEntryEnd(tripId, entryId, request.endDate(), LocalTime.parse(request.endTime()),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/planned-length")
    @Operation(summary = "Set an itinerary entry's planned length in minutes, keeping its start")
    @TimingUpdateResponses
    @ZoneReviewResponse
    public ResponseEntity<Void> updateItineraryEntryPlannedLength(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid UpdateItineraryEntryPlannedLengthRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.updateItineraryEntryPlannedLength(tripId, entryId, request.plannedMinutes().intValueExact(),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/fixed-start")
    @Operation(summary = "Lock or unlock an itinerary entry's start without changing its interval")
    @TimingUpdateResponses
    public ResponseEntity<Void> updateItineraryEntryFixedStart(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid UpdateItineraryEntryFixedStartRequest request) {
        entryEditor.updateItineraryEntryFixedStart(tripId, entryId, request.fixedStart());
        return itineraryUpdated(tripId);
    }

    @PutMapping("/transfers/{fromEntryId:\\d+}/{toEntryId:\\d+}")
    @Operation(summary = "Set the transfer between two consecutive entries on the same day")
    @TimingUpdateResponses
    @TransferConflictResponse
    public ResponseEntity<Void> updateItineraryTransfer(@PathVariable Long tripId, @PathVariable @Positive Long fromEntryId,
            @PathVariable @Positive Long toEntryId, @RequestBody @Valid UpdateItineraryTransferRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.updateTransfer(tripId, fromEntryId, request.toTransfer(toEntryId), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @DeleteMapping("/transfers/{fromEntryId:\\d+}/{toEntryId:\\d+}")
    @Operation(summary = "Remove the entered transfer between two consecutive entries")
    @EntryUpdateResponses
    @TransferConflictResponse
    public ResponseEntity<Void> removeItineraryTransfer(@PathVariable Long tripId, @PathVariable @Positive Long fromEntryId,
            @PathVariable @Positive Long toEntryId,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.removeTransfer(tripId, fromEntryId, toEntryId, ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @PutMapping("/alternatives/{alternativeId:\\d+}/transfers/{direction}")
    @Operation(summary = "Set an alternative's incoming or outgoing boundary transfer")
    @TimingUpdateResponses
    public ResponseEntity<Void> updateItineraryBoundaryTransfer(@PathVariable Long tripId,
            @PathVariable @Positive Long alternativeId, @PathVariable Direction direction,
            @RequestBody @Valid UpdateItineraryBoundaryTransferRequest request) {
        entryEditor.replaceAlternativeBoundary(tripId, alternativeId, direction, request.toTransfer());
        return itineraryUpdated(tripId);
    }

    @DeleteMapping("/alternatives/{alternativeId:\\d+}/transfers/{direction}")
    @Operation(summary = "Remove an alternative's incoming or outgoing boundary transfer")
    @EntryUpdateResponses
    public ResponseEntity<Void> removeItineraryBoundaryTransfer(@PathVariable Long tripId,
            @PathVariable @Positive Long alternativeId, @PathVariable Direction direction) {
        entryEditor.replaceAlternativeBoundary(tripId, alternativeId, direction, null);
        return itineraryUpdated(tripId);
    }

    @PutMapping("/entries/{entryId:\\d+}/position")
    @Operation(summary = "Move an itinerary entry to a position on the main path or an existing alternative")
    @EntryUpdateResponses
    @TransferConflictResponse
    public ResponseEntity<Void> moveItineraryEntry(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody @Valid MoveItineraryEntryRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        entryEditor.moveEntry(tripId, entryId, request.date(), request.alternativeId(), request.beforeEntryId(), request.startOffset(),
                request.transferSummariesToRemove(), request.boundaryApproval(), ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    @DeleteMapping("/entries/{entryId:\\d+}")
    @Operation(summary = "Remove an itinerary entry, or confirm removal of both endpoints of a stay")
    @EntryUpdateResponses
    @ApiResponse(responseCode = "409", description = "Review the stay, grouped attractions or transfers to remove",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    public ResponseEntity<Void> removeItineraryEntry(@PathVariable Long tripId, @PathVariable Long entryId,
            @RequestBody(required = false) @Valid RemoveItineraryEntryRequest request,
            @RequestHeader(name = ItineraryZoneReview.HEADER, required = false) String zoneReview) {
        var groupedIds = request == null ? null : request.groupedAttractionIdsToRemove();
        entryEditor.removeEntry(tripId, entryId, request == null ? List.of() : request.transferSummariesToRemove(),
                groupedIds == null ? List.of() : groupedIds, request == null ? null : request.boundaryApproval(),
                ItineraryZoneReview.parse(zoneReview));
        return itineraryUpdated(tripId);
    }

    private static ResponseEntity<Void> itineraryUpdated(Long tripId) {
        URI location = ServletUriComponentsBuilder.fromCurrentContextPath()
                .path("/trips/{tripId}/itinerary")
                .buildAndExpand(tripId)
                .toUri();
        return ResponseEntity.noContent().location(location).build();
    }

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "409", description = "Review the proposed itinerary zones and clocks before saving",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    private @interface ZoneReviewResponse {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "409", description = "Review the linked stay change or choose a repeated clock",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    private @interface StayReviewResponse {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "204", description = "Entry timing updated",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid timing or conflict with the itinerary",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "Entry not found in the trip",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    private @interface TimingUpdateResponses {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "204", description = "Itinerary entry updated",
            headers = @Header(name = "Location", description = "URI of the updated itinerary",
                    schema = @Schema(type = "string", format = "uri")))
    @ApiResponse(responseCode = "400", description = "Invalid position or conflict with the itinerary",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "Entry or destination entry not found in the trip",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    private @interface EntryUpdateResponses {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "409", description = "Transfer neighbours changed or transfersToRemove does not match the change",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    private @interface TransferConflictResponse {}
}
