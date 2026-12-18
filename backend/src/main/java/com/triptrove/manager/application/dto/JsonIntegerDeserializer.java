package com.triptrove.manager.application.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

final class JsonIntegerDeserializer extends ValueDeserializer<Integer> {
    @Override
    public Integer deserialize(JsonParser parser, DeserializationContext context) {
        if (!parser.isExpectedNumberIntToken()) {
            return context.reportInputMismatch(Integer.class, "Expected a JSON integer");
        }
        return parser.getIntValue();
    }
}
