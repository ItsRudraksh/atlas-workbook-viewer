package com.sarvbiolabs.atlas.service;

import com.sarvbiolabs.atlas.config.AtlasProperties;
import com.sarvbiolabs.atlas.model.FeatureFlagConfig;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.repository.FeatureFlagRepository;
import com.sarvbiolabs.atlas.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

@Component
public class BootstrapSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(BootstrapSeeder.class);

    private final FeatureFlagRepository featureFlagRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AtlasProperties atlasProperties;

    public BootstrapSeeder(
            FeatureFlagRepository featureFlagRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AtlasProperties atlasProperties
    ) {
        this.featureFlagRepository = featureFlagRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.atlasProperties = atlasProperties;
    }

    @Override
    public void run(ApplicationArguments args) {
        seedFeatureFlagsIfAbsent();
        AtlasProperties.Bootstrap bootstrap = atlasProperties.getBootstrap();

        seedUserIfAbsent(
                "welcome@sarvbiolabs.com",
                "rudraksh",
                "Rudraksh Kapoor",
                UserRole.SUPER_ADMIN,
                bootstrap.getRudrakshPassword(),
                "ATLAS_RUDRAKSH_PASSWORD"
        );
        seedUserIfAbsent(
                "gautam.gupta@sarvbiolabs.com",
                "gautam",
                "Gautam Sir",
                UserRole.ADMIN,
                bootstrap.getGautamPassword(),
                "ATLAS_GAUTAM_PASSWORD"
        );
        seedUserIfAbsent(
                "marketing@sarvbiolabs.com",
                "abhishek",
                "Abhishek Sir",
                UserRole.SUB_ADMIN,
                bootstrap.getAbhishekPassword(),
                "ATLAS_ABHISHEK_PASSWORD"
        );
    }

    private void seedFeatureFlagsIfAbsent() {
        if (featureFlagRepository.findCurrent().isEmpty()) {
            featureFlagRepository.upsert(FeatureFlagConfig.defaultConfig());
            log.info("Initialized default Atlas V4 feature_flags row");
        }
    }

    private void seedUserIfAbsent(
            String email,
            String username,
            String displayName,
            UserRole role,
            String rawPassword,
            String envVarName
    ) {
        if (userRepository.existsByEmail(email) || userRepository.existsByUsername(username)) {
            return;
        }
        if (rawPassword == null || rawPassword.isBlank()) {
            log.warn(
                    "Bootstrap password env var {} is blank; skipping initial seed for user '{}' ({})",
                    envVarName,
                    username,
                    role.name()
            );
            return;
        }

        Instant now = Instant.now();
        UserRecord record = new UserRecord(
                UUID.randomUUID().toString(),
                email,
                username,
                displayName,
                passwordEncoder.encode(rawPassword),
                role,
                role.getRank(),
                true,
                false,
                now,
                now,
                null,
                Permission.all()
        );
        userRepository.insert(record);
        log.info("Seeded bootstrap user '{}' ({}) with role {}", username, email, role.name());
    }
}
