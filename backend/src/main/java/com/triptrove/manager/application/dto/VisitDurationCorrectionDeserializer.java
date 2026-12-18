package com.triptrove.manager.application.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

// A record constructor needs to distinguish an omitted correction from an explicit null.
final class VisitDurationCorrectionDeserializer extends ValueDeserializer<VisitDurationDTO> {
    @Override
    public VisitDurationDTO deserialize(JsonParser parser, DeserializationContext context) {
        return context.readValue(parser, VisitDurationDTO.class);
    }

    @Override
    public VisitDurationDTO getNullValue(DeserializationContext context) {
        return context.reportInputMismatch(VisitDurationDTO.class, "Omit visitDuration when not correcting it");
    }

    @Override
    public VisitDurationDTO getAbsentValue(DeserializationContext context) {
        return null;
    }
}
