package com.sarvbiolabs.atlas.service;

import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.FeatureFlagConfig;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.repository.FeatureFlagRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class FeatureFlagService {

    private static final Set<String> VALID_TIERS = Set.of("v1", "v2", "v3", "v4");

    private final FeatureFlagRepository featureFlagRepository;
    private final AuditService auditService;

    public FeatureFlagService(FeatureFlagRepository featureFlagRepository, AuditService auditService) {
        this.featureFlagRepository = featureFlagRepository;
        this.auditService = auditService;
    }

    public FeatureFlagConfig getCurrent() {
        return featureFlagRepository.findCurrent().orElseGet(FeatureFlagConfig::defaultConfig);
    }

    public FeatureFlagConfig update(AtlasUserPrincipal actor, FeatureFlagConfig updated) {
        return update(actor, updated, null);
    }

    public FeatureFlagConfig update(AtlasUserPrincipal actor, FeatureFlagConfig updated, String ipAddress) {
        if (actor == null || actor.getRole() != UserRole.SUPER_ADMIN) {
            throw AtlasException.forbidden("Only SUPER_ADMIN can update platform feature flags");
        }
        if (updated == null) {
            throw AtlasException.badRequest("Feature flag configuration payload is required");
        }
        String normalizedTier = updated.maxTier() == null ? "v4" : updated.maxTier().trim().toLowerCase(Locale.ROOT);
        if (!VALID_TIERS.contains(normalizedTier)) {
            throw AtlasException.badRequest("Invalid maxTier '" + updated.maxTier() + "'. Allowed values: v1, v2, v3, v4");
        }

        FeatureFlagConfig saved = new FeatureFlagConfig(
                normalizedTier,
                updated.allowUploads(),
                updated.allowExports(),
                updated.allowPortfolio(),
                updated.allowCompetitors(),
                updated.allowPivot(),
                updated.allowAudit(),
                updated.allowReconcile(),
                actor.getDisplayName(),
                Instant.now()
        );
        featureFlagRepository.upsert(saved);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("maxTier", saved.maxTier());
        details.put("allowUploads", saved.allowUploads());
        details.put("allowExports", saved.allowExports());
        details.put("allowPortfolio", saved.allowPortfolio());
        details.put("allowCompetitors", saved.allowCompetitors());
        details.put("allowPivot", saved.allowPivot());
        details.put("allowAudit", saved.allowAudit());
        details.put("allowReconcile", saved.allowReconcile());

        auditService.log(actor, "FEATURE_FLAGS_UPDATED", "feature_flags", "1", details, ipAddress);
        return saved;
    }

    public void assertFeatureEnabled(String featureKey) {
        if (featureKey == null || featureKey.isBlank()) {
            return;
        }
        FeatureFlagConfig config = getCurrent();
        String key = featureKey.trim().toLowerCase(Locale.ROOT);
        boolean enabled = switch (key) {
            case "uploads", "allowuploads", "allow_uploads" -> config.allowUploads();
            case "exports", "allowexports", "allow_exports" -> config.allowExports();
            case "portfolio", "allowportfolio", "allow_portfolio" -> config.allowPortfolio();
            case "competitors", "allowcompetitors", "allow_competitors" -> config.allowCompetitors();
            case "pivot", "allowpivot", "allow_pivot" -> config.allowPivot();
            case "audit", "allowaudit", "allow_audit" -> config.allowAudit();
            case "reconcile", "allowreconcile", "allow_reconcile" -> config.allowReconcile();
            default -> throw AtlasException.badRequest("Unknown feature flag key: " + featureKey);
        };
        if (!enabled) {
            throw AtlasException.featureDisabled(featureKey);
        }
    }
}
