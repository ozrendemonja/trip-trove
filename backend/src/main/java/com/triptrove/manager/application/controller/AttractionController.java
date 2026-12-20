package com.triptrove.manager.application.controller;

import com.triptrove.manager.application.dto.*;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.service.AttractionService;
import com.triptrove.manager.infra.WebConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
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
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping(path = "/attractions", version = WebConfig.V1)
@RequiredArgsConstructor
@Tag(name = "Attractions")
public class AttractionController {
    private final AttractionService attractionService;

    @PostMapping()
    @Operation(summary = "Save new attraction", responses = {
            @ApiResponse(description = "Attraction saved successfully", responseCode = "201"),
            @ApiResponse(description = "Attraction already exists", responseCode = "409", content =
                    {@Content(mediaType = "application/json", schema =
                    @Schema(implementation = ErrorResponse.class))})
    })
    public ResponseEntity<Void> saveAttraction(@RequestBody @Valid SaveAttractionRequest attractionRequest) {
        var attraction = attractionService.saveAttraction(attractionRequest.regionId(), attractionRequest.cityId(), attractionRequest.mainAttractionId(), attractionRequest.infoFrom(), attractionRequest.toAttraction());

        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(attraction.getId())
                .toUri();
        return ResponseEntity.created(location).build();
    }

