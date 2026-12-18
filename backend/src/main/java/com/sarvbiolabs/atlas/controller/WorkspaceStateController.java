package com.sarvbiolabs.atlas.controller;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.AuditLogRecord;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.SavedViewRecord;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.repository.PortfolioRepository;
import com.sarvbiolabs.atlas.repository.SavedViewRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.AuditService;
import com.sarvbiolabs.atlas.service.FeatureFlagService;
import com.sarvbiolabs.atlas.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class WorkspaceStateController {

    private static final TypeReference<List<Map<String, Object>>> LIST_OF_MAPS_TYPE = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final PortfolioRepository portfolioRepository;
    private final SavedViewRepository savedViewRepository;
    private final AuditService auditService;
    private final FeatureFlagService featureFlagService;
    private final UserManagementService userManagementService;
    private final ObjectMapper objectMapper;

    public WorkspaceStateController(
            PortfolioRepository portfolioRepository,
            SavedViewRepository savedViewRepository,
            AuditService auditService,
            FeatureFlagService featureFlagService,
            UserManagementService userManagementService,
            ObjectMapper objectMapper
    ) {
        this.portfolioRepository = portfolioRepository;
        this.savedViewRepository = savedViewRepository;
        this.auditService = auditService;
        this.featureFlagService = featureFlagService;
        this.userManagementService = userManagementService;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/portfolio/catalog")
    public List<Map<String, Object>> getPortfolioCatalog() {
        return portfolioRepository.findCatalog()
                .map(row -> parseCatalogJson(row.catalogJson()))
                .orElseGet(WorkspaceStateController::defaultPortfolioCatalog);
    }

    @PutMapping("/portfolio/catalog")
    public List<Map<String, Object>> savePortfolioCatalog(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody List<Map<String, Object>> catalog,
            HttpServletRequest request
    ) {
        featureFlagService.assertFeatureEnabled("allowPortfolio");
        userManagementService.assertPermission(actor, Permission.EDIT_PORTFOLIO_ALIASES);
        if (catalog == null || catalog.isEmpty()) {
            throw AtlasException.badRequest("Portfolio catalog must be a non-empty list");
        }
        String json;
        try {
            json = objectMapper.writeValueAsString(catalog);
        } catch (JsonProcessingException e) {
            throw AtlasException.badRequest("Invalid portfolio catalog JSON");
        }
        Instant now = Instant.now();
        portfolioRepository.upsertCatalog(json, actor.getDisplayName(), now);
        auditService.log(
                actor,
                "PORTFOLIO_CATALOG_UPDATED",
                "portfolio_catalog",
                "1",
                Map.of("productCount", catalog.size()),
                AuthController.extractClientIp(request)
        );
        return catalog;
    }

    @GetMapping("/views")
    public List<Map<String, Object>> listViews(@AuthenticationPrincipal AtlasUserPrincipal actor) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        List<SavedViewRecord> records = savedViewRepository.findAccessible(actor.getId());
        List<Map<String, Object>> out = new ArrayList<>(records.size());
        for (SavedViewRecord rec : records) {
            out.add(toSavedViewResponse(rec));
        }
        return out;
    }

    @PostMapping("/views")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createView(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request
    ) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        if (payload == null) {
            throw AtlasException.badRequest("Saved view payload is required");
        }
        String name = payload.get("name") != null ? String.valueOf(payload.get("name")).trim() : "";
        if (name.isBlank()) {
            throw AtlasException.badRequest("Saved view name is required");
        }
        boolean shared = payload.get("shared") == null || Boolean.TRUE.equals(payload.get("shared"));

        Map<String, Object> state = new LinkedHashMap<>();
        state.put("view", payload.getOrDefault("view", "directory"));
        state.put("query", payload.get("query"));

        String stateJson;
        try {
            stateJson = objectMapper.writeValueAsString(state);
        } catch (JsonProcessingException e) {
            throw AtlasException.badRequest("Invalid view state payload");
        }

        SavedViewRecord record = new SavedViewRecord(
                UUID.randomUUID().toString(),
                name,
                stateJson,
                actor.getId(),
                actor.getDisplayName(),
                shared,
                Instant.now()
        );
        savedViewRepository.insert(record);
        auditService.log(
                actor,
                "SAVED_VIEW_CREATED",
                "saved_view",
                record.id(),
                Map.of("name", name, "shared", shared),
                AuthController.extractClientIp(request)
        );
        return toSavedViewResponse(record);
    }

    @DeleteMapping("/views/{id}")
    public Map<String, Object> deleteView(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @PathVariable String id,
            HttpServletRequest request
    ) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        SavedViewRecord existing = savedViewRepository.findById(id)
                .orElseThrow(() -> AtlasException.notFound("Saved view not found: " + id));

        UserRecord freshActor = userManagementService.getFreshUserRecord(actor.getId());
        boolean isOwner = existing.createdByUserId().equals(freshActor.id());
        boolean isAdminOrAbove = freshActor.hierarchyRank() >= UserRole.ADMIN.getRank();
        if (!isOwner && !isAdminOrAbove) {
            throw AtlasException.forbidden("You do not have permission to delete this saved view");
        }

        savedViewRepository.deleteById(id);
        auditService.log(
                actor,
                "SAVED_VIEW_DELETED",
                "saved_view",
                id,
                Map.of("name", existing.name()),
                AuthController.extractClientIp(request)
        );
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("id", id);
        return result;
    }

    @GetMapping("/audit")
    public List<Map<String, Object>> listAudit(
            @AuthenticationPrincipal AtlasUserPrincipal actor,
            @RequestParam(name = "limit", defaultValue = "100") int limit
    ) {
        featureFlagService.assertFeatureEnabled("allowAudit");
        userManagementService.assertPermission(actor, Permission.VIEW_AUDIT_TRAIL);

        List<AuditLogRecord> records = auditService.findRecent(limit);
        List<Map<String, Object>> result = new ArrayList<>(records.size());
        for (AuditLogRecord rec : records) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", rec.id());
            item.put("timestamp", rec.createdAt().toString());
            item.put("actorUserId", rec.actorUserId());
            item.put("actorName", rec.actorName());
            item.put("action", rec.action());
            item.put("label", buildAuditLabel(rec));
            item.put("targetType", rec.targetType());
            item.put("targetId", rec.targetId());
            item.put("details", rec.detailsJson());
            result.add(item);
        }
        return result;
    }

    private String buildAuditLabel(AuditLogRecord rec) {
        String actor = rec.actorName() != null ? rec.actorName() : "System";
        String target = rec.targetType() != null ? rec.targetType() : "";
        return actor + " — " + rec.action() + (target.isEmpty() ? "" : " (" + target + ")");
    }

    private Map<String, Object> toSavedViewResponse(SavedViewRecord rec) {
        Map<String, Object> state = Map.of();
        try {
            if (rec.stateJson() != null && !rec.stateJson().isBlank()) {
                state = objectMapper.readValue(rec.stateJson(), MAP_TYPE);
            }
        } catch (JsonProcessingException ignored) {
            // Keep empty fallback
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("id", rec.id());
        res.put("name", rec.name());
        res.put("createdAt", rec.createdAt().toString());
        res.put("view", state.getOrDefault("view", "directory"));
        res.put("query", state.get("query"));
        res.put("shared", rec.shared());
        res.put("createdByUserId", rec.createdByUserId());
        res.put("createdByName", rec.createdByName());
        return res;
    }

    private List<Map<String, Object>> parseCatalogJson(String json) {
        if (json == null || json.isBlank()) {
            return defaultPortfolioCatalog();
        }
        try {
            List<Map<String, Object>> parsed = objectMapper.readValue(json, LIST_OF_MAPS_TYPE);
            return parsed != null && !parsed.isEmpty() ? parsed : defaultPortfolioCatalog();
        } catch (JsonProcessingException e) {
            return defaultPortfolioCatalog();
        }
    }

    /**
     * Exact 34-product Sarv Biolabs portfolio catalog matching src/lib/portfolio.ts.
     */
    public static List<Map<String, Object>> defaultPortfolioCatalog() {
        List<Map<String, Object>> list = new ArrayList<>(34);

        // Oncology APIs (9)
        list.add(product("paclitaxel", "Paclitaxel", "Oncology APIs", "IP/USP/EP/BP", List.of("PACLITAXEL", "TAXOL"), false));
        list.add(product("dasatinib", "Dasatinib", "Oncology APIs", "IP", List.of("DASATINIB"), false));
        list.add(product("etoposide", "Etoposide", "Oncology APIs", "IP/EP/USP", List.of("ETOPOSIDE"), false));
        list.add(product("lenalidomide", "Lenalidomide", "Oncology APIs", "IH/IP", List.of("LENALIDOMIDE"), false));
        list.add(product("docetaxel", "Docetaxel", "Oncology APIs", "Trihydrate & Anhydrous IP/EP/USP", List.of("DOCETAXEL"), false));
        list.add(product("pomalidomide", "Pomalidomide", "Oncology APIs", "IH", List.of("POMALIDOMIDE"), false));
        list.add(product("ibrutinib", "Ibrutinib", "Oncology APIs", "IH", List.of("IBRUTINIB"), false));
        list.add(product("thiotepa", "Thiotepa", "Oncology APIs", "USP/IP", List.of("THIOTEPA"), false));
        list.add(product("gemcitabine", "Gemcitabine", "Oncology APIs", "HCl IP/USP/EP", List.of("GEMCITABINE"), false));

        // Antifungal & Immunomodulatory APIs (5)
        list.add(product("fingolimod-hcl", "Fingolimod Hydrochloride", "Antifungal & Immunomodulatory APIs", "EP", List.of("FINGOLIMOD"), false));
        list.add(product("micafungin-sodium", "Micafungin Sodium", "Antifungal & Immunomodulatory APIs", "USP", List.of("MICAFUNGIN"), false));
        list.add(product("anidulafungin", "Anidulafungin", "Antifungal & Immunomodulatory APIs", "API", List.of("ANIDULAFUNGIN"), false));
        list.add(product("caspofungin-acetate", "Caspofungin Acetate", "Antifungal & Immunomodulatory APIs", "API", List.of("CASPOFUNGIN"), false));
        list.add(product("rezafungin", "Rezafungin", "Antifungal & Immunomodulatory APIs", "Pipeline", List.of("REZAFUNGIN"), true));

        // Hyoscine & Derivatives (6)
        list.add(product("hyoscine-butyl-bromide", "Hyoscine Butyl Bromide", "Hyoscine & Derivatives", "EP/BP/IP",
                List.of("HYOSCINE BUTYL BROMIDE", "HYOSCINE BUTYLBROMIDE", "SCOPOLAMINE BUTYLBROMIDE", "BUTYLSCOPOLAMINE"), false));
        list.add(product("hyoscine-hydrobromide", "Hyoscine Hydrobromide", "Hyoscine & Derivatives", "IP/BP/EP",
                List.of("HYOSCINE HYDROBROMIDE", "HYOSCINE HBR"), false));
        list.add(product("scopolamine-hydrobromide", "Scopolamine Hydrobromide", "Hyoscine & Derivatives", "USP",
                List.of("SCOPOLAMINE HYDROBROMIDE", "SCOPOLAMINE HBR", "SCOPOLAMINE"), false));
        list.add(product("hyoscyamine-sulphate", "Hyoscyamine Sulphate", "Hyoscine & Derivatives", "API",
                List.of("HYOSCYAMINE", "HYOSCAMINE"), false));
        list.add(product("atropine", "Atropine", "Hyoscine & Derivatives", "USP/EP/BP", List.of("ATROPINE"), false));
        list.add(product("scopine-hcl", "Scopine HCl", "Hyoscine & Derivatives", "Intermediate/API",
                List.of("SCOPINE HCL", "SCOPINE HYDROCHLORIDE", "SCOPINE"), false));

        // Phyto & Specialty APIs (9)
        list.add(product("thiocolchicoside", "Thiocolchicoside", "Phyto & Specialty APIs", "IP/FP",
                List.of("THIOCOLCHICOSIDE", "THIO COLCHICOSIDE"), false));
        list.add(product("thiocolchicoside-ethanol", "Thiocolchicoside Crystallized from Ethanol", "Phyto & Specialty APIs", "EP/BP",
                List.of("THIOCOLCHICOSIDE CRYSTALLIZED", "THIOCOLCHICOSIDE ETHANOL"), false));
        list.add(product("tcs-hydrate", "TCS Hydrate", "Phyto & Specialty APIs", "EP/BP",
                List.of("TCS HYDRATE", "THIOCOLCHICOSIDE HYDRATE"), false));
        list.add(product("colchicine", "Colchicine", "Phyto & Specialty APIs", "USP/EP/BP/IP", List.of("COLCHICINE"), false));
        list.add(product("reserpine", "Reserpine", "Phyto & Specialty APIs", "USP", List.of("RESERPINE"), false));
        list.add(product("raubasine", "Raubasine", "Phyto & Specialty APIs", "API", List.of("RAUBASINE", "AJMALICINE"), false));
        list.add(product("curcumin", "Curcumin", "Phyto & Specialty APIs", "API/Extract", List.of("CURCUMIN"), false));
        list.add(product("tetrahydrocurcumin", "Tetrahydrocurcumin", "Phyto & Specialty APIs", "API",
                List.of("TETRAHYDROCURCUMIN", "TETRA HYDRO CURCUMIN"), false));
        list.add(product("yohimbine-hcl", "Yohimbine HCl", "Phyto & Specialty APIs", "USP/EP/BP", List.of("YOHIMBINE"), false));

        // Intermediate Portfolio (5)
        list.add(product("10-dab-iii", "10 DAB III (Taxol Derivative)", "Intermediate Portfolio", "Intermediate",
                List.of("10 DAB", "10-DAB", "DEACETYLBACCATIN"), false));
        list.add(product("7-troc-paclitaxel", "7-TROC Paclitaxel", "Intermediate Portfolio", "Paclitaxel Int.",
                List.of("7-TROC", "7 TROC"), false));
        list.add(product("7-10-di-troc-docetaxel", "7,10 di TROC Docetaxel", "Intermediate Portfolio", "Docetaxel Int.",
                List.of("7,10 DI TROC", "7,10-DI-TROC", "DI TROC"), false));
        list.add(product("podophyllotoxin", "4-Demethyl Epipodophyllotoxin & Podophyllotoxin", "Intermediate Portfolio", "Etoposide Int.",
                List.of("PODOPHYLLOTOXIN", "DEMETHYL EPI PODOPHYLLOTOXIN", "EPIPODOPHYLLOTOXIN"), false));
        list.add(product("4-hydroxy-benzyl-alcohol", "4-Hydroxy Benzyl Alcohol", "Intermediate Portfolio", "Bisoprolol Int.",
                List.of("4 HYDROXY BENZYL ALCOHOL", "4-HYDROXY BENZYL ALCOHOL", "4-HYDROXYBENZYL ALCOHOL"), false));

        return list;
    }

    private static Map<String, Object> product(
            String id,
            String name,
            String category,
            String grade,
            List<String> aliases,
            boolean isPipeline
    ) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("name", name);
        m.put("category", category);
        m.put("grade", grade);
        m.put("aliases", aliases);
        if (isPipeline) {
            m.put("isPipeline", true);
        }
        return m;
    }
}
