package com.sarvbiolabs.atlas.model;

import java.time.Instant;

public record AuditLogRecord(
        String id,
        String actorUserId,
        String actorName,
        String action,
        String targetType,
        String targetId,
        String detailsJson,
        String ipAddress,
        Instant createdAt
) {
}
