package com.sarvbiolabs.atlas.controller;

import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.ingest.WorkbookIngestService;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.WorkbookRecord;
import com.sarvbiolabs.atlas.repository.WorkbookRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.AuditService;
import com.sarvbiolabs.atlas.service.FeatureFlagService;
import com.sarvbiolabs.atlas.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/workbooks")
public class WorkbookController {

    public record ToggleWorkbookRequest(Boolean active) {
    }

    private final WorkbookRepository workbookRepository;
    private final WorkbookIngestService ingestService;
    private final FeatureFlagService featureFlagService;
    private final UserManagementService userManagementService;
    private final AuditService auditService;

    public WorkbookController(
            WorkbookRepository workbookRepository,
            WorkbookIngestService ingestService,
            FeatureFlagService featureFlagService,
            UserManagementService userManagementService,
            AuditService auditService
    ) {
        this.workbookRepository = workbookRepository;
        this.ingestService = ingestService;
        this.featureFlagService = featureFlagService;
        this.userManagementService = userManagementService;
        this.auditService = auditService;
    }

    @GetMapping
    public List<Map<String, Object>> listWorkbooks(@AuthenticationPrincipal AtlasUserPrincipal actor) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        UserRecord freshUser = userManagementService.getFreshUserRecord(actor.getId());
        List<WorkbookRecord> all = workbookRepository.findAll();
        List<Map<String, Object>> out = new ArrayList<>(all.size());
        for (WorkbookRecord wb : all) {
            out.add(ingestService.toWorkbookDto(wb, ingestService.canDelete(wb, freshUser)));
        }
        return out;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadWorkbook(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestParam("file") MultipartFile file,
            @RequestParam(name = "sync", defaultValue = "false") boolean sync,
            HttpServletRequest request
    ) {
        featureFlagService.assertFeatureEnabled("allowUploads");
        userManagementService.assertPermission(actor, Permission.UPLOAD_WORKBOOK);
        String clientIp = AuthController.extractClientIp(request);

        if (sync) {
            WorkbookRecord rec = ingestService.ingestMultipartSync(file, actor, clientIp);
            UserRecord freshUser = userManagementService.getFreshUserRecord(actor.getId());
            return Map.of("workbook", ingestService.toWorkbookDto(rec, ingestService.canDelete(rec, freshUser)));
        }

        String jobId = ingestService.startAsyncIngest(file, actor, clientIp);
        return Map.of("jobId", jobId);
    }

    @GetMapping(value = "/jobs/{jobId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamJobEvents(@PathVariable String jobId) {
        return ingestService.subscribeJob(jobId);
    }

    @PatchMapping("/{id}/toggle")
    public Map<String, Object> toggleWorkbook(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @PathVariable String id,
            @RequestBody ToggleWorkbookRequest body,
            HttpServletRequest request
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        if (body == null || body.active() == null) {
            throw AtlasException.badRequest("Active boolean flag is required");
        }
        WorkbookRecord existing = workbookRepository.findById(id)
                .orElseThrow(() -> AtlasException.notFound("Workbook not found: " + id));

        workbookRepository.updateActive(id, body.active());
        auditService.log(
                actor,
                "WORKBOOK_TOGGLED",
                "workbook",
                id,
                Map.of("filename", existing.originalFilename(), "active", body.active()),
                AuthController.extractClientIp(request)
        );

        WorkbookRecord updated = workbookRepository.findById(id).orElse(existing);
        UserRecord freshUser = userManagementService.getFreshUserRecord(actor.getId());
        return ingestService.toWorkbookDto(updated, ingestService.canDelete(updated, freshUser));
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> deleteWorkbook(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @PathVariable String id,
            HttpServletRequest request
    ) {
        ingestService.deleteWorkbook(id, actor, AuthController.extractClientIp(request));
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("ok", true);
        res.put("id", id);
        return res;
    }
}
