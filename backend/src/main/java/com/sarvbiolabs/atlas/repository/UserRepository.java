package com.sarvbiolabs.atlas.repository;

import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Repository
public class UserRepository {

    private final JdbcTemplate jdbcTemplate;

    public UserRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<UserRecord> findById(String id) {
        List<UserRecord> rows = jdbcTemplate.query(
                "SELECT id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at " +
                        "FROM users WHERE id = ?",
                (rs, rowNum) -> mapUserRow(rs, loadPermissions(rs.getString("id"))),
                id
        );
        return rows.stream().findFirst();
    }

    public Optional<UserRecord> findByEmailOrUsername(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return Optional.empty();
        }
        String normalized = identifier.trim().toLowerCase(Locale.ROOT);
        List<UserRecord> rows = jdbcTemplate.query(
                "SELECT id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at " +
                        "FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?",
                (rs, rowNum) -> mapUserRow(rs, loadPermissions(rs.getString("id"))),
                normalized,
                normalized
        );
        return rows.stream().findFirst();
    }

    public Optional<UserRecord> findByEmail(String email) {
        if (email == null || email.isBlank()) {
            return Optional.empty();
        }
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        List<UserRecord> rows = jdbcTemplate.query(
                "SELECT id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at " +
                        "FROM users WHERE LOWER(email) = ?",
                (rs, rowNum) -> mapUserRow(rs, loadPermissions(rs.getString("id"))),
                normalized
        );
        return rows.stream().findFirst();
    }

    public Optional<UserRecord> findByUsername(String username) {
        if (username == null || username.isBlank()) {
            return Optional.empty();
        }
        String normalized = username.trim().toLowerCase(Locale.ROOT);
        List<UserRecord> rows = jdbcTemplate.query(
                "SELECT id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at " +
                        "FROM users WHERE LOWER(username) = ?",
                (rs, rowNum) -> mapUserRow(rs, loadPermissions(rs.getString("id"))),
                normalized
        );
        return rows.stream().findFirst();
    }

    public boolean existsByEmail(String email) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM users WHERE LOWER(email) = ?",
                Integer.class,
                email.trim().toLowerCase(Locale.ROOT)
        );
        return count != null && count > 0;
    }

    public boolean existsByUsername(String username) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM users WHERE LOWER(username) = ?",
                Integer.class,
                username.trim().toLowerCase(Locale.ROOT)
        );
        return count != null && count > 0;
    }

    public List<UserRecord> findAll() {
        Map<String, Set<Permission>> permissionsByUser = loadAllPermissions();
        return jdbcTemplate.query(
                "SELECT id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at " +
                        "FROM users ORDER BY hierarchy_rank DESC, created_at ASC",
                (rs, rowNum) -> {
                    String userId = rs.getString("id");
                    Set<Permission> perms = permissionsByUser.getOrDefault(userId, Collections.emptySet());
                    return mapUserRow(rs, perms);
                }
        );
    }

    @Transactional
    public void insert(UserRecord user) {
        jdbcTemplate.update(
                "INSERT INTO users (id, email, username, display_name, password_hash, role, hierarchy_rank, " +
                        "active, must_change_password, created_at, updated_at, last_login_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                user.id(),
                user.email().trim().toLowerCase(Locale.ROOT),
                user.username().trim().toLowerCase(Locale.ROOT),
                user.displayName().trim(),
                user.passwordHash(),
                user.role().name(),
                user.hierarchyRank(),
                user.active(),
                user.mustChangePassword(),
                Timestamp.from(user.createdAt()),
                Timestamp.from(user.updatedAt()),
                user.lastLoginAt() != null ? Timestamp.from(user.lastLoginAt()) : null
        );
        replacePermissions(user.id(), user.permissions());
    }

    @Transactional
    public void updatePermissions(String userId, Collection<Permission> permissions, Instant updatedAt) {
        replacePermissions(userId, permissions);
        jdbcTemplate.update(
                "UPDATE users SET updated_at = ? WHERE id = ?",
                Timestamp.from(updatedAt),
                userId
        );
    }

    public void updateActive(String userId, boolean active, Instant updatedAt) {
        jdbcTemplate.update(
                "UPDATE users SET active = ?, updated_at = ? WHERE id = ?",
                active,
                Timestamp.from(updatedAt),
                userId
        );
    }

    public void updatePasswordHash(String userId, String passwordHash, boolean mustChangePassword, Instant updatedAt) {
        jdbcTemplate.update(
                "UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?",
                passwordHash,
                mustChangePassword,
                Timestamp.from(updatedAt),
                userId
        );
    }

    public void updateLastLogin(String userId, Instant lastLoginAt) {
        jdbcTemplate.update(
                "UPDATE users SET last_login_at = ? WHERE id = ?",
                Timestamp.from(lastLoginAt),
                userId
        );
    }

    @Transactional
    public int deleteById(String userId) {
        jdbcTemplate.update("DELETE FROM user_permissions WHERE user_id = ?", userId);
        return jdbcTemplate.update("DELETE FROM users WHERE id = ?", userId);
    }

    public Set<Permission> loadPermissions(String userId) {
        List<String> names = jdbcTemplate.queryForList(
                "SELECT permission FROM user_permissions WHERE user_id = ?",
                String.class,
                userId
        );
        EnumSet<Permission> result = EnumSet.noneOf(Permission.class);
        for (String name : names) {
            try {
                result.add(Permission.valueOf(name));
            } catch (IllegalArgumentException ignored) {
                // Ignore unknown legacy permission values
            }
        }
        return Collections.unmodifiableSet(result);
    }

    private Map<String, Set<Permission>> loadAllPermissions() {
        Map<String, EnumSet<Permission>> map = new HashMap<>();
        jdbcTemplate.query(
                "SELECT user_id, permission FROM user_permissions",
                rs -> {
                    String userId = rs.getString("user_id");
                    String permName = rs.getString("permission");
                    try {
                        Permission permission = Permission.valueOf(permName);
                        map.computeIfAbsent(userId, k -> EnumSet.noneOf(Permission.class)).add(permission);
                    } catch (IllegalArgumentException ignored) {
                        // Ignore unknown legacy permission values
                    }
                }
        );
        Map<String, Set<Permission>> unmodifiable = new HashMap<>();
        for (Map.Entry<String, EnumSet<Permission>> entry : map.entrySet()) {
            unmodifiable.put(entry.getKey(), Collections.unmodifiableSet(entry.getValue()));
        }
        return unmodifiable;
    }

    private void replacePermissions(String userId, Collection<Permission> permissions) {
        jdbcTemplate.update("DELETE FROM user_permissions WHERE user_id = ?", userId);
        if (permissions == null || permissions.isEmpty()) {
            return;
        }
        List<Object[]> batchArgs = new ArrayList<>();
        EnumSet<Permission> unique = EnumSet.copyOf(permissions);
        for (Permission permission : unique) {
            batchArgs.add(new Object[]{userId, permission.name()});
        }
        jdbcTemplate.batchUpdate(
                "INSERT INTO user_permissions (user_id, permission) VALUES (?, ?)",
                batchArgs
        );
    }

    private UserRecord mapUserRow(ResultSet rs, Set<Permission> permissions) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        Timestamp lastLoginTs = rs.getTimestamp("last_login_at");
        return new UserRecord(
                rs.getString("id"),
                rs.getString("email"),
                rs.getString("username"),
                rs.getString("display_name"),
                rs.getString("password_hash"),
                UserRole.valueOf(rs.getString("role")),
                rs.getInt("hierarchy_rank"),
                rs.getBoolean("active"),
                rs.getBoolean("must_change_password"),
                createdTs != null ? createdTs.toInstant() : Instant.now(),
                updatedTs != null ? updatedTs.toInstant() : Instant.now(),
                lastLoginTs != null ? lastLoginTs.toInstant() : null,
                permissions != null ? permissions : Collections.emptySet()
        );
    }
}
