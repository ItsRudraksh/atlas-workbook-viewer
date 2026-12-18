package com.sarvbiolabs.atlas;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sarvbiolabs.atlas.ingest.WorkbookIngestService;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.WorkbookRecord;
import com.sarvbiolabs.atlas.repository.UserRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AtlasV4IntegrationTest {

    private static final String RUDRAKSH_PASS = "RudrakshTest#2026!";
    private static final String GAUTAM_PASS = "GautamTest#2026!";
    private static final String ABHISHEK_PASS = "AbhishekTest#2026!";

    private static final Path REAL_FEB_WORKBOOK =
            Path.of("/working_dir/c_f0f96b21756da563/drive_sheets/Month_ch_29_Exp_Feb_26.xlsx");

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerProps(DynamicPropertyRegistry registry) {
        Path dbPath = tempDir.resolve("atlas-test-db");
        Path storagePath = tempDir.resolve("storage");
        registry.add("spring.datasource.url", () ->
                "jdbc:h2:file:" + dbPath.toAbsolutePath() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH");
        registry.add("atlas.storage.dir", () -> storagePath.toAbsolutePath().toString());
        registry.add("atlas.bootstrap.rudraksh-password", () -> RUDRAKSH_PASS);
        registry.add("atlas.bootstrap.gautam-password", () -> GAUTAM_PASS);
        registry.add("atlas.bootstrap.abhishek-password", () -> ABHISHEK_PASS);
    }

    @LocalServerPort
    int port;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    UserRepository userRepository;

    @Autowired
    WorkbookIngestService ingestService;

    // =========================================================================
    // Test 1: Login (email + username) and /api/v1/auth/me role/rank/permissions
    // =========================================================================

    @Test
    @Order(1)
    void test1_loginAndAuthMeReturnsCorrectRolesRanksAndPermissions() throws Exception {
        Set<String> allPermNames = Permission.all().stream().map(Enum::name).collect(Collectors.toSet());

        // Rudraksh login by email
        SessionClient rudrakshByEmail = new SessionClient();
        HttpResponse<String> rEmailLogin = rudrakshByEmail.login("welcome@sarvbiolabs.com", RUDRAKSH_PASS);
        assertThat(rEmailLogin.statusCode()).isEqualTo(200);

        Map<String, Object> meRudrakshEmail = rudrakshByEmail.getJson("/api/v1/auth/me");
        assertThat(meRudrakshEmail.get("authenticated")).isEqualTo(true);
        Map<String, Object> rUser = asMap(meRudrakshEmail.get("user"));
        assertThat(rUser.get("role")).isEqualTo("SUPER_ADMIN");
        assertThat(((Number) rUser.get("hierarchyRank")).intValue()).isEqualTo(100);
        assertThat(asStringList(rUser.get("permissions"))).containsExactlyInAnyOrderElementsOf(allPermNames);

        // Rudraksh login by username
        SessionClient rudrakshByUser = new SessionClient();
        HttpResponse<String> rUserLogin = rudrakshByUser.login("rudraksh", RUDRAKSH_PASS);
        assertThat(rUserLogin.statusCode()).isEqualTo(200);
        Map<String, Object> meRudrakshUser = rudrakshByUser.getJson("/api/v1/auth/me");
        assertThat(asMap(meRudrakshUser.get("user")).get("username")).isEqualTo("rudraksh");

        // Gautam login
        SessionClient gautam = new SessionClient();
        assertThat(gautam.login("gautam", GAUTAM_PASS).statusCode()).isEqualTo(200);
        Map<String, Object> gUser = asMap(gautam.getJson("/api/v1/auth/me").get("user"));
        assertThat(gUser.get("role")).isEqualTo("ADMIN");
        assertThat(((Number) gUser.get("hierarchyRank")).intValue()).isEqualTo(50);
        assertThat(asStringList(gUser.get("permissions"))).containsExactlyInAnyOrderElementsOf(allPermNames);

        // Abhishek login
        SessionClient abhishek = new SessionClient();
        assertThat(abhishek.login("abhishek", ABHISHEK_PASS).statusCode()).isEqualTo(200);
        Map<String, Object> aUser = asMap(abhishek.getJson("/api/v1/auth/me").get("user"));
        assertThat(aUser.get("role")).isEqualTo("SUB_ADMIN");
        assertThat(((Number) aUser.get("hierarchyRank")).intValue()).isEqualTo(20);
        assertThat(asStringList(aUser.get("permissions"))).containsExactlyInAnyOrderElementsOf(allPermNames);
    }

    // =========================================================================
    // Test 2: RBAC Hierarchy Enforcement
    // =========================================================================

    @Test
    @Order(2)
    void test2_rbacHierarchyEnforcement() throws Exception {
        SessionClient rudraksh = loggedIn("rudraksh", RUDRAKSH_PASS);
        SessionClient gautam = loggedIn("gautam", GAUTAM_PASS);
        SessionClient abhishek = loggedIn("abhishek", ABHISHEK_PASS);

        String rudrakshId = userRepository.findByUsername("rudraksh").orElseThrow().id();
        String gautamId = userRepository.findByUsername("gautam").orElseThrow().id();
        String abhishekId = userRepository.findByUsername("abhishek").orElseThrow().id();

        List<String> allPerms = Permission.all().stream().map(Enum::name).toList();
        List<String> subsetPerms = List.of("VIEW_WORKBENCH", "UPLOAD_WORKBOOK", "DELETE_OWN_WORKBOOK");

        // Rudraksh CAN edit Abhishek's and Gautam's permissions (200)
        assertThat(rudraksh.patch("/api/v1/admin/users/" + abhishekId + "/permissions", Map.of("permissions", subsetPerms)).statusCode())
                .isEqualTo(200);
        assertThat(rudraksh.patch("/api/v1/admin/users/" + gautamId + "/permissions", Map.of("permissions", allPerms)).statusCode())
                .isEqualTo(200);

        // Gautam CAN edit Abhishek's permissions (200)
        assertThat(gautam.patch("/api/v1/admin/users/" + abhishekId + "/permissions", Map.of("permissions", allPerms)).statusCode())
                .isEqualTo(200);

        // Gautam CANNOT edit Rudraksh's permissions (403)
        assertThat(gautam.patch("/api/v1/admin/users/" + rudrakshId + "/permissions", Map.of("permissions", subsetPerms)).statusCode())
                .isEqualTo(403);

        // Abhishek CANNOT edit Gautam's or Rudraksh's permissions (403)
        assertThat(abhishek.patch("/api/v1/admin/users/" + gautamId + "/permissions", Map.of("permissions", subsetPerms)).statusCode())
                .isEqualTo(403);
        assertThat(abhishek.patch("/api/v1/admin/users/" + rudrakshId + "/permissions", Map.of("permissions", subsetPerms)).statusCode())
                .isEqualTo(403);
    }

    // =========================================================================
    // Test 3: Platform-wide Feature Gates Exclusivity
    // =========================================================================

    @Test
    @Order(3)
    void test3_platformFeatureGatesSuperAdminExclusivity() throws Exception {
        SessionClient rudraksh = loggedIn("rudraksh", RUDRAKSH_PASS);
        SessionClient gautam = loggedIn("gautam", GAUTAM_PASS);
        SessionClient abhishek = loggedIn("abhishek", ABHISHEK_PASS);

        Map<String, Object> disableCompetitors = new LinkedHashMap<>();
        disableCompetitors.put("maxTier", "v2");
        disableCompetitors.put("allowUploads", true);
        disableCompetitors.put("allowExports", true);
        disableCompetitors.put("allowPortfolio", true);
        disableCompetitors.put("allowCompetitors", false);
        disableCompetitors.put("allowPivot", true);
        disableCompetitors.put("allowAudit", true);
        disableCompetitors.put("allowReconcile", true);

        // Gautam & Abhishek CANNOT update platform feature flags -> 403
        assertThat(gautam.put("/api/v1/superadmin/features", disableCompetitors).statusCode()).isEqualTo(403);
        assertThat(abhishek.put("/api/v1/superadmin/features", disableCompetitors).statusCode()).isEqualTo(403);

        // Rudraksh (SUPER_ADMIN) CAN update platform feature flags -> 200
        HttpResponse<String> updateRes = rudraksh.put("/api/v1/superadmin/features", disableCompetitors);
        assertThat(updateRes.statusCode()).isEqualTo(200);
        Map<String, Object> updatedFlags = parseMap(updateRes.body());
        assertThat(updatedFlags.get("maxTier")).isEqualTo("v2");
        assertThat(updatedFlags.get("allowCompetitors")).isEqualTo(false);

        // /api/v1/query/competitors returns 403 for ALL users while disabled
        Map<String, Object> emptyQuery = Map.of("query", Map.of());
        assertThat(rudraksh.post("/api/v1/query/competitors", emptyQuery).statusCode()).isEqualTo(403);
        assertThat(gautam.post("/api/v1/query/competitors", emptyQuery).statusCode()).isEqualTo(403);
        assertThat(abhishek.post("/api/v1/query/competitors", emptyQuery).statusCode()).isEqualTo(403);

        // Re-enable competitors & restore v4
        Map<String, Object> restoreFlags = new LinkedHashMap<>(disableCompetitors);
        restoreFlags.put("maxTier", "v4");
        restoreFlags.put("allowCompetitors", true);
        assertThat(rudraksh.put("/api/v1/superadmin/features", restoreFlags).statusCode()).isEqualTo(200);

        // Now /api/v1/query/competitors succeeds (200)
        assertThat(rudraksh.post("/api/v1/query/competitors", emptyQuery).statusCode()).isEqualTo(200);
    }

    // =========================================================================
    // Test 4: Real Workbook Ingestion, Reconciliation, Shared Visibility & Ownership Delete
    // =========================================================================

    @Test
    @Order(4)
    void test4_realWorkbookIngestionReconciliationSharedVisibilityAndDeleteOwnership() throws Exception {
        assertThat(Files.exists(REAL_FEB_WORKBOOK))
                .as("Real February 2026 trade workbook must exist at %s", REAL_FEB_WORKBOOK)
                .isTrue();

        UserRecord rudrakshRec = userRepository.findByUsername("rudraksh").orElseThrow();
        AtlasUserPrincipal rudrakshPrincipal = AtlasUserPrincipal.from(rudrakshRec);

        // 1. Ingest real Month_ch_29_Exp_Feb_26.xlsx via WorkbookIngestService
        WorkbookRecord wb = ingestService.ingestFileSync(
                REAL_FEB_WORKBOOK,
                "Month_ch_29_Exp_Feb_26.xlsx",
                rudrakshPrincipal
        );

        assertThat(wb.rowCount()).isEqualTo(48392L);
        assertThat(wb.sheetCount()).isEqualTo(1);
        assertThat(wb.sheetsJson()).doesNotContain("Sheet2");
        assertThat(Files.exists(Path.of(wb.parquetPath()))).isTrue();

        // 2. Query explorer & overview for SARV BIOLABS PRIVATE LIMITED + TURKEY + THIOCOLCHICOSIDE
        SessionClient rudraksh = loggedIn("rudraksh", RUDRAKSH_PASS);
        SessionClient gautam = loggedIn("gautam", GAUTAM_PASS);
        SessionClient abhishek = loggedIn("abhishek", ABHISHEK_PASS);

        Map<String, Object> filterQuery = new LinkedHashMap<>();
        filterQuery.put("supplierFilter", "SARV BIOLABS PRIVATE LIMITED");
        filterQuery.put("countryFilter", "TURKEY");
        filterQuery.put("productFilter", "THIOCOLCHICOSIDE");

        HttpResponse<String> expRes = rudraksh.post("/api/v1/query/explorer", Map.of(
                "query", filterQuery,
                "offset", 0,
                "limit", 50,
                "sortField", "date",
                "sortDesc", true
        ));
        assertThat(expRes.statusCode()).isEqualTo(200);
        Map<String, Object> expJson = parseMap(expRes.body());
        assertThat(((Number) expJson.get("totalRows")).longValue()).isEqualTo(6L);
        Map<String, Object> expStats = asMap(expJson.get("stats"));
        assertThat(((Number) expStats.get("totalKg")).doubleValue()).isCloseTo(152.0, within(0.01));
        double totalInr = Double.parseDouble(String.valueOf(expStats.get("totalInr")));
        assertThat(totalInr).isCloseTo(96_115_485.0, within(5_000.0));

        HttpResponse<String> ovRes = rudraksh.post("/api/v1/query/overview", Map.of(
                "query", filterQuery,
                "grain", "month"
        ));
        assertThat(ovRes.statusCode()).isEqualTo(200);
        Map<String, Object> ovStats = asMap(parseMap(ovRes.body()).get("stats"));
        assertThat(((Number) ovStats.get("totalRows")).longValue()).isEqualTo(6L);
        assertThat(((Number) ovStats.get("totalKg")).doubleValue()).isCloseTo(152.0, within(0.01));

        // 3. Shared visibility: Abhishek sees Rudraksh's uploaded workbook
        HttpResponse<String> abhishekListRes = abhishek.get("/api/v1/workbooks");
        assertThat(abhishekListRes.statusCode()).isEqualTo(200);
        List<Map<String, Object>> abhishekWorkbooks = parseList(abhishekListRes.body());
        assertThat(abhishekWorkbooks).anyMatch(w -> wb.id().equals(w.get("id")));

        // 4. Delete ownership enforcement: revoke DELETE_ANY_WORKBOOK from Abhishek
        String abhishekId = userRepository.findByUsername("abhishek").orElseThrow().id();
        List<String> withoutDeleteAny = Permission.all().stream()
                .filter(p -> p != Permission.DELETE_ANY_WORKBOOK)
                .map(Enum::name)
                .toList();
        assertThat(rudraksh.patch("/api/v1/admin/users/" + abhishekId + "/permissions",
                Map.of("permissions", withoutDeleteAny)).statusCode()).isEqualTo(200);

        // Abhishek sees canDelete = false and gets 403 trying to delete Rudraksh's workbook
        List<Map<String, Object>> abhishekListAfter = parseList(abhishek.get("/api/v1/workbooks").body());
        Map<String, Object> wbEntryForAbhishek = abhishekListAfter.stream()
                .filter(w -> wb.id().equals(w.get("id")))
                .findFirst()
                .orElseThrow();
        assertThat(wbEntryForAbhishek.get("canDelete")).isEqualTo(false);
        assertThat(abhishek.delete("/api/v1/workbooks/" + wb.id()).statusCode()).isEqualTo(403);

        // Gautam (ADMIN with DELETE_ANY_WORKBOOK) CAN delete Rudraksh's workbook -> 200
        assertThat(gautam.delete("/api/v1/workbooks/" + wb.id()).statusCode()).isEqualTo(200);
        assertThat(Files.exists(Path.of(wb.parquetPath()))).isFalse();
    }

    // =========================================================================
    // Test HTTP Session + CSRF Helper
    // =========================================================================

    private SessionClient loggedIn(String identifier, String password) throws Exception {
        SessionClient client = new SessionClient();
        HttpResponse<String> res = client.login(identifier, password);
        assertThat(res.statusCode()).isEqualTo(200);
        // Materialize XSRF-TOKEN cookie
        client.get("/api/v1/auth/me");
        return client;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> asMap(Object obj) {
        return (Map<String, Object>) obj;
    }

    @SuppressWarnings("unchecked")
    private List<String> asStringList(Object obj) {
        return ((List<Object>) obj).stream().map(String::valueOf).toList();
    }

    private Map<String, Object> parseMap(String json) throws Exception {
        return objectMapper.readValue(json, new TypeReference<>() {});
    }

    private List<Map<String, Object>> parseList(String json) throws Exception {
        return objectMapper.readValue(json, new TypeReference<>() {});
    }

    private final class SessionClient {
        private final HttpClient http = HttpClient.newHttpClient();
        private final Map<String, String> cookies = new LinkedHashMap<>();

        HttpResponse<String> login(String identifier, String password) throws Exception {
            return post("/api/v1/auth/login", Map.of("identifier", identifier, "password", password));
        }

        Map<String, Object> getJson(String path) throws Exception {
            HttpResponse<String> res = get(path);
            assertThat(res.statusCode()).isEqualTo(200);
            return parseMap(res.body());
        }

        HttpResponse<String> get(String path) throws Exception {
            return send("GET", path, null);
        }

        HttpResponse<String> post(String path, Object body) throws Exception {
            return send("POST", path, body);
        }

        HttpResponse<String> put(String path, Object body) throws Exception {
            return send("PUT", path, body);
        }

        HttpResponse<String> patch(String path, Object body) throws Exception {
            return send("PATCH", path, body);
        }

        HttpResponse<String> delete(String path) throws Exception {
            return send("DELETE", path, null);
        }

        private HttpResponse<String> send(String method, String path, Object body) throws Exception {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create("http://127.0.0.1:" + port + path))
                    .header("Accept", "application/json");

            if (!cookies.isEmpty()) {
                List<String> pairs = new ArrayList<>();
                for (Map.Entry<String, String> e : cookies.entrySet()) {
                    pairs.add(e.getKey() + "=" + e.getValue());
                }
                builder.header("Cookie", String.join("; ", pairs));
            }
            if (!"GET".equals(method) && cookies.containsKey("XSRF-TOKEN")) {
                builder.header("X-XSRF-TOKEN", cookies.get("XSRF-TOKEN"));
            }

            if (body != null) {
                String json = objectMapper.writeValueAsString(body);
                builder.header("Content-Type", "application/json");
                builder.method(method, HttpRequest.BodyPublishers.ofString(json));
            } else {
                builder.method(method, HttpRequest.BodyPublishers.noBody());
            }

            HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            for (String setCookie : response.headers().allValues("Set-Cookie")) {
                String firstPart = setCookie.split(";", 2)[0];
                int eq = firstPart.indexOf('=');
                if (eq > 0) {
                    String name = firstPart.substring(0, eq).trim();
                    String val = firstPart.substring(eq + 1).trim();
                    if (val.isEmpty()) {
                        cookies.remove(name);
                    } else {
                        cookies.put(name, val);
                    }
                }
            }
            return response;
        }
    }
}
