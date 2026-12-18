package com.sarvbiolabs.atlas.model;

import java.time.Instant;
import java.util.Set;

public record UserRecord(
        String id,
        String email,
        String username,
        String displayName,
        String passwordHash,
        UserRole role,
        int hierarchyRank,
        boolean active,
        boolean mustChangePassword,
        Instant createdAt,
        Instant updatedAt,
        Instant lastLoginAt,
        Set<Permission> permissions
) {
}
