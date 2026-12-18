package com.sarvbiolabs.atlas.model;

import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;

public enum Permission {
    VIEW_WORKBENCH,
    UPLOAD_WORKBOOK,
    DELETE_OWN_WORKBOOK,
    DELETE_ANY_WORKBOOK,
    EXPORT_REPORTS,
    EDIT_PORTFOLIO_ALIASES,
    VIEW_AUDIT_TRAIL,
    RUN_RECONCILIATION;

    public static Set<Permission> all() {
        return EnumSet.allOf(Permission.class);
    }

    public static Permission fromString(String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Permission is required");
        }
        return Permission.valueOf(value.trim().toUpperCase(Locale.ROOT));
    }
}
