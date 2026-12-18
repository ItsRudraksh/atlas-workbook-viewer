package com.sarvbiolabs.atlas.controller;

import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.query.DuckDbQueryService;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.AuditService;
import com.sarvbiolabs.atlas.service.FeatureFlagService;
import com.sarvbiolabs.atlas.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class QueryController {

    private final DuckDbQueryService queryService;
    private final FeatureFlagService featureFlagService;
    private final UserManagementService userManagementService;
    private final AuditService auditService;

    public QueryController(
            DuckDbQueryService queryService,
            FeatureFlagService featureFlagService,
            UserManagementService userManagementService,
            AuditService auditService
    ) {
        this.queryService = queryService;
        this.featureFlagService = featureFlagService;
        this.userManagementService = userManagementService;
        this.auditService = auditService;
    }

    @PostMapping("/query/overview")
    public Map<String, Object> overview(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        String grain = body != null && body.get("grain") != null ? String.valueOf(body.get("grain")) : "month";
        return queryService.queryOverview(query, grain);
    }

    @PostMapping("/query/directory")
    public Map<String, Object> directory(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        String level = body != null && body.get("level") != null ? String.valueOf(body.get("level")) : null;
        return queryService.queryDirectory(query, level);
    }

    @PostMapping("/query/network")
    public Map<String, Object> network(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        String mode = body != null && body.get("mode") != null ? String.valueOf(body.get("mode")) : "companies";
        return queryService.queryNetwork(query, mode);
    }

    @PostMapping("/query/explorer")
    public Map<String, Object> explorer(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        int offset = body != null && body.get("offset") instanceof Number n ? n.intValue() : 0;
        int limit = body != null && body.get("limit") instanceof Number n ? n.intValue() : 50;
        String sortField = body != null && body.get("sortField") != null ? String.valueOf(body.get("sortField")) : "date";
        boolean sortDesc = body == null || !(body.get("sortDesc") instanceof Boolean b) || b;
        return queryService.queryExplorer(query, offset, limit, sortField, sortDesc);
    }

    @PostMapping("/query/pivot")
    @SuppressWarnings("unchecked")
    public Map<String, Object> pivot(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        featureFlagService.assertFeatureEnabled("allowPivot");
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        Map<String, Object> spec = body != null && body.get("spec") instanceof Map<?, ?> m
                ? (Map<String, Object>) m
                : null;
        return queryService.queryPivot(query, spec);
    }

    @PostMapping("/query/quality")
    public Map<String, Object> quality(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        return queryService.queryQuality(extractQuery(body));
    }

    @PostMapping("/query/portfolio")
    @SuppressWarnings("unchecked")
    public Map<String, Object> portfolio(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        featureFlagService.assertFeatureEnabled("allowPortfolio");
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        List<Map<String, Object>> catalog = body != null && body.get("catalog") instanceof List<?> list
                ? (List<Map<String, Object>>) list
                : null;
        return queryService.queryPortfolio(query, catalog);
    }

    @PostMapping("/query/competitors")
    public Map<String, Object> competitors(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        featureFlagService.assertFeatureEnabled("allowCompetitors");
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        Map<String, Object> query = extractQuery(body);
        List<String> competitorNames = body != null && body.get("competitorNames") instanceof List<?> list
                ? list.stream().map(String::valueOf).toList()
                : null;
        return queryService.queryCompetitors(query, competitorNames);
    }

    @GetMapping("/query/row/{workbookId}/{rowIdx}")
    public Map<String, Object> rowDetail(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @PathVariable String workbookId,
            @PathVariable int rowIdx
    ) {
        userManagementService.assertPermission(actor, Permission.VIEW_WORKBENCH);
        return queryService.queryRowDetail(workbookId, rowIdx);
    }

    @PostMapping("/export/csv")
    public void exportCsv(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        featureFlagService.assertFeatureEnabled("allowExports");
        userManagementService.assertPermission(actor, Permission.EXPORT_REPORTS);
        Map<String, Object> query = extractQuery(body);
        auditService.log(actor, "EXPORT_CSV", "export", "csv", Map.of(), AuthController.extractClientIp(request));

        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"atlas-trade-export.csv\"");
        queryService.exportCsv(query, response.getOutputStream());
    }

    @PostMapping("/export/xlsx")
    public void exportXlsx(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        featureFlagService.assertFeatureEnabled("allowExports");
        userManagementService.assertPermission(actor, Permission.EXPORT_REPORTS);
        Map<String, Object> query = extractQuery(body);
        auditService.log(actor, "EXPORT_XLSX", "export", "xlsx", Map.of(), AuthController.extractClientIp(request));

        response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"atlas-trade-export.xlsx\"");
        queryService.exportXlsx(query, response.getOutputStream());
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> extractQuery(Map<String, Object> body) {
        if (body == null) {
            return Map.of();
        }
        Object nested = body.get("query");
        if (nested instanceof Map<?, ?> m) {
            return (Map<String, Object>) m;
        }
        return body;
    }
}
