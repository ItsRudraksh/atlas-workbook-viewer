package com.sarvbiolabs.atlas.model;

import java.time.Instant;

public record FeatureFlagConfig(
        String maxTier,
        boolean allowUploads,
        boolean allowExports,
        boolean allowPortfolio,
        boolean allowCompetitors,
        boolean allowPivot,
        boolean allowAudit,
        boolean allowReconcile,
        String updatedBy,
        Instant updatedAt
) {
    public static FeatureFlagConfig defaultConfig() {
        return new FeatureFlagConfig(
                "v4",
                true,
                true,
                true,
                true,
                true,
                true,
                true,
                "system",
                Instant.now()
        );
    }
}
