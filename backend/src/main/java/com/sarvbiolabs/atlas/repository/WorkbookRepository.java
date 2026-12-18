package com.sarvbiolabs.atlas.repository;

import com.sarvbiolabs.atlas.model.WorkbookRecord;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class WorkbookRepository {

    private static final String SELECT_COLUMNS =
            "SELECT id, original_filename, display_name, parquet_path, file_hash, size_bytes, " +
                    "row_count, sheet_count, sheets_json, columns_json, active, " +
                    "uploaded_by_user_id, uploaded_by_name, uploaded_at FROM workbooks ";

    private static final RowMapper<WorkbookRecord> ROW_MAPPER = (rs, rowNum) -> {
        Timestamp uploadedTs = rs.getTimestamp("uploaded_at");
        return new WorkbookRecord(
                rs.getString("id"),
                rs.getString("original_filename"),
                rs.getString("display_name"),
                rs.getString("parquet_path"),
                rs.getString("file_hash"),
                rs.getLong("size_bytes"),
                rs.getLong("row_count"),
                rs.getInt("sheet_count"),
                rs.getString("sheets_json"),
                rs.getString("columns_json"),
                rs.getBoolean("active"),
                rs.getString("uploaded_by_user_id"),
                rs.getString("uploaded_by_name"),
                uploadedTs != null ? uploadedTs.toInstant() : Instant.now()
        );
    };

    private final JdbcTemplate jdbcTemplate;

    public WorkbookRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void insert(WorkbookRecord record) {
        jdbcTemplate.update(
                "INSERT INTO workbooks (id, original_filename, display_name, parquet_path, file_hash, " +
                        "size_bytes, row_count, sheet_count, sheets_json, columns_json, active, " +
                        "uploaded_by_user_id, uploaded_by_name, uploaded_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                record.id(),
                record.originalFilename(),
                record.displayName(),
                record.parquetPath(),
                record.fileHash(),
                record.sizeBytes(),
                record.rowCount(),
                record.sheetCount(),
                record.sheetsJson(),
                record.columnsJson(),
                record.active(),
                record.uploadedByUserId(),
                record.uploadedByName(),
                Timestamp.from(record.uploadedAt() != null ? record.uploadedAt() : Instant.now())
        );
    }

    public List<WorkbookRecord> findAll() {
        return jdbcTemplate.query(SELECT_COLUMNS + "ORDER BY uploaded_at DESC", ROW_MAPPER);
    }

    public List<WorkbookRecord> findActive() {
        return jdbcTemplate.query(SELECT_COLUMNS + "WHERE active = TRUE ORDER BY uploaded_at DESC", ROW_MAPPER);
    }

    public Optional<WorkbookRecord> findById(String id) {
        List<WorkbookRecord> rows = jdbcTemplate.query(SELECT_COLUMNS + "WHERE id = ?", ROW_MAPPER, id);
        return rows.stream().findFirst();
    }

    public int updateActive(String id, boolean active) {
        return jdbcTemplate.update("UPDATE workbooks SET active = ? WHERE id = ?", active, id);
    }

    public int deleteById(String id) {
        return jdbcTemplate.update("DELETE FROM workbooks WHERE id = ?", id);
    }
}
