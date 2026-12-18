package com.sarvbiolabs.atlas.controller;

import com.sarvbiolabs.atlas.model.FeatureFlagConfig;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.FeatureFlagService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class FeatureFlagController {

    private final FeatureFlagService flags;

    public FeatureFlagController(FeatureFlagService flags) {
        this.flags = flags;
    }

    @GetMapping("/features")
    public FeatureFlagConfig currentFlags() {
        return flags.getCurrent();
    }

    @PutMapping("/superadmin/features")
    public FeatureFlagConfig saveFlags(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody FeatureFlagConfig payload,
            HttpServletRequest req
    ) {
        return flags.update(actor, payload, AuthController.extractClientIp(req));
    }
}
