package com.sarvbiolabs.atlas.repository;

import com.sarvbiolabs.atlas.model.AuditLogRecord;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

@Repository
public class AuditLogRepository {

    private static final RowMapper<AuditLogRecord> ROW_MAPPER = (rs, rowNum) -> {
        Timestamp createdTs = rs.getTimestamp("created_at");
        return new AuditLogRecord(
                rs.getString("id"),
                rs.getString("actor_user_id"),
                rs.getString("actor_name"),
                rs.getString("action"),
                rs.getString("target_type"),
                rs.getString("target_id"),
                rs.getString("details_json"),
                rs.getString("ip_address"),
                createdTs != null ? createdTs.toInstant() : Instant.now()
        );
    };

    private final JdbcTemplate jdbcTemplate;

    public AuditLogRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void insert(AuditLogRecord record) {
        jdbcTemplate.update(
                "INSERT INTO audit_logs (id, actor_user_id, actor_name, action, target_type, target_id, " +
                        "details_json, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                record.id(),
                record.actorUserId(),
                record.actorName(),
                record.action(),
                record.targetType(),
                record.targetId(),
                record.detailsJson(),
                record.ipAddress(),
                Timestamp.from(record.createdAt() != null ? record.createdAt() : Instant.now())
        );
    }

    public List<AuditLogRecord> findRecent(int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 500));
        return jdbcTemplate.query(
                "SELECT id, actor_user_id, actor_name, action, target_type, target_id, details_json, " +
                        "ip_address, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?",
                ROW_MAPPER,
                safeLimit
        );
    }

    public List<AuditLogRecord> findRecentByAction(String action, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 500));
        return jdbcTemplate.query(
                "SELECT id, actor_user_id, actor_name, action, target_type, target_id, details_json, " +
                        "ip_address, created_at FROM audit_logs WHERE action = ? ORDER BY created_at DESC LIMIT ?",
                ROW_MAPPER,
                action,
                safeLimit
        );
    }
}
