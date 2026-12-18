package com.sarvbiolabs.atlas.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class PortfolioRepository {

    public record PortfolioCatalogRow(String catalogJson, String updatedBy, Instant updatedAt) {
    }

    private final JdbcTemplate jdbcTemplate;

    public PortfolioRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<PortfolioCatalogRow> findCatalog() {
        List<PortfolioCatalogRow> rows = jdbcTemplate.query(
                "SELECT catalog_json, updated_by, updated_at FROM portfolio_catalog WHERE id = 1",
                (rs, rowNum) -> {
                    Timestamp updatedTs = rs.getTimestamp("updated_at");
                    return new PortfolioCatalogRow(
                            rs.getString("catalog_json"),
                            rs.getString("updated_by"),
                            updatedTs != null ? updatedTs.toInstant() : Instant.now()
                    );
                }
        );
        return rows.stream().findFirst();
    }

    public void upsertCatalog(String catalogJson, String updatedBy, Instant updatedAt) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM portfolio_catalog WHERE id = 1",
                Integer.class
        );
        Timestamp ts = Timestamp.from(updatedAt != null ? updatedAt : Instant.now());
        if (count == null || count == 0) {
            jdbcTemplate.update(
                    "INSERT INTO portfolio_catalog (id, catalog_json, updated_by, updated_at) VALUES (1, ?, ?, ?)",
                    catalogJson,
                    updatedBy,
                    ts
            );
        } else {
            jdbcTemplate.update(
                    "UPDATE portfolio_catalog SET catalog_json = ?, updated_by = ?, updated_at = ? WHERE id = 1",
                    catalogJson,
                    updatedBy,
                    ts
            );
        }
    }
}
