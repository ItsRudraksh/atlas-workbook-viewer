package com.sarvbiolabs.atlas.security;

import com.sarvbiolabs.atlas.exception.AtlasException;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LoginRateLimiter {

    private static final int MAX_ATTEMPTS = 10;
    private static final Duration WINDOW = Duration.ofMinutes(5);

    private final ConcurrentHashMap<String, Deque<Instant>> attemptsByKey = new ConcurrentHashMap<>();

    public void checkAndRecordAttempt(String ipAddress, String identifier) {
        String key = buildKey(ipAddress, identifier);
        Instant now = Instant.now();
        Instant cutoff = now.minus(WINDOW);

        Deque<Instant> timestamps = attemptsByKey.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_ATTEMPTS) {
                throw AtlasException.tooManyRequests(
                        "Too many login attempts. Please wait 5 minutes before trying again."
                );
            }
            timestamps.addLast(now);
        }
    }

    public void reset(String ipAddress, String identifier) {
        attemptsByKey.remove(buildKey(ipAddress, identifier));
    }

    private String buildKey(String ipAddress, String identifier) {
        String safeIp = ipAddress == null ? "unknown" : ipAddress.trim();
        String safeId = identifier == null ? "" : identifier.trim().toLowerCase(Locale.ROOT);
        return safeIp + "|" + safeId;
    }
}
