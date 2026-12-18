package com.sarvbiolabs.atlas.service;

import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserDto;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.repository.UserRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collection;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class UserManagementService {

    private static final int MIN_PASSWORD_LENGTH = 8;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public UserManagementService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    public UserRecord getFreshUserRecord(String userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> AtlasException.unauthorized("User account no longer exists"));
    }

    public UserDto getFreshUserDto(String userId) {
        return UserDto.from(getFreshUserRecord(userId));
    }

    public void assertPermission(AtlasUserPrincipal actor, Permission required) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        UserRecord fresh = getFreshUserRecord(actor.getId());
        if (!fresh.active()) {
            throw AtlasException.forbidden("User account is deactivated");
        }
        if (fresh.role() != UserRole.SUPER_ADMIN && !fresh.permissions().contains(required)) {
            throw AtlasException.forbidden("Missing required permission: " + required.name());
        }
    }

    public List<UserDto> listUsersForAdmin(AtlasUserPrincipal actor) {
        UserRecord freshActor = requireActiveActor(actor);
        if (freshActor.hierarchyRank() < UserRole.SUB_ADMIN.getRank()) {
            throw AtlasException.forbidden("Insufficient role to view user directory");
        }
        return userRepository.findAll().stream()
                .map(row -> UserDto.from(row, canEditTarget(freshActor, row)))
                .toList();
    }

    public UserDto createUser(
            AtlasUserPrincipal actor,
            String email,
            String username,
            String displayName,
            String rawPassword,
            UserRole role,
            Collection<Permission> permissions,
            boolean mustChangePassword,
            String ipAddress
    ) {
        UserRecord freshActor = requireActiveActor(actor);
        if (role == null) {
            throw AtlasException.badRequest("Role is required");
        }
        if (role == UserRole.SUPER_ADMIN) {
            throw AtlasException.forbidden("Creating a SUPER_ADMIN account is not allowed");
        }
        if (freshActor.hierarchyRank() <= role.getRank()) {
            throw AtlasException.forbidden(
                    "Insufficient hierarchy rank to create a user with role " + role.name()
            );
        }

        String cleanEmail = requireNonBlank(email, "Email").toLowerCase(Locale.ROOT);
        String cleanUsername = requireNonBlank(username, "Username").toLowerCase(Locale.ROOT);
        String cleanDisplayName = requireNonBlank(displayName, "Display name");
        validatePassword(rawPassword);

        if (userRepository.existsByEmail(cleanEmail)) {
            throw AtlasException.conflict("Email is already registered: " + cleanEmail);
        }
        if (userRepository.existsByUsername(cleanUsername)) {
            throw AtlasException.conflict("Username is already taken: " + cleanUsername);
        }

        Set<Permission> granted = normalizePermissions(permissions);
        Instant now = Instant.now();
        UserRecord created = new UserRecord(
                UUID.randomUUID().toString(),
                cleanEmail,
                cleanUsername,
                cleanDisplayName,
                passwordEncoder.encode(rawPassword),
                role,
                role.getRank(),
                true,
                mustChangePassword,
                now,
                now,
                null,
                granted
        );
        userRepository.insert(created);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("email", cleanEmail);
        details.put("username", cleanUsername);
        details.put("role", role.name());
        details.put("permissions", granted.stream().map(Enum::name).toList());
        auditService.log(actor, "USER_CREATED", "user", created.id(), details, ipAddress);

        return UserDto.from(created, true);
    }

    public UserDto updatePermissions(
            AtlasUserPrincipal actor,
            String targetUserId,
            Collection<Permission> permissions,
            String ipAddress
    ) {
        UserRecord freshActor = requireActiveActor(actor);
        UserRecord target = findTargetOrThrow(targetUserId);
        enforceStrictHierarchy(freshActor, target, "modify permissions for");

        Set<Permission> updated = normalizePermissions(permissions);
        userRepository.updatePermissions(target.id(), updated, Instant.now());

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("targetUsername", target.username());
        details.put("permissions", updated.stream().map(Enum::name).toList());
        auditService.log(actor, "USER_PERMISSIONS_UPDATED", "user", target.id(), details, ipAddress);

        UserRecord refreshed = findTargetOrThrow(targetUserId);
        return UserDto.from(refreshed, canEditTarget(freshActor, refreshed));
    }

    public UserDto updateStatus(
            AtlasUserPrincipal actor,
            String targetUserId,
            boolean active,
            String ipAddress
    ) {
        UserRecord freshActor = requireActiveActor(actor);
        UserRecord target = findTargetOrThrow(targetUserId);
        if (freshActor.id().equals(target.id())) {
            throw AtlasException.forbidden("You cannot change your own active status");
        }
        enforceStrictHierarchy(freshActor, target, "change status for");

        userRepository.updateActive(target.id(), active, Instant.now());

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("targetUsername", target.username());
        details.put("active", active);
        auditService.log(actor, "USER_STATUS_UPDATED", "user", target.id(), details, ipAddress);

        UserRecord refreshed = findTargetOrThrow(targetUserId);
        return UserDto.from(refreshed, canEditTarget(freshActor, refreshed));
    }

    public void resetPassword(
            AtlasUserPrincipal actor,
            String targetUserId,
            String newPassword,
            boolean mustChangePassword,
            String ipAddress
    ) {
        UserRecord freshActor = requireActiveActor(actor);
        UserRecord target = findTargetOrThrow(targetUserId);
        enforceStrictHierarchy(freshActor, target, "reset password for");
        validatePassword(newPassword);

        String encoded = passwordEncoder.encode(newPassword);
        userRepository.updatePasswordHash(target.id(), encoded, mustChangePassword, Instant.now());

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("targetUsername", target.username());
        details.put("mustChangePassword", mustChangePassword);
        auditService.log(actor, "USER_PASSWORD_RESET", "user", target.id(), details, ipAddress);
    }

    public void deleteUser(AtlasUserPrincipal actor, String targetUserId, String ipAddress) {
        UserRecord freshActor = requireActiveActor(actor);
        UserRecord target = findTargetOrThrow(targetUserId);
        if (freshActor.id().equals(target.id())) {
            throw AtlasException.forbidden("You cannot delete your own account");
        }
        enforceStrictHierarchy(freshActor, target, "delete");

        userRepository.deleteById(target.id());

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("targetUsername", target.username());
        details.put("targetEmail", target.email());
        details.put("targetRole", target.role().name());
        auditService.log(actor, "USER_DELETED", "user", target.id(), details, ipAddress);
    }

    public void changeOwnPassword(
            AtlasUserPrincipal actor,
            String currentPassword,
            String newPassword,
            String ipAddress
    ) {
        UserRecord freshActor = requireActiveActor(actor);
        if (currentPassword == null || currentPassword.isEmpty()) {
            throw AtlasException.badRequest("Current password is required");
        }
        if (!passwordEncoder.matches(currentPassword, freshActor.passwordHash())) {
            throw AtlasException.badRequest("Current password is incorrect");
        }
        validatePassword(newPassword);

        String encoded = passwordEncoder.encode(newPassword);
        userRepository.updatePasswordHash(freshActor.id(), encoded, false, Instant.now());
        auditService.log(actor, "PASSWORD_CHANGED", "user", freshActor.id(), Map.of(), ipAddress);
    }

    private UserRecord requireActiveActor(AtlasUserPrincipal actor) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        UserRecord fresh = getFreshUserRecord(actor.getId());
        if (!fresh.active()) {
            throw AtlasException.forbidden("User account is deactivated");
        }
        return fresh;
    }

    private UserRecord findTargetOrThrow(String targetUserId) {
        return userRepository.findById(targetUserId)
                .orElseThrow(() -> AtlasException.notFound("User not found: " + targetUserId));
    }

    private boolean canEditTarget(UserRecord actor, UserRecord target) {
        if (target.role() == UserRole.SUPER_ADMIN) {
            return false;
        }
        if (actor.id().equals(target.id())) {
            return false;
        }
        return actor.hierarchyRank() > target.hierarchyRank();
    }

    private void enforceStrictHierarchy(UserRecord actor, UserRecord target, String actionDescription) {
        if (target.role() == UserRole.SUPER_ADMIN) {
            throw AtlasException.forbidden("SUPER_ADMIN accounts are protected and cannot be modified");
        }
        if (actor.hierarchyRank() <= target.hierarchyRank()) {
            throw AtlasException.forbidden(
                    "Insufficient hierarchy rank to " + actionDescription + " user '" + target.username() + "'"
            );
        }
    }

    private String requireNonBlank(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            throw AtlasException.badRequest(fieldName + " is required");
        }
        return value.trim();
    }

    private void validatePassword(String password) {
        if (password == null || password.length() < MIN_PASSWORD_LENGTH) {
            throw AtlasException.badRequest("Password must be at least " + MIN_PASSWORD_LENGTH + " characters long");
        }
    }

    private Set<Permission> normalizePermissions(Collection<Permission> permissions) {
        if (permissions == null || permissions.isEmpty()) {
            return Collections.emptySet();
        }
        return Collections.unmodifiableSet(EnumSet.copyOf(permissions));
    }
}
