package com.sarvbiolabs.atlas.model;

import java.time.Instant;
import java.util.Set;

public record UserDto(
        String id,
        String email,
        String username,
        String displayName,
        UserRole role,
        int hierarchyRank,
        boolean active,
        boolean mustChangePassword,
        Instant createdAt,
        Instant updatedAt,
        Instant lastLoginAt,
        Set<Permission> permissions,
        Boolean canEdit
) {
    public static UserDto from(UserRecord record) {
        return from(record, null);
    }

    public static UserDto from(UserRecord record, Boolean canEdit) {
        return new UserDto(
                record.id(),
                record.email(),
                record.username(),
                record.displayName(),
                record.role(),
                record.hierarchyRank(),
                record.active(),
                record.mustChangePassword(),
                record.createdAt(),
                record.updatedAt(),
                record.lastLoginAt(),
                record.permissions(),
                canEdit
        );
    }
}
