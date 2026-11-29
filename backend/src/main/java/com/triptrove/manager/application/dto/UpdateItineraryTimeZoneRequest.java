package com.triptrove.manager.application.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateItineraryTimeZoneRequest(@NotBlank @Size(max = 255) String timeZone) {}
