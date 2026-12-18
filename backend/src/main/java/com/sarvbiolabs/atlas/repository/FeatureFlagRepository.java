package com.sarvbiolabs.atlas.repository;

import com.sarvbiolabs.atlas.model.FeatureFlagConfig;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class FeatureFlagRepository {

    private final JdbcTemplate jdbcTemplate;

    public FeatureFlagRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<FeatureFlagConfig> findCurrent() {
        List<FeatureFlagConfig> rows = jdbcTemplate.query(
                "SELECT max_tier, allow_uploads, allow_exports, allow_portfolio, allow_competitors, " +
                        "allow_pivot, allow_audit, allow_reconcile, updated_by, updated_at " +
                        "FROM feature_flags WHERE id = 1",
                (rs, rowNum) -> {
                    Timestamp updatedTs = rs.getTimestamp("updated_at");
                    return new FeatureFlagConfig(
                            rs.getString("max_tier"),
                            rs.getBoolean("allow_uploads"),
                            rs.getBoolean("allow_exports"),
                            rs.getBoolean("allow_portfolio"),
                            rs.getBoolean("allow_competitors"),
                            rs.getBoolean("allow_pivot"),
                            rs.getBoolean("allow_audit"),
                            rs.getBoolean("allow_reconcile"),
                            rs.getString("updated_by"),
                            updatedTs != null ? updatedTs.toInstant() : Instant.now()
                    );
                }
        );
        return rows.stream().findFirst();
    }

    public void upsert(FeatureFlagConfig config) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM feature_flags WHERE id = 1",
                Integer.class
        );
        Timestamp updatedTs = Timestamp.from(config.updatedAt() != null ? config.updatedAt() : Instant.now());
        if (count == null || count == 0) {
            jdbcTemplate.update(
                    "INSERT INTO feature_flags (id, max_tier, allow_uploads, allow_exports, allow_portfolio, " +
                            "allow_competitors, allow_pivot, allow_audit, allow_reconcile, updated_by, updated_at) " +
                            "VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    config.maxTier(),
                    config.allowUploads(),
                    config.allowExports(),
                    config.allowPortfolio(),
                    config.allowCompetitors(),
                    config.allowPivot(),
                    config.allowAudit(),
                    config.allowReconcile(),
                    config.updatedBy(),
                    updatedTs
            );
        } else {
            jdbcTemplate.update(
                    "UPDATE feature_flags SET max_tier = ?, allow_uploads = ?, allow_exports = ?, " +
                            "allow_portfolio = ?, allow_competitors = ?, allow_pivot = ?, allow_audit = ?, " +
                            "allow_reconcile = ?, updated_by = ?, updated_at = ? WHERE id = 1",
                    config.maxTier(),
                    config.allowUploads(),
                    config.allowExports(),
                    config.allowPortfolio(),
                    config.allowCompetitors(),
                    config.allowPivot(),
                    config.allowAudit(),
                    config.allowReconcile(),
                    config.updatedBy(),
                    updatedTs
            );
        }
    }
}
