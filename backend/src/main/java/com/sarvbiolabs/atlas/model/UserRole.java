package com.sarvbiolabs.atlas.model;

import java.util.Locale;

public enum UserRole {
    SUPER_ADMIN(100),
    ADMIN(50),
    SUB_ADMIN(20),
    ANALYST(10),
    VIEWER(5);

    private final int rank;

    UserRole(int rank) {
        this.rank = rank;
    }

    public int getRank() {
        return rank;
    }

    public static UserRole fromString(String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Role is required");
        }
        return UserRole.valueOf(value.trim().toUpperCase(Locale.ROOT));
    }
}