    @GetMapping()
    @Operation(summary = "List keyset-paginated attractions by last modification time (creation time if never modified), then identifier. " +
            "Use the requested direction for both keys, or descending if none is provided.", parameters = {
            @Parameter(name = "sd", description = "ASC for Oldest or DESC for Newest; defaults to DESC.")
    }, responses = {
            @ApiResponse(responseCode = "200", description = "Content page; an empty array ends traversal",
                    content = @Content(mediaType = "application/json", array = @ArraySchema(schema = @Schema(implementation = GetAttractionResponse.class)))),
            @ApiResponse(responseCode = "400", description = "Invalid cursor or direction",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class)))
    })
    public List<GetAttractionResponse> getAttractions(
            @RequestParam(defaultValue = "DESC", name = "sd") SortDirectionParameter sortDirection,
            @Valid @ParameterObject AttractionParameter after) {
        var afterAttraction = after.toScrollPosition();
        return attractionService.getAttractions(afterAttraction, sortDirection.toSortDirection())
                .stream()
                .map(GetAttractionResponse::from)
                .toList();
    }

    @DeleteMapping(path = "/{id}")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete attraction by its id", responses = {
            @ApiResponse(description = "Deleted attraction by its id", responseCode = "204"),
    })
    public void deleteAttraction(@PathVariable Long id) {
        attractionService.deleteAttraction(id);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Retrieve attraction by id", responses = {
            @ApiResponse(description = "Requested attraction", responseCode = "204"),
    })
    public GetAttractionResponse getAttraction(@PathVariable Long id) {
        var attraction = attractionService.getAttraction(id);
        return GetAttractionResponse.from(attraction);
    }

    @PutMapping("/{id:\\d+}/destination")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction destination", responses = {
            @ApiResponse(description = "Attraction destination is updated", responseCode = "204"),
    })
    public void updateAttractionDestination(@PathVariable String id, @RequestBody @Valid UpdateAttractionDestinationRequest attractionDestinationRequest) {
        attractionService.updateAttractionDestination(Long.parseLong(id), attractionDestinationRequest.isCountrywide(), attractionDestinationRequest.cityId(), attractionDestinationRequest.regionId());
    }

    @PutMapping("/{id:\\d+}/detail")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction detail", responses = {
            @ApiResponse(description = "Attraction detail is updated", responseCode = "204"),
    })
    public void updateAttractionDetail(@PathVariable String id, @RequestBody @Valid UpdateAttractionDetailRequest attractionDetailRequest) {
        attractionService.updateAttractionDetail(Long.parseLong(id), attractionDetailRequest.attractionName(), attractionDetailRequest.mainAttractionId());
    }

    @PutMapping("/{id:\\d+}/traditional")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction is traditional", responses = {
            @ApiResponse(description = "Attraction is updated", responseCode = "204"),
    })
    public void updateAttractionTraditional(@PathVariable String id, @RequestBody @Valid UpdateAttractionTraditionalRequest attractionDetailRequest) {
        attractionService.updateAttractionTraditional(Long.parseLong(id), attractionDetailRequest.isTraditional());
    }

    @PutMapping("/{id:\\d+}/location")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction Location", responses = {
            @ApiResponse(description = "Attraction Location is updated", responseCode = "204"),
    })
    public void updateAttractionLocation(@PathVariable String id, @RequestBody @Valid UpdateAttractionLocationRequest attractionDetailRequest) {
        Double latitude = attractionDetailRequest.attractionLocation() != null ? attractionDetailRequest.attractionLocation().latitude() : null;
        Double longitude = attractionDetailRequest.attractionLocation() != null ? attractionDetailRequest.attractionLocation().longitude() : null;

        attractionService.updateAttractionLocation(Long.parseLong(id), attractionDetailRequest.attractionAddress(), latitude, longitude);
    }

    @PutMapping("/{id:\\d+}/category")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction category", responses = {
            @ApiResponse(description = "Attraction category is updated", responseCode = "204"),
            @ApiResponse(description = "The new category would invalidate a meal membership", responseCode = "409",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = ErrorResponse.class))),
    })
    public void updateAttractionCategory(@PathVariable String id, @RequestBody @Valid UpdateAttractionCategoryRequest attractionCategoryRequest) {
        attractionService.updateAttractionCategory(Long.parseLong(id), attractionCategoryRequest.attractionCategory().toAttractionCategory());
    }

    @PutMapping("/{id:\\d+}/type")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction category", responses = {
            @ApiResponse(description = "Attraction category is updated", responseCode = "204"),
    })
    public void updateAttractionType(@PathVariable String id, @RequestBody @Valid UpdateAttractionTypeRequest attractionTypeRequest) {
        attractionService.updateAttractionType(Long.parseLong(id), attractionTypeRequest.attractionType().toAttractionType());
    }

    @PutMapping("/{id:\\d+}/visit")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction visit", responses = {
            @ApiResponse(description = "Attraction visit is updated", responseCode = "204"),
    })
    public void updateAttractionVisit(@PathVariable String id, @RequestBody @Valid UpdateAttractionVisitRequest attractionVisitRequest) {
        attractionService.updateAttractionVisit(Long.parseLong(id), attractionVisitRequest.mustVisit());
    }

    @PutMapping("/{id:\\d+}/permanently-closed")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction permanently closed status", responses = {
            @ApiResponse(description = "Attraction permanently closed status is updated", responseCode = "204"),
    })
    public void updateAttractionPermanentlyClosed(
            @PathVariable String id,
            @RequestBody @Valid UpdateAttractionPermanentlyClosedRequest request) {
        attractionService.updateAttractionPermanentlyClosed(Long.parseLong(id), request.isPermanentlyClosed());
    }

    @PutMapping("/{id:\\d+}/tip")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction category", responses = {
            @ApiResponse(description = "Attraction category is updated", responseCode = "204"),
    })
    public void updateAttractionTip(@PathVariable String id, @RequestBody @Valid UpdateAttractionTipRequest attractionTipRequest) {
        attractionService.updateAttractionTip(Long.parseLong(id), attractionTipRequest.tip());
    }

    @PutMapping("/{id:\\d+}/informationProvider")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction category", responses = {
            @ApiResponse(description = "Attraction category is updated", responseCode = "204"),
    })
    public void updateAttractionInformationProvider(@PathVariable String id, @RequestBody @Valid UpdateAttractionInformationProviderRequest attractionInformationProviderRequest) {
        attractionService.updateAttractionInformationProvider(Long.parseLong(id), attractionInformationProviderRequest.infoFrom(), attractionInformationProviderRequest.infoRecorded());
    }

    @PutMapping("/{id:\\d+}/visitPeriod")
    @ResponseStatus(value = HttpStatus.NO_CONTENT)
    @Operation(summary = "Update attraction visit period", responses = {
            @ApiResponse(description = "Attraction visit period is updated", responseCode = "204"),
    })
    public void updateAttractionVisitPeriod(@PathVariable String id, @RequestBody @Valid UpdateAttractionVisitPeriodRequest attractionVisitPeriodRequest) {
        attractionService.updateAttractionVisitPeriod(Long.parseLong(id), attractionVisitPeriodRequest.toVisitPeriod());
    }
}
