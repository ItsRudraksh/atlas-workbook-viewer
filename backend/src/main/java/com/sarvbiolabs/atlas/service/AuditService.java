package com.sarvbiolabs.atlas.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sarvbiolabs.atlas.model.AuditLogRecord;
import com.sarvbiolabs.atlas.repository.AuditLogRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditService.class);

    private final AuditLogRepository auditLogRepository;
    private final ObjectMapper objectMapper;

    public AuditService(AuditLogRepository auditLogRepository, ObjectMapper objectMapper) {
        this.auditLogRepository = auditLogRepository;
        this.objectMapper = objectMapper;
    }

    public void log(
            AtlasUserPrincipal actor,
            String action,
            String targetType,
            String targetId,
            Map<String, Object> details,
            String ip
    ) {
        String actorId = actor != null ? actor.getId() : null;
        String actorName = actor != null ? actor.getDisplayName() : "anonymous";
        insertEntry(actorId, actorName, action, targetType, targetId, details, ip);
    }

    public void logSystem(
            String actorName,
            String action,
            String targetType,
            String targetId,
            Map<String, Object> details,
            String ip
    ) {
        insertEntry(null, actorName != null ? actorName : "system", action, targetType, targetId, details, ip);
    }

    public List<AuditLogRecord> findRecent(int limit) {
        return auditLogRepository.findRecent(limit);
    }

    private void insertEntry(
            String actorId,
            String actorName,
            String action,
            String targetType,
            String targetId,
            Map<String, Object> details,
            String ip
    ) {
        String detailsJson = serializeDetails(details);
        AuditLogRecord record = new AuditLogRecord(
                UUID.randomUUID().toString(),
                actorId,
                actorName,
                action,
                targetType,
                targetId,
                detailsJson,
                ip,
                Instant.now()
        );
        auditLogRepository.insert(record);
    }

    private String serializeDetails(Map<String, Object> details) {
        if (details == null || details.isEmpty()) {
            return "{}";
        }
        try {
            return objectMapper.writeValueAsString(details);
        } catch (JsonProcessingException e) {
            log.warn("Failed to serialize audit log details", e);
            return "{}";
        }
    }
}
