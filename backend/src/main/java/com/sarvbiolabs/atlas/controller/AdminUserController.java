package com.sarvbiolabs.atlas.controller;

import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserDto;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/v1/admin/users")
public class AdminUserController {

    public record CreateUserRequest(
            String email,
            String username,
            String displayName,
            String password,
            UserRole role,
            Set<Permission> permissions,
            Boolean mustChangePassword
    ) {
    }

    public record UpdatePermissionsRequest(Set<Permission> permissions) {
    }

    public record UpdateStatusRequest(Boolean active) {
    }

    public record ResetPasswordRequest(String newPassword, Boolean mustChangePassword) {
    }

    private final UserManagementService userManagementService;

    public AdminUserController(UserManagementService userManagementService) {
        this.userManagementService = userManagementService;
    }

    @GetMapping
    public List<UserDto> listUsers(@AuthenticationPrincipal AtlasUserPrincipal principal) {
        return userManagementService.listUsersForAdmin(principal);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserDto createUser(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @RequestBody CreateUserRequest body,
            HttpServletRequest request
    ) {
        if (body == null) {
            throw AtlasException.badRequest("Request body is required");
        }
        return userManagementService.createUser(
                principal,
                body.email(),
                body.username(),
                body.displayName(),
                body.password(),
                body.role(),
                body.permissions(),
                Boolean.TRUE.equals(body.mustChangePassword()),
                AuthController.extractClientIp(request)
        );
    }

    @PatchMapping("/{id}/permissions")
    public UserDto updatePermissions(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @PathVariable String id,
            @RequestBody UpdatePermissionsRequest body,
            HttpServletRequest request
    ) {
        if (body == null || body.permissions() == null) {
            throw AtlasException.badRequest("Permissions list is required");
        }
        return userManagementService.updatePermissions(
                principal,
                id,
                body.permissions(),
                AuthController.extractClientIp(request)
        );
    }

    @PatchMapping("/{id}/status")
    public UserDto updateStatus(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @PathVariable String id,
            @RequestBody UpdateStatusRequest body,
            HttpServletRequest request
    ) {
        if (body == null || body.active() == null) {
            throw AtlasException.badRequest("Active status boolean is required");
        }
        return userManagementService.updateStatus(
                principal,
                id,
                body.active(),
                AuthController.extractClientIp(request)
        );
    }

    @PostMapping("/{id}/reset-password")
    public Map<String, Object> resetPassword(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @PathVariable String id,
            @RequestBody ResetPasswordRequest body,
            HttpServletRequest request
    ) {
        if (body == null) {
            throw AtlasException.badRequest("Request body is required");
        }
        userManagementService.resetPassword(
                principal,
                id,
                body.newPassword(),
                body.mustChangePassword() != null ? body.mustChangePassword() : true,
                AuthController.extractClientIp(request)
        );
        return Map.of("status", "ok");
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> deleteUser(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @PathVariable String id,
            HttpServletRequest request
    ) {
        userManagementService.deleteUser(principal, id, AuthController.extractClientIp(request));
        return Map.of("status", "deleted", "id", id);
    }
}
