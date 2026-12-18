package com.sarvbiolabs.atlas.repository;

import com.sarvbiolabs.atlas.model.SavedViewRecord;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class SavedViewRepository {

    private static final RowMapper<SavedViewRecord> ROW_MAPPER = (rs, rowNum) -> {
        Timestamp createdTs = rs.getTimestamp("created_at");
        return new SavedViewRecord(
                rs.getString("id"),
                rs.getString("name"),
                rs.getString("state_json"),
                rs.getString("created_by_user_id"),
                rs.getString("created_by_name"),
                rs.getBoolean("shared"),
                createdTs != null ? createdTs.toInstant() : Instant.now()
        );
    };

    private final JdbcTemplate jdbcTemplate;

    public SavedViewRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void insert(SavedViewRecord record) {
        jdbcTemplate.update(
                "INSERT INTO saved_views (id, name, state_json, created_by_user_id, created_by_name, shared, created_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                record.id(),
                record.name(),
                record.stateJson(),
                record.createdByUserId(),
                record.createdByName(),
                record.shared(),
                Timestamp.from(record.createdAt() != null ? record.createdAt() : Instant.now())
        );
    }

    public List<SavedViewRecord> findAccessible(String userId) {
        return jdbcTemplate.query(
                "SELECT id, name, state_json, created_by_user_id, created_by_name, shared, created_at " +
                        "FROM saved_views WHERE shared = TRUE OR created_by_user_id = ? ORDER BY created_at DESC",
                ROW_MAPPER,
                userId
        );
    }

    public Optional<SavedViewRecord> findById(String id) {
        List<SavedViewRecord> rows = jdbcTemplate.query(
                "SELECT id, name, state_json, created_by_user_id, created_by_name, shared, created_at " +
                        "FROM saved_views WHERE id = ?",
                ROW_MAPPER,
                id
        );
        return rows.stream().findFirst();
    }

    public int deleteById(String id) {
        return jdbcTemplate.update("DELETE FROM saved_views WHERE id = ?", id);
    }
}
