package com.sarvbiolabs.atlas.controller;

import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.FeatureFlagConfig;
import com.sarvbiolabs.atlas.model.UserDto;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.repository.UserRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.security.LoginRateLimiter;
import com.sarvbiolabs.atlas.service.AuditService;
import com.sarvbiolabs.atlas.service.FeatureFlagService;
import com.sarvbiolabs.atlas.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    public record LoginRequest(String identifier, String password) {
    }

    public record ChangePasswordRequest(String currentPassword, String newPassword) {
    }

    public record AuthStateResponse(boolean authenticated, UserDto user, FeatureFlagConfig features) {
    }

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final LoginRateLimiter loginRateLimiter;
    private final UserRepository userRepository;
    private final UserManagementService userManagementService;
    private final FeatureFlagService featureFlagService;
    private final AuditService auditService;

    public AuthController(
            AuthenticationManager authenticationManager,
            SecurityContextRepository securityContextRepository,
            LoginRateLimiter loginRateLimiter,
            UserRepository userRepository,
            UserManagementService userManagementService,
            FeatureFlagService featureFlagService,
            AuditService auditService
    ) {
        this.authenticationManager = authenticationManager;
        this.securityContextRepository = securityContextRepository;
        this.loginRateLimiter = loginRateLimiter;
        this.userRepository = userRepository;
        this.userManagementService = userManagementService;
        this.featureFlagService = featureFlagService;
        this.auditService = auditService;
    }

    @GetMapping("/me")
    public AuthStateResponse me(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            CsrfToken csrfToken,
            HttpServletRequest request
    ) {
        if (csrfToken != null) {
            // Force deferred CSRF token materialization so XSRF-TOKEN cookie is sent to SPA
            csrfToken.getToken();
        }
        FeatureFlagConfig features = featureFlagService.getCurrent();
        if (principal == null) {
            return new AuthStateResponse(false, null, features);
        }

        UserRecord fresh = userRepository.findById(principal.getId()).orElse(null);
        if (fresh == null || !fresh.active()) {
            HttpSession session = request.getSession(false);
            if (session != null) {
                session.invalidate();
            }
            SecurityContextHolder.clearContext();
            return new AuthStateResponse(false, null, features);
        }

        return new AuthStateResponse(true, UserDto.from(fresh), features);
    }

    @PostMapping("/login")
    public AuthStateResponse login(
            @RequestBody LoginRequest body,
            CsrfToken csrfToken,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (body == null || body.identifier() == null || body.identifier().isBlank()
                || body.password() == null || body.password().isEmpty()) {
            throw AtlasException.badRequest("Identifier and password are required");
        }

        String clientIp = extractClientIp(request);
        String identifier = body.identifier().trim();
        loginRateLimiter.checkAndRecordAttempt(clientIp, identifier);

        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(identifier, body.password())
            );
        } catch (AuthenticationException ex) {
            auditService.logSystem(
                    identifier,
                    "LOGIN_FAILED",
                    "auth",
                    identifier,
                    Map.of("reason", ex.getClass().getSimpleName()),
                    clientIp
            );
            throw ex;
        }

        loginRateLimiter.reset(clientIp, identifier);

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        request.getSession(true);
        securityContextRepository.saveContext(context, request, response);

        if (csrfToken != null) {
            csrfToken.getToken();
        }

        AtlasUserPrincipal principal = (AtlasUserPrincipal) authentication.getPrincipal();
        Instant now = Instant.now();
        userRepository.updateLastLogin(principal.getId(), now);

        auditService.log(
                principal,
                "LOGIN_SUCCESS",
                "user",
                principal.getId(),
                Map.of("username", principal.getUsername(), "role", principal.getRole().name()),
                clientIp
        );

        UserDto freshUser = userManagementService.getFreshUserDto(principal.getId());
        return new AuthStateResponse(true, freshUser, featureFlagService.getCurrent());
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            HttpServletRequest request
    ) {
        String clientIp = extractClientIp(request);
        if (principal != null) {
            auditService.log(principal, "LOGOUT", "user", principal.getId(), Map.of(), clientIp);
        }
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("authenticated", false);
        result.put("status", "logged_out");
        return result;
    }

    @PostMapping("/change-password")
    public Map<String, Object> changePassword(
            @AuthenticationPrincipal AtlasUserPrincipal principal,
            @RequestBody ChangePasswordRequest body,
            HttpServletRequest request
    ) {
        if (body == null) {
            throw AtlasException.badRequest("Request body is required");
        }
        userManagementService.changeOwnPassword(
                principal,
                body.currentPassword(),
                body.newPassword(),
                extractClientIp(request)
        );
        return Map.of("status", "ok");
    }

    static String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            int comma = forwarded.indexOf(',');
            return comma > 0 ? forwarded.substring(0, comma).trim() : forwarded.trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr();
    }
}
