package com.sarvbiolabs.atlas.model;

import java.time.Instant;

public record SavedViewRecord(
        String id,
        String name,
        String stateJson,
        String createdByUserId,
        String createdByName,
        boolean shared,
        Instant createdAt
) {
}
