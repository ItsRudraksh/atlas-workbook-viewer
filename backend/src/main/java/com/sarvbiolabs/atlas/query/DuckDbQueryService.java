package com.sarvbiolabs.atlas.query;

import com.sarvbiolabs.atlas.controller.WorkspaceStateController;
import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.ingest.CanonicalSchema;
import com.sarvbiolabs.atlas.model.WorkbookRecord;
import com.sarvbiolabs.atlas.repository.WorkbookRepository;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.BufferedWriter;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class DuckDbQueryService {

    private static final Logger log = LoggerFactory.getLogger(DuckDbQueryService.class);

    private static final List<String> DEFAULT_BENCHMARK_COMPETITORS = List.of(
            "SARV BIOLABS PRIVATE LIMITED",
            "INDIA GLYCOLS LIMITED (ENATURE)",
            "SUMAR BIOTECH LLP",
            "HETERO GROUP",
            "MSN GROUP",
            "OMNIGEN"
    );

    private static final Map<String, String> FIELD_COLUMN_MAP = buildFieldColumnMap();
    private static final Set<String> NUMERIC_COLUMNS = Set.of(
            "quantity", "qty_kg", "unit_rate_fc", "total_value_fc", "unit_rate_usd",
            "total_value_usd", "unit_rate_inr", "total_value_inr", "exchange_rate_usd",
            "drawback_inr", "row_idx", "yr"
    );

    private static Map<String, String> buildFieldColumnMap() {
        Map<String, String> m = new HashMap<>();
        m.put("id", "row_idx");
        m.put("sheetId", "workbook_id");
        m.put("sourceRow", "row_idx");
        m.put("direction", "direction");
        m.put("chapter", "chapter");
        m.put("date", "record_date");
        m.put("month", "ym");
        m.put("year", "yr");
        m.put("billNo", "bill_no");
        m.put("hsCode", "hs_code");
        m.put("hs4", "hs4");
        m.put("productDesc", "product_desc");
        m.put("materialClass", "material_class");
        m.put("exporterName", "exporter_raw");
        m.put("exporterCanonical", "exporter_canon");
        m.put("exporterAddress", "exporter_addr");
        m.put("importerName", "importer_raw");
        m.put("importerCanonical", "importer_canon");
        m.put("importerAddress", "importer_addr");
        m.put("indianParty", "indian_party");
        m.put("foreignParty", "foreign_party");
        m.put("partnerCountry", "partner_country");
        m.put("region", "region");
        m.put("indianState", "exporter_state");
        m.put("indianPort", "indian_port");
        m.put("foreignPort", "foreign_port");
        m.put("mode", "mode");
        m.put("quantity", "quantity");
        m.put("unit", "unit");
        m.put("qtyKg", "qty_kg");
        m.put("invoiceCurrency", "currency");
        m.put("unitRateFc", "unit_rate_fc");
        m.put("totalValueFc", "total_value_fc");
        m.put("unitRateUsd", "unit_rate_usd");
        m.put("totalValueUsd", "total_value_usd");
        m.put("unitRateInr", "unit_rate_inr");
        m.put("totalValueInr", "total_value_inr");
        m.put("exchangeRateUsd", "exchange_rate_usd");
        m.put("drawback", "drawback_inr");
        m.put("chaName", "cha_name");
        m.put("invoiceNo", "invoice_no");
        return Map.copyOf(m);
    }

    private final WorkbookRepository workbookRepository;

    public DuckDbQueryService(WorkbookRepository workbookRepository) {
        this.workbookRepository = workbookRepository;
    }

    // =========================================================================
    // 1. OVERVIEW
    // =========================================================================

    public Map<String, Object> queryOverview(Map<String, Object> query, String grain) {
        long t0 = System.nanoTime();
        String safeGrain = normalizeGrain(grain);
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", emptyStats(0));
            empty.put("timeline", List.of());
            empty.put("topCountries", List.of());
            empty.put("topIndianParties", List.of());
            empty.put("topProducts", List.of());
            empty.put("byMode", List.of());
            empty.put("byMaterialClass", List.of());
            return empty;
        }

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);
            List<Map<String, Object>> timeline = computeTimeline(conn, ctx, safeGrain);
            List<Map<String, Object>> topCountries = computeNamedAgg(conn, ctx, "partner_country", 12);
            List<Map<String, Object>> topIndianParties = computeNamedAgg(conn, ctx, "indian_party", 12);
            List<Map<String, Object>> topProducts = computeTopProducts(conn, ctx, 12);
            List<Map<String, Object>> byMode = computeSimpleAgg(conn, ctx, "mode", "totalInr", "COALESCE(SUM(total_value_inr), 0)");
            List<Map<String, Object>> byMaterialClass = computeSimpleAgg(conn, ctx, "material_class", "totalKg", "COALESCE(SUM(qty_kg), 0)");

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("stats", stats);
            res.put("timeline", timeline);
            res.put("topCountries", topCountries);
            res.put("topIndianParties", topIndianParties);
            res.put("topProducts", topProducts);
            res.put("byMode", byMode);
            res.put("byMaterialClass", byMaterialClass);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("overview", e);
        }
    }

    // =========================================================================
    // 2. DIRECTORY
    // =========================================================================

    public Map<String, Object> queryDirectory(Map<String, Object> query) {
        return queryDirectory(query, null);
    }

    public Map<String, Object> queryDirectory(Map<String, Object> query, String requestedLevel) {
        long t0 = System.nanoTime();
        String level = resolveDirectoryLevel(query, requestedLevel);
        String direction = strVal(query, "direction", "ALL");
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("level", level);
            empty.put("direction", direction);
            empty.put("stats", emptyStats(0));
            empty.put("groups", List.of());
            empty.put("totalGroups", 0);
            empty.put("periods", List.of());
            empty.put("availableUnits", List.of());
            empty.put("availableHsCodes", List.of());
            return empty;
        }

        String groupCol = switch (level) {
            case "buyer" -> "foreign_party";
            case "supplier" -> "indian_party";
            default -> "partner_country";
        };
        String counterpartyCol = switch (level) {
            case "buyer" -> "indian_party";
            case "supplier" -> "foreign_party";
            default -> "foreign_party";
        };
        String addrCol = "buyer".equals(level) ? "importer_addr" : "exporter_addr";

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);
            List<Map<String, Object>> periods = computeTimeline(conn, ctx, "month");
            List<String> availableUnits = queryDistinctStrings(conn, ctx, "unit", 50);
            List<String> availableHsCodes = queryDistinctStrings(conn, ctx, "hs_code", 100);

            int totalGroups = queryScalarInt(conn,
                    ctx.cte + "SELECT COUNT(DISTINCT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN')) FROM filtered",
                    ctx.params);

            String groupSql = ctx.cte
                    + "SELECT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') AS grp, "
                    + "COUNT(*) AS rows, "
                    + "COUNT(DISTINCT NULLIF(bill_no, '')) AS distinct_bills, "
                    + "COUNT(DISTINCT NULLIF(" + counterpartyCol + ", '')) AS counterparty_count, "
                    + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                    + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                    + "COALESCE(SUM(qty_kg), 0) AS total_kg, "
                    + "BOOL_OR(is_withheld_buyer) AS any_withheld, "
                    + "MIN(CASE WHEN qty_kg > 0 AND total_value_inr > 0 THEN total_value_inr / qty_kg END) AS min_inr, "
                    + "MAX(CASE WHEN qty_kg > 0 AND total_value_inr > 0 THEN total_value_inr / qty_kg END) AS max_inr, "
                    + "MIN(CASE WHEN qty_kg > 0 AND total_value_usd > 0 THEN total_value_usd / qty_kg END) AS min_usd, "
                    + "MAX(CASE WHEN qty_kg > 0 AND total_value_usd > 0 THEN total_value_usd / qty_kg END) AS max_usd, "
                    + "SUM(CASE WHEN qty_kg > 0 AND (total_value_inr > 0 OR total_value_usd > 0) THEN 1 ELSE 0 END) AS valid_rate_rows "
                    + "FROM filtered "
                    + "GROUP BY grp "
                    + "ORDER BY total_inr DESC, total_kg DESC "
                    + "LIMIT 100";

            List<Map<String, Object>> groups = new ArrayList<>();
            List<String> groupKeys = new ArrayList<>();
            try (PreparedStatement ps = prepare(conn, groupSql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String grp = rs.getString("grp");
                    groupKeys.add(grp);
                    long rows = rs.getLong("rows");
                    double totalInr = rs.getDouble("total_inr");
                    double totalUsd = rs.getDouble("total_usd");
                    double totalKg = rs.getDouble("total_kg");
                    long validRateRows = rs.getLong("valid_rate_rows");

                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("key", grp);
                    row.put("label", grp);
                    row.put("isWithheld", "buyer".equals(level) && rs.getBoolean("any_withheld"));
                    row.put("rows", rows);
                    row.put("distinctBills", rs.getLong("distinct_bills"));
                    row.put("counterpartyCount", rs.getLong("counterparty_count"));
                    row.put("totalInr", decStr(totalInr));
                    row.put("totalUsd", decStr(totalUsd));
                    row.put("totalKg", round4(totalKg));
                    row.put("quantitiesByUnit", new ArrayList<>());
                    row.put("topProducts", new ArrayList<>());
                    row.put("addresses", new ArrayList<>());
                    row.put("countries", new ArrayList<>());

                    if (validRateRows > 0 && totalKg > 0) {
                        Map<String, Object> rate = new LinkedHashMap<>();
                        rate.put("unit", "KG");
                        rate.put("validRows", validRateRows);
                        rate.put("excludedRows", Math.max(0, rows - validRateRows));
                        rate.put("outlierRows", 0);
                        rate.put("minInr", nullableDouble(rs, "min_inr"));
                        rate.put("maxInr", nullableDouble(rs, "max_inr"));
                        rate.put("weightedAvgInr", totalInr > 0 ? round4(totalInr / totalKg) : null);
                        rate.put("minUsd", nullableDouble(rs, "min_usd"));
                        rate.put("maxUsd", nullableDouble(rs, "max_usd"));
                        rate.put("weightedAvgUsd", totalUsd > 0 ? round4(totalUsd / totalKg) : null);
                        row.put("rateSummary", rate);
                    } else {
                        row.put("rateSummary", null);
                    }
                    groups.add(row);
                }
            }

            if (!groupKeys.isEmpty()) {
                enrichGroupBreakdowns(conn, ctx, groupCol, addrCol, groups);
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("level", level);
            res.put("direction", direction);
            res.put("stats", stats);
            res.put("groups", groups);
            res.put("totalGroups", totalGroups);
            res.put("periods", periods);
            res.put("availableUnits", availableUnits);
            res.put("availableHsCodes", availableHsCodes);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("directory", e);
        }
    }

    // =========================================================================
    // 3. NETWORK
    // =========================================================================

    public Map<String, Object> queryNetwork(Map<String, Object> query) {
        return queryNetwork(query, "companies");
    }

    public Map<String, Object> queryNetwork(Map<String, Object> query, String mode) {
        long t0 = System.nanoTime();
        String safeMode = "states".equalsIgnoreCase(mode) ? "states" : "companies";
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("mode", safeMode);
            empty.put("stats", emptyStats(0));
            empty.put("entities", List.of());
            empty.put("totalEntities", 0);
            return empty;
        }

        String groupCol = "states".equals(safeMode) ? "exporter_state" : "indian_party";
        String role = "states".equals(safeMode) ? "state" : "indian";
        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);
            int totalEntities = queryScalarInt(conn,
                    ctx.cte + "SELECT COUNT(DISTINCT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN')) FROM filtered",
                    ctx.params);

            String sql = ctx.cte
                    + "SELECT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') AS grp, "
                    + "COUNT(*) AS rows, "
                    + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                    + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                    + "COALESCE(SUM(qty_kg), 0) AS total_kg "
                    + "FROM filtered "
                    + "GROUP BY grp "
                    + "ORDER BY total_inr DESC, total_kg DESC "
                    + "LIMIT 100";

            List<Map<String, Object>> entities = new ArrayList<>();
            try (PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String grp = rs.getString("grp");
                    Map<String, Object> ent = new LinkedHashMap<>();
                    ent.put("key", grp);
                    ent.put("label", grp);
                    ent.put("role", role);
                    ent.put("aliases", List.of(grp));
                    ent.put("rows", rs.getLong("rows"));
                    ent.put("totalInr", decStr(rs.getDouble("total_inr")));
                    ent.put("totalUsd", decStr(rs.getDouble("total_usd")));
                    ent.put("totalKg", round4(rs.getDouble("total_kg")));
                    ent.put("quantitiesByUnit", new ArrayList<>());
                    ent.put("countries", new ArrayList<>());
                    ent.put("counterparties", new ArrayList<>());
                    ent.put("topProducts", new ArrayList<>());
                    ent.put("addresses", new ArrayList<>());
                    entities.add(ent);
                }
            }

            if (!entities.isEmpty()) {
                enrichGroupBreakdowns(conn, ctx, groupCol, "exporter_addr", entities);
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("mode", safeMode);
            res.put("stats", stats);
            res.put("entities", entities);
            res.put("totalEntities", totalEntities);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("network", e);
        }
    }

    // =========================================================================
    // 4. EXPLORER
    // =========================================================================

    public Map<String, Object> queryExplorer(Map<String, Object> query) {
        int offset = intVal(query, "offset", 0);
        int limit = intVal(query, "limit", 50);
        String sortField = strVal(query, "sortField", "date");
        boolean sortDesc = boolVal(query, "sortDesc", true);
        return queryExplorer(query, offset, limit, sortField, sortDesc);
    }

    public Map<String, Object> queryExplorer(
            Map<String, Object> query,
            int offset,
            int limit,
            String sortField,
            boolean sortDesc
    ) {
        long t0 = System.nanoTime();
        int safeOffset = Math.max(0, offset);
        int safeLimit = Math.max(1, Math.min(limit, 500));
        String sortCol = FIELD_COLUMN_MAP.getOrDefault(sortField == null ? "date" : sortField, "record_date");
        String dir = sortDesc ? "DESC NULLS LAST" : "ASC NULLS LAST";

        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("rows", List.of());
            empty.put("totalRows", 0);
            empty.put("offset", safeOffset);
            empty.put("limit", safeLimit);
            empty.put("stats", emptyStats(0));
            return empty;
        }

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);
            long totalRows = ((Number) stats.get("totalRows")).longValue();

            String sql = ctx.cte
                    + "SELECT * FROM filtered "
                    + "ORDER BY " + sortCol + " " + dir + ", row_idx ASC "
                    + "LIMIT " + safeLimit + " OFFSET " + safeOffset;

            List<Map<String, Object>> rows = new ArrayList<>();
            try (PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rows.add(mapTradeRow(rs));
                }
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("rows", rows);
            res.put("totalRows", totalRows);
            res.put("offset", safeOffset);
            res.put("limit", safeLimit);
            res.put("stats", stats);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("explorer", e);
        }
    }

    // =========================================================================
    // 5. PIVOT
    // =========================================================================

    public Map<String, Object> queryPivot(Map<String, Object> query) {
        return queryPivot(query, null);
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> queryPivot(Map<String, Object> query, Map<String, Object> specInput) {
        long t0 = System.nanoTime();
        Map<String, Object> spec = new LinkedHashMap<>();
        List<String> rawGroupBy = specInput != null && specInput.get("groupBy") instanceof List<?> l
                ? l.stream().map(String::valueOf).toList()
                : List.of("partnerCountry");
        if (rawGroupBy.isEmpty()) {
            rawGroupBy = List.of("partnerCountry");
        }
        List<String> safeGroupByFields = new ArrayList<>();
        List<String> safeGroupByCols = new ArrayList<>();
        for (String f : rawGroupBy) {
            String col = FIELD_COLUMN_MAP.get(f);
            if (col != null) {
                safeGroupByFields.add(f);
                safeGroupByCols.add(col);
            }
        }
        if (safeGroupByCols.isEmpty()) {
            safeGroupByFields.add("partnerCountry");
            safeGroupByCols.add("partner_country");
        }

        String grain = normalizeGrain(specInput != null ? strVal(specInput, "grain", "month") : "month");
        String sortBy = specInput != null ? strVal(specInput, "sortBy", "totalInr") : "totalInr";
        boolean desc = specInput == null || boolVal(specInput, "desc", true);
        int limit = specInput != null ? Math.max(1, Math.min(intVal(specInput, "limit", 100), 1000)) : 100;

        spec.put("groupBy", safeGroupByFields);
        spec.put("grain", grain);
        spec.put("sortBy", sortBy);
        spec.put("desc", desc);
        spec.put("limit", limit);

        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("spec", spec);
            empty.put("rows", List.of());
            empty.put("totalGroups", 0);
            empty.put("stats", emptyStats(0));
            return empty;
        }

        String sortExpr = switch (sortBy) {
            case "totalKg" -> "total_kg";
            case "totalUsd" -> "total_usd";
            case "rows" -> "rows";
            default -> "total_inr";
        };
        String dir = desc ? "DESC" : "ASC";

        StringBuilder selectKeys = new StringBuilder();
        StringBuilder groupClause = new StringBuilder();
        for (int i = 0; i < safeGroupByCols.size(); i++) {
            if (i > 0) {
                selectKeys.append(", ");
                groupClause.append(", ");
            }
            String expr = "COALESCE(CAST(" + safeGroupByCols.get(i) + " AS VARCHAR), '')";
            selectKeys.append(expr).append(" AS k").append(i);
            groupClause.append("k").append(i);
        }

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);

            String countSql = ctx.cte + "SELECT COUNT(*) FROM (SELECT " + selectKeys + " FROM filtered GROUP BY " + groupClause + ") t";
            int totalGroups = queryScalarInt(conn, countSql, ctx.params);

            String sql = ctx.cte
                    + "SELECT " + selectKeys + ", "
                    + "COUNT(*) AS rows, "
                    + "COALESCE(SUM(qty_kg), 0) AS total_kg, "
                    + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                    + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                    + "MIN(CASE WHEN qty_kg > 0 AND total_value_usd > 0 THEN total_value_usd / qty_kg END) AS min_rate_usd, "
                    + "MAX(CASE WHEN qty_kg > 0 AND total_value_usd > 0 THEN total_value_usd / qty_kg END) AS max_rate_usd "
                    + "FROM filtered "
                    + "GROUP BY " + groupClause + " "
                    + "ORDER BY " + sortExpr + " " + dir + " "
                    + "LIMIT " + limit;

            List<Map<String, Object>> rows = new ArrayList<>();
            try (PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    List<String> keys = new ArrayList<>(safeGroupByCols.size());
                    for (int i = 0; i < safeGroupByCols.size(); i++) {
                        String kv = rs.getString("k" + i);
                        keys.add(kv != null ? kv : "");
                    }
                    double totalKg = rs.getDouble("total_kg");
                    double totalInr = rs.getDouble("total_inr");
                    double totalUsd = rs.getDouble("total_usd");

                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("keys", keys);
                    row.put("rows", rs.getLong("rows"));
                    row.put("totalKg", round4(totalKg));
                    row.put("totalInr", decStr(totalInr));
                    row.put("totalUsd", decStr(totalUsd));
                    row.put("avgRateInr", totalKg > 0 && totalInr > 0 ? round4(totalInr / totalKg) : null);
                    row.put("avgRateUsd", totalKg > 0 && totalUsd > 0 ? round4(totalUsd / totalKg) : null);
                    row.put("minRateUsd", nullableDouble(rs, "min_rate_usd"));
                    row.put("maxRateUsd", nullableDouble(rs, "max_rate_usd"));
                    rows.add(row);
                }
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("spec", spec);
            res.put("rows", rows);
            res.put("totalGroups", totalGroups);
            res.put("stats", stats);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("pivot", e);
        }
    }

    // =========================================================================
    // 6. QUALITY
    // =========================================================================

    public Map<String, Object> queryQuality(Map<String, Object> query) {
        long t0 = System.nanoTime();
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", emptyStats(0));
            empty.put("duplicateRowCount", 0);
            empty.put("duplicateInrImpact", "0");
            empty.put("missingCurrencyRows", 0);
            empty.put("withheldBuyerRows", 0);
            empty.put("unknownStateRows", 0);
            empty.put("sheetWarnings", List.of());
            empty.put("fieldHealth", List.of());
            return empty;
        }

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);
            long totalRows = ((Number) stats.get("totalRows")).longValue();

            String qSql = ctx.cte
                    + "SELECT "
                    + "SUM(CASE WHEN currency IS NULL OR currency = '' THEN 1 ELSE 0 END) AS missing_currency, "
                    + "SUM(CASE WHEN is_withheld_buyer THEN 1 ELSE 0 END) AS withheld_rows, "
                    + "SUM(CASE WHEN exporter_state IS NULL OR exporter_state = '' OR exporter_state = 'State unknown' THEN 1 ELSE 0 END) AS unknown_state "
                    + "FROM filtered";

            long missingCurrency = 0;
            long withheldRows = 0;
            long unknownState = 0;
            try (PreparedStatement ps = prepare(conn, qSql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    missingCurrency = rs.getLong("missing_currency");
                    withheldRows = rs.getLong("withheld_rows");
                    unknownState = rs.getLong("unknown_state");
                }
            }

            String dupSql = ctx.cte
                    + "SELECT COALESCE(SUM(cnt - 1), 0) AS dup_rows, COALESCE(SUM(dup_inr), 0) AS dup_inr FROM ("
                    + "SELECT COUNT(*) AS cnt, SUM(COALESCE(total_value_inr, 0)) - MIN(COALESCE(total_value_inr, 0)) AS dup_inr "
                    + "FROM filtered "
                    + "GROUP BY direction, record_date, bill_no, invoice_no, hs_code, product_desc, exporter_canon, importer_canon, quantity, unit, total_value_inr "
                    + "HAVING COUNT(*) > 1) d";

            long dupRows = 0;
            double dupInr = 0;
            try (PreparedStatement ps = prepare(conn, dupSql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    dupRows = rs.getLong("dup_rows");
                    dupInr = rs.getDouble("dup_inr");
                }
            }

            List<Map<String, Object>> fieldHealth = new ArrayList<>();
            String[][] healthFields = {
                    {"record_date", "Date"},
                    {"hs_code", "HS Code"},
                    {"product_desc", "Product Description"},
                    {"indian_party", "Indian Party"},
                    {"foreign_party", "Foreign Party"},
                    {"partner_country", "Partner Country"},
                    {"exporter_state", "Indian State"},
                    {"indian_port", "Indian Port"},
                    {"currency", "Invoice Currency"},
                    {"bill_no", "Bill No."}
            };
            for (String[] hf : healthFields) {
                String col = hf[0];
                String label = hf[1];
                String fhSql = ctx.cte
                        + "SELECT SUM(CASE WHEN " + col + " IS NOT NULL AND TRIM(CAST(" + col + " AS VARCHAR)) <> '' THEN 1 ELSE 0 END) AS filled, "
                        + "COUNT(DISTINCT NULLIF(TRIM(CAST(" + col + " AS VARCHAR)), '')) AS dist, "
                        + "MAX(NULLIF(TRIM(CAST(" + col + " AS VARCHAR)), '')) AS sample "
                        + "FROM filtered";
                try (PreparedStatement ps = prepare(conn, fhSql, ctx.params);
                     ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        long filled = rs.getLong("filled");
                        Map<String, Object> fh = new LinkedHashMap<>();
                        fh.put("field", col);
                        fh.put("label", label);
                        fh.put("filled", filled);
                        fh.put("blank", Math.max(0, totalRows - filled));
                        fh.put("distinct", rs.getLong("dist"));
                        fh.put("sample", rs.getString("sample") != null ? rs.getString("sample") : "");
                        fieldHealth.add(fh);
                    }
                }
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("stats", stats);
            res.put("duplicateRowCount", dupRows);
            res.put("duplicateInrImpact", decStr(dupInr));
            res.put("missingCurrencyRows", missingCurrency);
            res.put("withheldBuyerRows", withheldRows);
            res.put("unknownStateRows", unknownState);
            res.put("sheetWarnings", List.of());
            res.put("fieldHealth", fieldHealth);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("quality", e);
        }
    }

    // =========================================================================
    // 7. PORTFOLIO
    // =========================================================================

    @SuppressWarnings("unchecked")
    public Map<String, Object> queryPortfolio(Map<String, Object> query, List<Map<String, Object>> catalog) {
        long t0 = System.nanoTime();
        List<Map<String, Object>> activeCatalog = (catalog != null && !catalog.isEmpty())
                ? catalog
                : WorkspaceStateController.defaultPortfolioCatalog();

        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", emptyStats(0));
            empty.put("products", List.of());
            empty.put("crossSell", List.of());
            empty.put("categoryTotals", List.of());
            return empty;
        }

        // Compile aliases sorted most specific first (Intermediate first, then longest alias)
        List<CompiledAlias> compiled = compilePortfolioAliases(activeCatalog);

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);

            Map<String, PortfolioAccum> accums = new LinkedHashMap<>();
            for (Map<String, Object> p : activeCatalog) {
                String id = String.valueOf(p.get("id"));
                accums.put(id, new PortfolioAccum(p));
            }
            Map<String, BuyerCrossSellAccum> buyerMap = new HashMap<>();

            String sql = ctx.cte
                    + "SELECT product_desc, indian_party, foreign_party, is_withheld_buyer, partner_country, "
                    + "qty_kg, total_value_inr, total_value_usd "
                    + "FROM filtered";

            try (PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String desc = rs.getString("product_desc");
                    Map<String, Object> matched = matchPortfolioProduct(desc, compiled);
                    if (matched == null) {
                        continue;
                    }
                    String pid = String.valueOf(matched.get("id"));
                    PortfolioAccum acc = accums.get(pid);
                    if (acc == null) {
                        continue;
                    }

                    String indianParty = safeStr(rs.getString("indian_party"));
                    String foreignParty = safeStr(rs.getString("foreign_party"));
                    boolean withheld = rs.getBoolean("is_withheld_buyer");
                    String country = safeStr(rs.getString("partner_country"));
                    double kg = rs.getObject("qty_kg") != null ? rs.getDouble("qty_kg") : 0.0;
                    double inr = rs.getObject("total_value_inr") != null ? rs.getDouble("total_value_inr") : 0.0;
                    double usd = rs.getObject("total_value_usd") != null ? rs.getDouble("total_value_usd") : 0.0;
                    boolean isSarv = CanonicalSchema.isSarvParty(indianParty);

                    acc.totalRows++;
                    acc.marketKg += kg;
                    acc.marketInr += inr;
                    acc.marketUsd += usd;
                    if (isSarv) {
                        acc.sarvRows++;
                        acc.sarvKg += kg;
                        acc.sarvInr += inr;
                        acc.sarvUsd += usd;
                    }
                    if (!withheld && !foreignParty.isEmpty()) {
                        acc.buyers.add(foreignParty);
                    }
                    if (!indianParty.isEmpty()) {
                        acc.exporters.add(indianParty);
                        acc.exporterStats.computeIfAbsent(indianParty, k -> new double[2]);
                        acc.exporterStats.get(indianParty)[0] += kg;
                        acc.exporterStats.get(indianParty)[1] += inr;
                    }
                    if (!country.isEmpty()) {
                        acc.countries.add(country);
                        acc.countryStats.computeIfAbsent(country, k -> new double[2]);
                        acc.countryStats.get(country)[0] += kg;
                        acc.countryStats.get(country)[1] += inr;
                    }

                    if (!withheld && !foreignParty.isEmpty()) {
                        String bKey = foreignParty + "||" + country;
                        BuyerCrossSellAccum ba = buyerMap.computeIfAbsent(bKey, k -> new BuyerCrossSellAccum(foreignParty, country));
                        ba.totalKg += kg;
                        ba.totalInr += inr;
                        ba.totalUsd += usd;
                        if (isSarv) {
                            ba.buysFromSarv = true;
                        }
                        ba.addProduct(pid, String.valueOf(matched.get("name")), String.valueOf(matched.get("category")), kg, isSarv);
                    }
                }
            }

            List<Map<String, Object>> productMetrics = new ArrayList<>();
            Map<String, CategoryAccum> catMap = new LinkedHashMap<>();

            for (PortfolioAccum acc : accums.values()) {
                String cat = String.valueOf(acc.product.getOrDefault("category", "Other"));
                CategoryAccum ca = catMap.computeIfAbsent(cat, CategoryAccum::new);
                ca.totalProducts++;
                if (acc.totalRows > 0) {
                    ca.activeProducts++;
                }
                ca.marketKg += acc.marketKg;
                ca.sarvKg += acc.sarvKg;
                ca.marketInr += acc.marketInr;

                Map<String, Object> pm = new LinkedHashMap<>();
                pm.put("product", acc.product);
                pm.put("totalRows", acc.totalRows);
                pm.put("marketQtyKg", round4(acc.marketKg));
                pm.put("marketInr", decStr(acc.marketInr));
                pm.put("marketUsd", decStr(acc.marketUsd));
                pm.put("sarvRows", acc.sarvRows);
                pm.put("sarvQtyKg", round4(acc.sarvKg));
                pm.put("sarvInr", decStr(acc.sarvInr));
                pm.put("sarvUsd", decStr(acc.sarvUsd));
                pm.put("sarvSharePct", acc.marketKg > 0 ? round4((acc.sarvKg / acc.marketKg) * 100.0) : null);
                pm.put("avgRateInr", acc.marketKg > 0 && acc.marketInr > 0 ? round4(acc.marketInr / acc.marketKg) : null);
                pm.put("avgRateUsd", acc.marketKg > 0 && acc.marketUsd > 0 ? round4(acc.marketUsd / acc.marketKg) : null);
                pm.put("outlierRows", 0);
                pm.put("distinctBuyers", acc.buyers.size());
                pm.put("distinctExporters", acc.exporters.size());
                pm.put("distinctCountries", acc.countries.size());
                pm.put("topCountries", topEntries(acc.countryStats, 5, false));
                pm.put("topExporters", topEntries(acc.exporterStats, 5, true));
                productMetrics.add(pm);
            }

            List<Map<String, Object>> crossSell = buyerMap.values().stream()
                    .sorted(Comparator.comparingDouble((BuyerCrossSellAccum b) -> b.totalInr).reversed())
                    .limit(40)
                    .map(b -> b.toMap(activeCatalog))
                    .toList();

            List<Map<String, Object>> categoryTotals = catMap.values().stream()
                    .map(ca -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("category", ca.category);
                        m.put("marketQtyKg", round4(ca.marketKg));
                        m.put("sarvQtyKg", round4(ca.sarvKg));
                        m.put("marketInr", decStr(ca.marketInr));
                        m.put("activeProducts", ca.activeProducts);
                        m.put("totalProducts", ca.totalProducts);
                        return m;
                    })
                    .toList();

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("stats", stats);
            res.put("products", productMetrics);
            res.put("crossSell", crossSell);
            res.put("categoryTotals", categoryTotals);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("portfolio", e);
        }
    }

    // =========================================================================
    // 8. COMPETITORS
    // =========================================================================

    public Map<String, Object> queryCompetitors(Map<String, Object> query, List<String> competitorNames) {
        long t0 = System.nanoTime();
        List<String> targets = (competitorNames != null && !competitorNames.isEmpty())
                ? competitorNames.stream().map(s -> s.trim().toUpperCase(Locale.ROOT)).toList()
                : DEFAULT_BENCHMARK_COMPETITORS;

        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        if (workbooks.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", emptyStats(0));
            empty.put("competitors", List.of());
            empty.put("countryGaps", List.of());
            empty.put("flowNodes", List.of());
            empty.put("flowLinks", List.of());
            return empty;
        }

        SqlContext ctx = buildFilteredCte(workbooks, query);
        try (Connection conn = openDuckDb()) {
            Map<String, Object> stats = computeStats(conn, ctx, t0);

            Map<String, CompetitorAccum> compMap = new LinkedHashMap<>();
            for (String t : targets) {
                compMap.put(t, new CompetitorAccum(t));
            }

            Map<String, double[]> countrySarvVsComp = new HashMap<>();
            Map<String, Map<String, Double>> countryCompKg = new HashMap<>();
            Map<String, Map<String, Double>> countryProdKg = new HashMap<>();

            String sql = ctx.cte
                    + "SELECT indian_party, foreign_party, is_withheld_buyer, partner_country, "
                    + "product_desc, hs_code, bill_no, ym, qty_kg, total_value_inr, total_value_usd "
                    + "FROM filtered";

            try (PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String indianParty = safeStr(rs.getString("indian_party"));
                    String group = CanonicalSchema.getCompetitorGroup(indianParty).toUpperCase(Locale.ROOT);
                    CompetitorAccum acc = compMap.get(group);
                    if (acc == null) {
                        continue;
                    }

                    String country = safeStr(rs.getString("partner_country"));
                    String foreignParty = safeStr(rs.getString("foreign_party"));
                    boolean withheld = rs.getBoolean("is_withheld_buyer");
                    String product = safeStr(rs.getString("product_desc"));
                    String hsCode = safeStr(rs.getString("hs_code"));
                    String billNo = safeStr(rs.getString("bill_no"));
                    String ym = safeStr(rs.getString("ym"));
                    double kg = rs.getObject("qty_kg") != null ? rs.getDouble("qty_kg") : 0.0;
                    double inr = rs.getObject("total_value_inr") != null ? rs.getDouble("total_value_inr") : 0.0;
                    double usd = rs.getObject("total_value_usd") != null ? rs.getDouble("total_value_usd") : 0.0;

                    acc.rows++;
                    if (!billNo.isEmpty()) acc.bills.add(billNo);
                    acc.totalKg += kg;
                    acc.totalInr += inr;
                    acc.totalUsd += usd;
                    if (kg > 0 && usd > 0) {
                        double rUsd = usd / kg;
                        acc.minRateUsd = acc.minRateUsd == null ? rUsd : Math.min(acc.minRateUsd, rUsd);
                        acc.maxRateUsd = acc.maxRateUsd == null ? rUsd : Math.max(acc.maxRateUsd, rUsd);
                    }
                    if (!country.isEmpty()) {
                        acc.countries.add(country);
                        acc.countryKg.merge(country, kg, Double::sum);
                        acc.countryInr.merge(country, inr, Double::sum);

                        double[] pair = countrySarvVsComp.computeIfAbsent(country, k -> new double[2]);
                        if (acc.isSarv) {
                            pair[0] += kg;
                        } else {
                            pair[1] += kg;
                            countryCompKg.computeIfAbsent(country, k -> new HashMap<>()).merge(group, kg, Double::sum);
                            if (!product.isEmpty()) {
                                countryProdKg.computeIfAbsent(country, k -> new HashMap<>()).merge(product, kg, Double::sum);
                            }
                        }
                    }
                    if (!withheld && !foreignParty.isEmpty()) {
                        acc.buyers.add(foreignParty);
                    }
                    if (!product.isEmpty()) {
                        acc.addProduct(product, hsCode, kg, inr, usd);
                    }
                    if (!ym.isEmpty()) {
                        double[] m = acc.monthly.computeIfAbsent(ym, k -> new double[2]);
                        m[0] += kg;
                        m[1] += inr;
                    }
                }
            }

            List<Map<String, Object>> competitors = compMap.values().stream()
                    .map(CompetitorAccum::toMap)
                    .toList();

            List<Map<String, Object>> countryGaps = countrySarvVsComp.entrySet().stream()
                    .filter(e -> e.getValue()[1] > e.getValue()[0])
                    .sorted((a, b) -> Double.compare(b.getValue()[1] - b.getValue()[0], a.getValue()[1] - a.getValue()[0]))
                    .limit(15)
                    .map(e -> {
                        String c = e.getKey();
                        String topComp = countryCompKg.getOrDefault(c, Map.of()).entrySet().stream()
                                .max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("");
                        String topProd = countryProdKg.getOrDefault(c, Map.of()).entrySet().stream()
                                .max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("");
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("country", c);
                        m.put("sarvQtyKg", round4(e.getValue()[0]));
                        m.put("competitorQtyKg", round4(e.getValue()[1]));
                        m.put("topCompetitor", topComp);
                        m.put("topProduct", topProd);
                        return m;
                    })
                    .toList();

            // Build Sankey flow nodes & links (competitor -> top countries)
            List<Map<String, Object>> flowNodes = new ArrayList<>();
            List<Map<String, Object>> flowLinks = new ArrayList<>();
            Set<String> countryNodes = new LinkedHashSet<>();
            for (CompetitorAccum acc : compMap.values()) {
                if (acc.rows == 0) continue;
                flowNodes.add(Map.of("name", acc.canonicalName, "depth", 0));
                acc.countryKg.entrySet().stream()
                        .sorted(Map.Entry.<String, Double>comparingByValue().reversed())
                        .limit(5)
                        .forEach(e -> {
                            countryNodes.add(e.getKey());
                            Map<String, Object> link = new LinkedHashMap<>();
                            link.put("source", acc.canonicalName);
                            link.put("target", e.getKey());
                            link.put("value", round4(e.getValue()));
                            link.put("totalInr", round4(acc.countryInr.getOrDefault(e.getKey(), 0.0)));
                            flowLinks.add(link);
                        });
            }
            for (String cn : countryNodes) {
                flowNodes.add(Map.of("name", cn, "depth", 1));
            }

            stats.put("queryMs", elapsedMs(t0));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("stats", stats);
            res.put("competitors", competitors);
            res.put("countryGaps", countryGaps);
            res.put("flowNodes", flowNodes);
            res.put("flowLinks", flowLinks);
            return res;
        } catch (SQLException e) {
            throw wrapSqlError("competitors", e);
        }
    }

    // =========================================================================
    // 9. ROW DETAIL
    // =========================================================================

    public Map<String, Object> queryRowDetail(String workbookId, int rowIdx) {
        WorkbookRecord wb = workbookRepository.findById(workbookId)
                .orElseThrow(() -> AtlasException.notFound("Workbook not found: " + workbookId));
        if (wb.parquetPath() == null || !Files.exists(Path.of(wb.parquetPath()))) {
            throw AtlasException.notFound("Parquet data file missing for workbook: " + workbookId);
        }

        SqlContext ctx = buildFilteredCte(List.of(wb), Map.of());
        String sql = ctx.cte + "SELECT * FROM filtered WHERE row_idx = ? LIMIT 1";
        List<Object> params = new ArrayList<>(ctx.params);
        params.add(rowIdx);

        try (Connection conn = openDuckDb();
             PreparedStatement ps = prepare(conn, sql, params);
             ResultSet rs = ps.executeQuery()) {
            if (rs.next()) {
                return mapTradeRow(rs);
            }
            throw AtlasException.notFound("Trade row " + rowIdx + " not found in workbook " + workbookId);
        } catch (SQLException e) {
            throw wrapSqlError("rowDetail", e);
        }
    }

    // =========================================================================
    // 10. EXPORTS (CSV & XLSX with Formula Injection Protection)
    // =========================================================================

    public void exportCsv(Map<String, Object> query, OutputStream out) {
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        String[] headers = {
                "Date", "Direction", "Chapter", "Bill No", "HS Code", "Product Description",
                "Material Class", "Indian Party", "Indian State", "Foreign Party", "Partner Country",
                "Region", "Indian Port", "Foreign Port", "Mode", "Quantity", "Unit", "Qty (KG)",
                "Currency", "Total Value FC", "Total Value USD", "Total Value INR", "Invoice No"
        };

        try (BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8))) {
            writer.write(String.join(",", headers));
            writer.write('\n');

            if (workbooks.isEmpty()) {
                writer.flush();
                return;
            }

            SqlContext ctx = buildFilteredCte(workbooks, query);
            String sql = ctx.cte + "SELECT record_date, direction, chapter, bill_no, hs_code, product_desc, "
                    + "material_class, indian_party, exporter_state, foreign_party, partner_country, "
                    + "region, indian_port, foreign_port, mode, quantity, unit, qty_kg, "
                    + "currency, total_value_fc, total_value_usd, total_value_inr, invoice_no "
                    + "FROM filtered ORDER BY record_date DESC, row_idx ASC LIMIT 100000";

            try (Connection conn = openDuckDb();
                 PreparedStatement ps = prepare(conn, sql, ctx.params);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    StringBuilder sb = new StringBuilder(256);
                    for (int i = 1; i <= headers.length; i++) {
                        if (i > 1) sb.append(',');
                        Object val = rs.getObject(i);
                        sb.append(csvEscapeSafe(val == null ? "" : String.valueOf(val)));
                    }
                    sb.append('\n');
                    writer.write(sb.toString());
                }
            }
            writer.flush();
        } catch (Exception e) {
            throw AtlasException.badRequest("Failed to export CSV: " + e.getMessage());
        }
    }

    public void exportXlsx(Map<String, Object> query, OutputStream out) {
        List<WorkbookRecord> workbooks = resolveWorkbooks(query);
        String[] headers = {
                "Date", "Direction", "Chapter", "Bill No", "HS Code", "Product Description",
                "Material Class", "Indian Party", "Indian State", "Foreign Party", "Partner Country",
                "Quantity", "Unit", "Qty (KG)", "Currency", "Total Value USD", "Total Value INR"
        };

        try (Workbook wb = new Workbook(out, "Atlas Platform V4", "4.0")) {
            Worksheet ws = wb.newWorksheet("Trade Export");
            for (int c = 0; c < headers.length; c++) {
                ws.value(0, c, headers[c]);
            }

            if (!workbooks.isEmpty()) {
                SqlContext ctx = buildFilteredCte(workbooks, query);
                String sql = ctx.cte + "SELECT record_date, direction, chapter, bill_no, hs_code, product_desc, "
                        + "material_class, indian_party, exporter_state, foreign_party, partner_country, "
                        + "quantity, unit, qty_kg, currency, total_value_usd, total_value_inr "
                        + "FROM filtered ORDER BY record_date DESC, row_idx ASC LIMIT 50000";

                try (Connection conn = openDuckDb();
                     PreparedStatement ps = prepare(conn, sql, ctx.params);
                     ResultSet rs = ps.executeQuery()) {
                    int rowNum = 1;
                    while (rs.next()) {
                        ws.value(rowNum, 0, sanitizeFormulaCell(rs.getString(1)));
                        ws.value(rowNum, 1, sanitizeFormulaCell(rs.getString(2)));
                        ws.value(rowNum, 2, sanitizeFormulaCell(rs.getString(3)));
                        ws.value(rowNum, 3, sanitizeFormulaCell(rs.getString(4)));
                        ws.value(rowNum, 4, sanitizeFormulaCell(rs.getString(5)));
                        ws.value(rowNum, 5, sanitizeFormulaCell(rs.getString(6)));
                        ws.value(rowNum, 6, sanitizeFormulaCell(rs.getString(7)));
                        ws.value(rowNum, 7, sanitizeFormulaCell(rs.getString(8)));
                        ws.value(rowNum, 8, sanitizeFormulaCell(rs.getString(9)));
                        ws.value(rowNum, 9, sanitizeFormulaCell(rs.getString(10)));
                        ws.value(rowNum, 10, sanitizeFormulaCell(rs.getString(11)));
                        writeNullableNum(ws, rowNum, 11, rs.getObject(12));
                        ws.value(rowNum, 12, sanitizeFormulaCell(rs.getString(13)));
                        writeNullableNum(ws, rowNum, 13, rs.getObject(14));
                        ws.value(rowNum, 14, sanitizeFormulaCell(rs.getString(15)));
                        writeNullableNum(ws, rowNum, 15, rs.getObject(16));
                        writeNullableNum(ws, rowNum, 16, rs.getObject(17));
                        rowNum++;
                    }
                }
            }
            wb.finish();
        } catch (Exception e) {
            throw AtlasException.badRequest("Failed to export XLSX: " + e.getMessage());
        }
    }

    // =========================================================================
    // INTERNAL SQL & AGGREGATION HELPERS
    // =========================================================================

    private Connection openDuckDb() throws SQLException {
        return DriverManager.getConnection("jdbc:duckdb:");
    }

    private List<WorkbookRecord> resolveWorkbooks(Map<String, Object> query) {
        List<WorkbookRecord> active = workbookRepository.findActive();
        if (active.isEmpty()) {
            return List.of();
        }
        Set<String> requestedIds = extractStringSet(query, "activeSheetIds");
        List<WorkbookRecord> matched = new ArrayList<>();
        for (WorkbookRecord wb : active) {
            if (wb.parquetPath() == null || !Files.exists(Path.of(wb.parquetPath()))) {
                continue;
            }
            if (requestedIds.isEmpty() || requestedIds.contains(wb.id())) {
                matched.add(wb);
            }
        }
        // If activeSheetIds contained stale/unmatched IDs from client localStorage, fall back to all active workbooks
        if (matched.isEmpty() && !requestedIds.isEmpty()) {
            for (WorkbookRecord wb : active) {
                if (wb.parquetPath() != null && Files.exists(Path.of(wb.parquetPath()))) {
                    matched.add(wb);
                }
            }
        }
        return matched;
    }

    @SuppressWarnings("unchecked")
    private SqlContext buildFilteredCte(List<WorkbookRecord> workbooks, Map<String, Object> query) {
        StringBuilder parquetList = new StringBuilder("[");
        for (int i = 0; i < workbooks.size(); i++) {
            if (i > 0) parquetList.append(", ");
            String p = Path.of(workbooks.get(i).parquetPath()).toAbsolutePath().normalize().toString().replace("'", "''");
            parquetList.append('\'').append(p).append('\'');
        }
        parquetList.append(']');

        boolean excludeDups = boolVal(query, "excludeDuplicates", false);

        StringBuilder cte = new StringBuilder();
        cte.append("WITH raw_data AS (SELECT * FROM read_parquet(").append(parquetList).append(", union_by_name=true)), ");
        cte.append("base AS (SELECT *, ")
                .append("CASE WHEN direction = 'EXPORT' THEN exporter_canon ELSE importer_canon END AS indian_party, ")
                .append("CASE WHEN direction = 'EXPORT' THEN CASE WHEN is_withheld_buyer THEN 'TO THE ORDER (WITHHELD)' ELSE importer_canon END ELSE exporter_canon END AS foreign_party, ")
                .append("CASE WHEN length(hs_code) >= 4 THEN substr(hs_code, 1, 4) ELSE hs_code END AS hs4, ")
                .append("CASE WHEN length(record_date) >= 4 THEN try_cast(substr(record_date, 1, 4) AS INTEGER) ELSE NULL END AS yr ")
                .append("FROM raw_data");
        if (excludeDups) {
            cte.append(" QUALIFY ROW_NUMBER() OVER (PARTITION BY direction, record_date, bill_no, invoice_no, hs_code, product_desc, exporter_canon, importer_canon, quantity, unit, total_value_inr ORDER BY workbook_id, row_idx) = 1");
        }
        cte.append("), ");

        List<String> clauses = new ArrayList<>();
        List<Object> params = new ArrayList<>();

        if (query != null) {
            String direction = strVal(query, "direction", "ALL");
            if (!direction.isBlank() && !"ALL".equalsIgnoreCase(direction)) {
                clauses.add("UPPER(direction) = UPPER(?)");
                params.add(direction.trim());
            }

            String chapter = strVal(query, "chapter", "ALL");
            if (!chapter.isBlank() && !"ALL".equalsIgnoreCase(chapter)) {
                clauses.add("UPPER(chapter) = UPPER(?)");
                params.add(chapter.trim());
            }

            String matClass = strVal(query, "materialClass", "ALL");
            if (!matClass.isBlank() && !"ALL".equalsIgnoreCase(matClass)) {
                clauses.add("UPPER(material_class) = UPPER(?)");
                params.add(matClass.trim());
            }

            String dateStart = strVal(query, "dateStart", "");
            if (!dateStart.isBlank()) {
                clauses.add("record_date >= ?");
                params.add(dateStart.trim());
            }

            String dateEnd = strVal(query, "dateEnd", "");
            if (!dateEnd.isBlank()) {
                clauses.add("record_date <= ?");
                params.add(dateEnd.trim());
            }

            String countryFilter = strVal(query, "countryFilter", "");
            if (!countryFilter.isBlank()) {
                clauses.add("UPPER(partner_country) = UPPER(?)");
                params.add(countryFilter.trim());
            }

            String buyerFilter = strVal(query, "buyerFilter", "");
            if (!buyerFilter.isBlank()) {
                clauses.add("UPPER(foreign_party) = UPPER(?)");
                params.add(buyerFilter.trim());
            }

            String supplierFilter = strVal(query, "supplierFilter", "");
            if (!supplierFilter.isBlank()) {
                clauses.add("UPPER(indian_party) = UPPER(?)");
                params.add(supplierFilter.trim());
            }

            String stateFilter = strVal(query, "stateFilter", "");
            if (!stateFilter.isBlank()) {
                clauses.add("UPPER(exporter_state) = UPPER(?)");
                params.add(stateFilter.trim());
            }

            String unitFilter = strVal(query, "unitFilter", "");
            if (!unitFilter.isBlank()) {
                clauses.add("UPPER(unit) = UPPER(?)");
                params.add(unitFilter.trim());
            }

            String hsFilter = strVal(query, "hsFilter", "");
            if (!hsFilter.isBlank()) {
                clauses.add("hs_code LIKE ?");
                params.add(hsFilter.trim() + "%");
            }

            String productFilter = strVal(query, "productFilter", "");
            if (!productFilter.isBlank()) {
                clauses.add("UPPER(product_desc) LIKE ?");
                params.add("%" + productFilter.trim().toUpperCase(Locale.ROOT) + "%");
            }

            String q = strVal(query, "q", "");
            if (!q.isBlank()) {
                String scope = strVal(query, "searchScope", "all");
                String searchMode = strVal(query, "searchMode", "smart");
                appendSearchClause(q.trim(), scope, searchMode, clauses, params);
            }

            Object filtersObj = query.get("filters");
            if (filtersObj instanceof List<?> filterList && !filterList.isEmpty()) {
                String logic = "OR".equalsIgnoreCase(strVal(query, "filterLogic", "AND")) ? " OR " : " AND ";
                List<String> fClauses = new ArrayList<>();
                for (Object item : filterList) {
                    if (item instanceof Map<?, ?> fm) {
                        appendFilterCondition((Map<String, Object>) fm, fClauses, params);
                    }
                }
                if (!fClauses.isEmpty()) {
                    clauses.add("(" + String.join(logic, fClauses) + ")");
                }
            }
        }

        cte.append("filtered AS (SELECT * FROM base");
        if (!clauses.isEmpty()) {
            cte.append(" WHERE ").append(String.join(" AND ", clauses));
        }
        cte.append(") ");

        return new SqlContext(cte.toString(), params);
    }

    private void appendSearchClause(
            String q,
            String scope,
            String searchMode,
            List<String> clauses,
            List<Object> params
    ) {
        String targetExpr = switch (scope == null ? "all" : scope) {
            case "productDesc" -> "COALESCE(product_desc, '')";
            case "indianParty" -> "COALESCE(indian_party, '')";
            case "foreignParty" -> "COALESCE(foreign_party, '')";
            case "partnerCountry" -> "COALESCE(partner_country, '')";
            case "hsCode" -> "COALESCE(hs_code, '')";
            case "billNo" -> "COALESCE(bill_no, '')";
            default -> "CONCAT_WS(' ', COALESCE(product_desc, ''), COALESCE(indian_party, ''), COALESCE(foreign_party, ''), COALESCE(partner_country, ''), COALESCE(hs_code, ''), COALESCE(bill_no, ''), COALESCE(exporter_state, ''))";
        };

        String mode = searchMode == null ? "smart" : searchMode.toLowerCase(Locale.ROOT);
        if ("exact".equals(mode)) {
            clauses.add("UPPER(" + targetExpr + ") = UPPER(?)");
            params.add(q);
        } else if ("phrase".equals(mode)) {
            clauses.add(targetExpr + " ILIKE ?");
            params.add("%" + q + "%");
        } else if ("regex".equals(mode)) {
            clauses.add("regexp_matches(" + targetExpr + ", ?, 'i')");
            params.add(q);
        } else {
            String[] tokens = q.split("\\s+");
            List<String> tokenClauses = new ArrayList<>();
            for (String tok : tokens) {
                if (tok.isBlank()) continue;
                tokenClauses.add(targetExpr + " ILIKE ?");
                params.add("%" + tok + "%");
            }
            if (!tokenClauses.isEmpty()) {
                String joiner = "any".equals(mode) ? " OR " : " AND ";
                clauses.add("(" + String.join(joiner, tokenClauses) + ")");
            }
        }
    }

    private void appendFilterCondition(Map<String, Object> cond, List<String> outClauses, List<Object> params) {
        String field = strVal(cond, "field", "");
        String op = strVal(cond, "op", "");
        String val = strVal(cond, "value", "");
        String col = FIELD_COLUMN_MAP.get(field);
        if (col == null) {
            return;
        }
        boolean isNum = NUMERIC_COLUMNS.contains(col);
        switch (op) {
            case "is_blank" -> outClauses.add("(" + col + " IS NULL OR TRIM(CAST(" + col + " AS VARCHAR)) = '')");
            case "not_blank" -> outClauses.add("(" + col + " IS NOT NULL AND TRIM(CAST(" + col + " AS VARCHAR)) <> '')");
            case "contains" -> {
                outClauses.add("CAST(" + col + " AS VARCHAR) ILIKE ?");
                params.add("%" + val + "%");
            }
            case "equals" -> {
                if (isNum) {
                    Double num = CanonicalSchema.cleanNum(val);
                    if (num != null) {
                        outClauses.add(col + " = ?");
                        params.add(num);
                    }
                } else {
                    outClauses.add("UPPER(CAST(" + col + " AS VARCHAR)) = UPPER(?)");
                    params.add(val);
                }
            }
            case "not_equals" -> {
                if (isNum) {
                    Double num = CanonicalSchema.cleanNum(val);
                    if (num != null) {
                        outClauses.add("(" + col + " IS NULL OR " + col + " <> ?)");
                        params.add(num);
                    }
                } else {
                    outClauses.add("UPPER(COALESCE(CAST(" + col + " AS VARCHAR), '')) <> UPPER(?)");
                    params.add(val);
                }
            }
            case "gt", "gte", "lt", "lte" -> {
                String sym = switch (op) {
                    case "gt" -> ">";
                    case "gte" -> ">=";
                    case "lt" -> "<";
                    default -> "<=";
                };
                if (isNum) {
                    Double num = CanonicalSchema.cleanNum(val);
                    if (num != null) {
                        outClauses.add(col + " " + sym + " ?");
                        params.add(num);
                    }
                } else {
                    outClauses.add("CAST(" + col + " AS VARCHAR) " + sym + " ?");
                    params.add(val);
                }
            }
            default -> {
                // Ignore unknown operator
            }
        }
    }

    private Map<String, Object> computeStats(Connection conn, SqlContext ctx, long t0) throws SQLException {
        String sql = ctx.cte
                + "SELECT COUNT(*) AS total_rows, "
                + "COUNT(DISTINCT NULLIF(bill_no, '')) AS distinct_bills, "
                + "COUNT(DISTINCT NULLIF(indian_party, '')) AS distinct_indian, "
                + "COUNT(DISTINCT NULLIF(foreign_party, '')) AS distinct_foreign, "
                + "COUNT(DISTINCT NULLIF(partner_country, '')) AS distinct_countries, "
                + "SUM(CASE WHEN is_withheld_buyer THEN 1 ELSE 0 END) AS withheld_rows, "
                + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                + "COALESCE(SUM(qty_kg), 0) AS total_kg, "
                + "COALESCE(SUM(CASE WHEN material_class = 'API' THEN qty_kg ELSE 0 END), 0) AS api_kg, "
                + "COALESCE(SUM(CASE WHEN material_class = 'INTERMEDIATE' THEN qty_kg ELSE 0 END), 0) AS int_kg "
                + "FROM filtered";

        Map<String, Object> stats = emptyStats(elapsedMs(t0));
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            if (rs.next()) {
                stats.put("totalRows", rs.getLong("total_rows"));
                stats.put("distinctBills", rs.getLong("distinct_bills"));
                stats.put("distinctIndianParties", rs.getLong("distinct_indian"));
                stats.put("distinctForeignParties", rs.getLong("distinct_foreign"));
                stats.put("distinctCountries", rs.getLong("distinct_countries"));
                stats.put("withheldRows", rs.getLong("withheld_rows"));
                stats.put("totalInr", decStr(rs.getDouble("total_inr")));
                stats.put("totalUsd", decStr(rs.getDouble("total_usd")));
                stats.put("totalKg", round4(rs.getDouble("total_kg")));
                stats.put("apiKg", round4(rs.getDouble("api_kg")));
                stats.put("intermediateKg", round4(rs.getDouble("int_kg")));
            }
        }

        String unitSql = ctx.cte
                + "SELECT COALESCE(NULLIF(unit, ''), 'UNKNOWN') AS u, COALESCE(SUM(quantity), 0) AS q, COUNT(*) AS rows "
                + "FROM filtered GROUP BY u ORDER BY rows DESC LIMIT 20";
        List<Map<String, Object>> byUnit = new ArrayList<>();
        try (PreparedStatement ps = prepare(conn, unitSql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> u = new LinkedHashMap<>();
                u.put("unit", rs.getString("u"));
                u.put("quantity", round4(rs.getDouble("q")));
                u.put("rows", rs.getLong("rows"));
                byUnit.add(u);
            }
        }
        stats.put("quantitiesByUnit", byUnit);
        return stats;
    }

    private List<Map<String, Object>> computeTimeline(Connection conn, SqlContext ctx, String grain) throws SQLException {
        String periodExpr = switch (grain) {
            case "day" -> "NULLIF(record_date, '')";
            case "year" -> "CASE WHEN length(record_date) >= 4 THEN substr(record_date, 1, 4) ELSE NULL END";
            case "quarter" -> "CASE WHEN length(record_date) >= 7 THEN substr(record_date, 1, 4) || '-Q' || CAST(((try_cast(substr(record_date, 6, 2) AS INTEGER) - 1) / 3) + 1 AS VARCHAR) ELSE NULL END";
            case "fy" -> "CASE WHEN length(record_date) >= 7 THEN 'FY' || CAST(CASE WHEN try_cast(substr(record_date, 6, 2) AS INTEGER) >= 4 THEN try_cast(substr(record_date, 1, 4) AS INTEGER) + 1 ELSE try_cast(substr(record_date, 1, 4) AS INTEGER) END AS VARCHAR) ELSE NULL END";
            default -> "NULLIF(ym, '')";
        };

        String sql = ctx.cte
                + "SELECT " + periodExpr + " AS period, COUNT(*) AS rows, "
                + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                + "COALESCE(SUM(qty_kg), 0) AS total_kg "
                + "FROM filtered "
                + "WHERE " + periodExpr + " IS NOT NULL "
                + "GROUP BY period ORDER BY period ASC";

        List<Map<String, Object>> out = new ArrayList<>();
        Double prevInr = null;
        Double prevKg = null;
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                String p = rs.getString("period");
                double inr = rs.getDouble("total_inr");
                double usd = rs.getDouble("total_usd");
                double kg = rs.getDouble("total_kg");

                Map<String, Object> bucket = new LinkedHashMap<>();
                bucket.put("period", p);
                bucket.put("label", p);
                bucket.put("rows", rs.getLong("rows"));
                bucket.put("totalInr", decStr(inr));
                bucket.put("totalUsd", decStr(usd));
                bucket.put("totalKg", round4(kg));
                bucket.put("avgRateInr", kg > 0 && inr > 0 ? round4(inr / kg) : null);
                bucket.put("avgRateUsd", kg > 0 && usd > 0 ? round4(usd / kg) : null);
                bucket.put("deltaPctInr", prevInr != null && prevInr > 0 ? round4(((inr - prevInr) / prevInr) * 100.0) : null);
                bucket.put("deltaPctKg", prevKg != null && prevKg > 0 ? round4(((kg - prevKg) / prevKg) * 100.0) : null);
                out.add(bucket);
                prevInr = inr;
                prevKg = kg;
            }
        }
        return out;
    }

    private List<Map<String, Object>> computeNamedAgg(Connection conn, SqlContext ctx, String col, int limit) throws SQLException {
        String sql = ctx.cte
                + "SELECT COALESCE(NULLIF(" + col + ", ''), 'UNKNOWN') AS name, "
                + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                + "COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                + "COALESCE(SUM(qty_kg), 0) AS total_kg, "
                + "COUNT(*) AS rows "
                + "FROM filtered GROUP BY name ORDER BY total_inr DESC, total_kg DESC LIMIT " + limit;

        List<Map<String, Object>> out = new ArrayList<>();
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", rs.getString("name"));
                m.put("totalInr", round4(rs.getDouble("total_inr")));
                m.put("totalUsd", round4(rs.getDouble("total_usd")));
                m.put("totalKg", round4(rs.getDouble("total_kg")));
                m.put("rows", rs.getLong("rows"));
                out.add(m);
            }
        }
        return out;
    }

    private List<Map<String, Object>> computeTopProducts(Connection conn, SqlContext ctx, int limit) throws SQLException {
        String sql = ctx.cte
                + "SELECT COALESCE(NULLIF(product_desc, ''), 'UNKNOWN') AS product, "
                + "COALESCE(MAX(NULLIF(hs_code, '')), '') AS hs_code, "
                + "COUNT(*) AS rows, "
                + "COALESCE(SUM(qty_kg), 0) AS qty_kg, "
                + "COALESCE(SUM(total_value_inr), 0) AS total_inr, "
                + "COALESCE(SUM(total_value_usd), 0) AS total_usd "
                + "FROM filtered GROUP BY product ORDER BY total_inr DESC, qty_kg DESC LIMIT " + limit;

        List<Map<String, Object>> out = new ArrayList<>();
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                double kg = rs.getDouble("qty_kg");
                double inr = rs.getDouble("total_inr");
                double usd = rs.getDouble("total_usd");
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("product", rs.getString("product"));
                m.put("hsCode", rs.getString("hs_code"));
                m.put("rows", rs.getLong("rows"));
                m.put("qtyKg", round4(kg));
                m.put("totalInr", decStr(inr));
                m.put("totalUsd", decStr(usd));
                m.put("avgRateInr", kg > 0 && inr > 0 ? round4(inr / kg) : null);
                m.put("avgRateUsd", kg > 0 && usd > 0 ? round4(usd / kg) : null);
                out.add(m);
            }
        }
        return out;
    }

    private List<Map<String, Object>> computeSimpleAgg(
            Connection conn,
            SqlContext ctx,
            String col,
            String metricKey,
            String metricExpr
    ) throws SQLException {
        String sql = ctx.cte
                + "SELECT COALESCE(NULLIF(" + col + ", ''), 'UNKNOWN') AS name, "
                + metricExpr + " AS metric_val, COUNT(*) AS rows "
                + "FROM filtered GROUP BY name ORDER BY metric_val DESC, rows DESC LIMIT 20";
        List<Map<String, Object>> out = new ArrayList<>();
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", rs.getString("name"));
                m.put(metricKey, round4(rs.getDouble("metric_val")));
                m.put("rows", rs.getLong("rows"));
                out.add(m);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private void enrichGroupBreakdowns(
            Connection conn,
            SqlContext ctx,
            String groupCol,
            String addrCol,
            List<Map<String, Object>> groups
    ) throws SQLException {
        Map<String, Map<String, Object>> byKey = new HashMap<>();
        for (Map<String, Object> g : groups) {
            byKey.put(String.valueOf(g.get("key")), g);
        }

        // Top 5 products per group
        String prodSql = ctx.cte
                + "SELECT grp, product, hs_code, rows, qty_kg, total_inr, total_usd FROM ("
                + "SELECT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') AS grp, "
                + "COALESCE(NULLIF(product_desc, ''), 'UNKNOWN') AS product, "
                + "COALESCE(MAX(NULLIF(hs_code, '')), '') AS hs_code, "
                + "COUNT(*) AS rows, COALESCE(SUM(qty_kg), 0) AS qty_kg, "
                + "COALESCE(SUM(total_value_inr), 0) AS total_inr, COALESCE(SUM(total_value_usd), 0) AS total_usd, "
                + "ROW_NUMBER() OVER (PARTITION BY COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') ORDER BY COALESCE(SUM(total_value_inr), 0) DESC, COALESCE(SUM(qty_kg), 0) DESC) AS rn "
                + "FROM filtered GROUP BY grp, product) t WHERE rn <= 5";

        try (PreparedStatement ps = prepare(conn, prodSql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> g = byKey.get(rs.getString("grp"));
                if (g == null) continue;
                double kg = rs.getDouble("qty_kg");
                double inr = rs.getDouble("total_inr");
                double usd = rs.getDouble("total_usd");
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("product", rs.getString("product"));
                p.put("hsCode", rs.getString("hs_code"));
                p.put("rows", rs.getLong("rows"));
                p.put("qtyKg", round4(kg));
                p.put("totalInr", decStr(inr));
                p.put("totalUsd", decStr(usd));
                p.put("avgRateInr", kg > 0 && inr > 0 ? round4(inr / kg) : null);
                p.put("avgRateUsd", kg > 0 && usd > 0 ? round4(usd / kg) : null);
                ((List<Map<String, Object>>) g.get("topProducts")).add(p);
            }
        }

        // Unit breakdown per group
        String unitSql = ctx.cte
                + "SELECT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') AS grp, "
                + "COALESCE(NULLIF(unit, ''), 'UNKNOWN') AS u, COALESCE(SUM(quantity), 0) AS q, COUNT(*) AS rows "
                + "FROM filtered GROUP BY grp, u ORDER BY rows DESC";
        try (PreparedStatement ps = prepare(conn, unitSql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> g = byKey.get(rs.getString("grp"));
                if (g == null) continue;
                List<Map<String, Object>> list = (List<Map<String, Object>>) g.get("quantitiesByUnit");
                if (list.size() < 6) {
                    Map<String, Object> u = new LinkedHashMap<>();
                    u.put("unit", rs.getString("u"));
                    u.put("quantity", round4(rs.getDouble("q")));
                    u.put("rows", rs.getLong("rows"));
                    list.add(u);
                }
            }
        }

        // Distinct countries & sample addresses per group
        String metaSql = ctx.cte
                + "SELECT COALESCE(NULLIF(" + groupCol + ", ''), 'UNKNOWN') AS grp, "
                + "LIST(DISTINCT NULLIF(partner_country, '')) AS countries, "
                + "LIST(DISTINCT NULLIF(" + addrCol + ", '')) AS addrs "
                + "FROM filtered GROUP BY grp";
        try (PreparedStatement ps = prepare(conn, metaSql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Map<String, Object> g = byKey.get(rs.getString("grp"));
                if (g == null) continue;
                g.put("countries", arrayToStringList(rs.getArray("countries"), 10));
                g.put("addresses", arrayToStringList(rs.getArray("addrs"), 5));
            }
        }
    }

    private List<String> arrayToStringList(java.sql.Array arr, int max) {
        if (arr == null) return List.of();
        try {
            Object raw = arr.getArray();
            if (raw instanceof Object[] items) {
                List<String> out = new ArrayList<>();
                for (Object item : items) {
                    if (item != null) {
                        String s = String.valueOf(item).trim();
                        if (!s.isEmpty()) {
                            out.add(s);
                            if (out.size() >= max) break;
                        }
                    }
                }
                return out;
            }
        } catch (SQLException ignored) {
            // Return empty
        }
        return List.of();
    }

    private List<String> queryDistinctStrings(Connection conn, SqlContext ctx, String col, int limit) throws SQLException {
        String sql = ctx.cte
                + "SELECT DISTINCT " + col + " AS val FROM filtered "
                + "WHERE " + col + " IS NOT NULL AND TRIM(" + col + ") <> '' "
                + "ORDER BY val ASC LIMIT " + limit;
        List<String> out = new ArrayList<>();
        try (PreparedStatement ps = prepare(conn, sql, ctx.params);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                out.add(rs.getString("val"));
            }
        }
        return out;
    }

    private int queryScalarInt(Connection conn, String sql, List<Object> params) throws SQLException {
        try (PreparedStatement ps = prepare(conn, sql, params);
             ResultSet rs = ps.executeQuery()) {
            return rs.next() ? rs.getInt(1) : 0;
        }
    }

    private Map<String, Object> mapTradeRow(ResultSet rs) throws SQLException {
        Map<String, Object> r = new LinkedHashMap<>();
        int rowIdx = rs.getInt("row_idx");
        String wbId = safeStr(rs.getString("workbook_id"));
        r.put("id", rowIdx);
        r.put("workbookId", wbId);
        r.put("sheetId", wbId);
        r.put("sourceSheet", safeStr(rs.getString("source_sheet")));
        r.put("sourceRow", rowIdx);
        r.put("direction", safeStr(rs.getString("direction")));
        r.put("chapter", safeStr(rs.getString("chapter")));
        r.put("date", safeStr(rs.getString("record_date")));
        r.put("month", safeStr(rs.getString("ym")));
        Object yrObj = rs.getObject("yr");
        r.put("year", yrObj != null ? ((Number) yrObj).intValue() : null);
        r.put("billNo", safeStr(rs.getString("bill_no")));
        r.put("hsCode", safeStr(rs.getString("hs_code")));
        r.put("hs4", safeStr(rs.getString("hs4")));
        r.put("productDesc", safeStr(rs.getString("product_desc")));
        r.put("materialClass", safeStr(rs.getString("material_class")));
        r.put("exporterName", safeStr(rs.getString("exporter_raw")));
        r.put("exporterCanonical", safeStr(rs.getString("exporter_canon")));
        r.put("exporterAddress", safeStr(rs.getString("exporter_addr")));
        r.put("importerName", safeStr(rs.getString("importer_raw")));
        r.put("importerCanonical", safeStr(rs.getString("importer_canon")));
        r.put("importerAddress", safeStr(rs.getString("importer_addr")));
        r.put("isBuyerWithheld", rs.getBoolean("is_withheld_buyer"));
        r.put("indianParty", safeStr(rs.getString("indian_party")));
        r.put("foreignParty", safeStr(rs.getString("foreign_party")));
        r.put("partnerCountry", safeStr(rs.getString("partner_country")));
        r.put("region", safeStr(rs.getString("region")));
        r.put("indianState", safeStr(rs.getString("exporter_state")));
        r.put("indianPort", safeStr(rs.getString("indian_port")));
        r.put("foreignPort", safeStr(rs.getString("foreign_port")));
        r.put("mode", safeStr(rs.getString("mode")));
        r.put("quantity", nullableDouble(rs, "quantity"));
        r.put("unit", safeStr(rs.getString("unit")));
        r.put("qtyKg", nullableDouble(rs, "qty_kg"));
        r.put("invoiceCurrency", safeStr(rs.getString("currency")));
        r.put("unitRateFc", nullableDouble(rs, "unit_rate_fc"));
        r.put("totalValueFc", nullableDouble(rs, "total_value_fc"));
        r.put("unitRateUsd", nullableDouble(rs, "unit_rate_usd"));
        r.put("totalValueUsd", nullableDouble(rs, "total_value_usd"));
        r.put("unitRateInr", nullableDouble(rs, "unit_rate_inr"));
        r.put("totalValueInr", nullableDouble(rs, "total_value_inr"));
        r.put("exchangeRateUsd", nullableDouble(rs, "exchange_rate_usd"));
        r.put("drawback", nullableDouble(rs, "drawback_inr"));
        r.put("chaName", safeStr(rs.getString("cha_name")));
        r.put("invoiceNo", safeStr(rs.getString("invoice_no")));
        return r;
    }

    private PreparedStatement prepare(Connection conn, String sql, List<Object> params) throws SQLException {
        PreparedStatement ps = conn.prepareStatement(sql);
        for (int i = 0; i < params.size(); i++) {
            ps.setObject(i + 1, params.get(i));
        }
        return ps;
    }

    private Map<String, Object> emptyStats(long queryMs) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("totalRows", 0L);
        s.put("distinctBills", 0L);
        s.put("distinctIndianParties", 0L);
        s.put("distinctForeignParties", 0L);
        s.put("distinctCountries", 0L);
        s.put("withheldRows", 0L);
        s.put("totalInr", "0");
        s.put("totalUsd", "0");
        s.put("totalKg", 0.0);
        s.put("apiKg", 0.0);
        s.put("intermediateKg", 0.0);
        s.put("quantitiesByUnit", List.of());
        s.put("approximateMatch", false);
        s.put("queryMs", queryMs);
        return s;
    }

    private String resolveDirectoryLevel(Map<String, Object> query, String requestedLevel) {
        if (requestedLevel != null && !requestedLevel.isBlank()) {
            String low = requestedLevel.trim().toLowerCase(Locale.ROOT);
            if (low.equals("country") || low.equals("buyer") || low.equals("supplier")) {
                return low;
            }
        }
        if (query != null) {
            if (!strVal(query, "buyerFilter", "").isBlank()) return "supplier";
            if (!strVal(query, "countryFilter", "").isBlank()) return "buyer";
        }
        return "country";
    }

    private String normalizeGrain(String grain) {
        if (grain == null || grain.isBlank()) return "month";
        return switch (grain.trim().toLowerCase(Locale.ROOT)) {
            case "day", "week", "month", "quarter", "year", "fy" -> grain.trim().toLowerCase(Locale.ROOT);
            default -> "month";
        };
    }

    private String csvEscapeSafe(String raw) {
        String safe = sanitizeFormulaCell(raw);
        boolean needsQuotes = safe.contains(",") || safe.contains("\"") || safe.contains("\n") || safe.contains("\r");
        if (!needsQuotes) return safe;
        return "\"" + safe.replace("\"", "\"\"").replace("\n", " ").replace("\r", " ") + "\"";
    }

    private String sanitizeFormulaCell(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        char first = raw.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
            return "'" + raw;
        }
        return raw;
    }

    private void writeNullableNum(Worksheet ws, int row, int col, Object val) {
        if (val instanceof Number n) {
            double d = n.doubleValue();
            if (Double.isFinite(d)) {
                ws.value(row, col, d);
            }
        }
    }

    private Double nullableDouble(ResultSet rs, String col) throws SQLException {
        Object obj = rs.getObject(col);
        if (obj == null) return null;
        double d = ((Number) obj).doubleValue();
        return Double.isFinite(d) ? round4(d) : null;
    }

    private String decStr(double val) {
        if (!Double.isFinite(val)) return "0";
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }

    private double round4(double val) {
        if (!Double.isFinite(val)) return 0.0;
        return Math.round(val * 10000.0) / 10000.0;
    }

    private long elapsedMs(long startNano) {
        return Math.max(1L, (System.nanoTime() - startNano) / 1_000_000L);
    }

    private String safeStr(String s) {
        return s == null ? "" : s;
    }

    private String strVal(Map<String, Object> m, String key, String def) {
        if (m == null) return def;
        Object v = m.get(key);
        return v != null ? String.valueOf(v) : def;
    }

    private int intVal(Map<String, Object> m, String key, int def) {
        if (m == null) return def;
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        if (v instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return def;
    }

    private boolean boolVal(Map<String, Object> m, String key, boolean def) {
        if (m == null) return def;
        Object v = m.get(key);
        if (v instanceof Boolean b) return b;
        if (v instanceof String s) return Boolean.parseBoolean(s);
        return def;
    }

    private Set<String> extractStringSet(Map<String, Object> m, String key) {
        if (m == null) return Set.of();
        Object v = m.get(key);
        if (v instanceof Collection<?> col) {
            Set<String> out = new HashSet<>();
            for (Object item : col) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isEmpty()) out.add(s);
                }
            }
            return out;
        }
        return Set.of();
    }

    private AtlasException wrapSqlError(String op, SQLException e) {
        log.error("DuckDB query '{}' failed", op, e);
        return AtlasException.badRequest("Query '" + op + "' failed: " + e.getMessage());
    }

    // =========================================================================
    // PORTFOLIO & COMPETITOR HELPERS
    // =========================================================================

    @SuppressWarnings("unchecked")
    private List<CompiledAlias> compilePortfolioAliases(List<Map<String, Object>> catalog) {
        List<CompiledAlias> list = new ArrayList<>();
        for (Map<String, Object> p : catalog) {
            boolean isInt = "Intermediate Portfolio".equals(p.get("category"));
            Object aliasesObj = p.get("aliases");
            if (aliasesObj instanceof List<?> aliases) {
                for (Object a : aliases) {
                    if (a == null) continue;
                    String norm = String.valueOf(a).trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", " ");
                    if (!norm.isEmpty()) {
                        list.add(new CompiledAlias(norm, p, isInt));
                    }
                }
            }
        }
        list.sort((a, b) -> {
            if (a.isIntermediate != b.isIntermediate) {
                return a.isIntermediate ? -1 : 1;
            }
            return Integer.compare(b.alias.length(), a.alias.length());
        });
        return list;
    }

    private Map<String, Object> matchPortfolioProduct(String desc, List<CompiledAlias> compiled) {
        if (desc == null || desc.isBlank()) return null;
        String norm = desc.trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", " ");
        for (CompiledAlias ca : compiled) {
            if (norm.contains(ca.alias)) {
                return ca.product;
            }
        }
        return null;
    }

    private List<Map<String, Object>> topEntries(Map<String, double[]> map, int limit, boolean includeIsSarv) {
        return map.entrySet().stream()
                .sorted((a, b) -> Double.compare(b.getValue()[1], a.getValue()[1]))
                .limit(limit)
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("name", e.getKey());
                    m.put("qtyKg", round4(e.getValue()[0]));
                    m.put("totalInr", decStr(e.getValue()[1]));
                    if (includeIsSarv) {
                        m.put("isSarv", CanonicalSchema.isSarvParty(e.getKey()));
                    }
                    return m;
                })
                .toList();
    }

    private record SqlContext(String cte, List<Object> params) {
    }

    private record CompiledAlias(String alias, Map<String, Object> product, boolean isIntermediate) {
    }

    private static final class PortfolioAccum {
        final Map<String, Object> product;
        long totalRows = 0;
        double marketKg = 0;
        double marketInr = 0;
        double marketUsd = 0;
        long sarvRows = 0;
        double sarvKg = 0;
        double sarvInr = 0;
        double sarvUsd = 0;
        final Set<String> buyers = new HashSet<>();
        final Set<String> exporters = new HashSet<>();
        final Set<String> countries = new HashSet<>();
        final Map<String, double[]> countryStats = new HashMap<>();
        final Map<String, double[]> exporterStats = new HashMap<>();

        PortfolioAccum(Map<String, Object> product) {
            this.product = product;
        }
    }

    private static final class CategoryAccum {
        final String category;
        double marketKg = 0;
        double sarvKg = 0;
        double marketInr = 0;
        int activeProducts = 0;
        int totalProducts = 0;

        CategoryAccum(String category) {
            this.category = category;
        }
    }

    private final class BuyerCrossSellAccum {
        final String buyer;
        final String country;
        double totalKg = 0;
        double totalInr = 0;
        double totalUsd = 0;
        boolean buysFromSarv = false;
        final Map<String, Map<String, Object>> bought = new LinkedHashMap<>();

        BuyerCrossSellAccum(String buyer, String country) {
            this.buyer = buyer;
            this.country = country;
        }

        void addProduct(String pid, String name, String category, double kg, boolean fromSarv) {
            Map<String, Object> existing = bought.get(pid);
            if (existing == null) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("productId", pid);
                m.put("productName", name);
                m.put("category", category);
                m.put("qtyKg", kg);
                m.put("fromSarv", fromSarv);
                bought.put(pid, m);
            } else {
                existing.put("qtyKg", ((Number) existing.get("qtyKg")).doubleValue() + kg);
                if (fromSarv) existing.put("fromSarv", true);
            }
        }

        Map<String, Object> toMap(List<Map<String, Object>> catalog) {
            Set<String> activeCats = new HashSet<>();
            for (Map<String, Object> bp : bought.values()) {
                activeCats.add(String.valueOf(bp.get("category")));
                bp.put("qtyKg", round4(((Number) bp.get("qtyKg")).doubleValue()));
            }
            List<Map<String, Object>> missing = new ArrayList<>();
            for (Map<String, Object> p : catalog) {
                String pid = String.valueOf(p.get("id"));
                String cat = String.valueOf(p.get("category"));
                if (!bought.containsKey(pid) && activeCats.contains(cat)) {
                    Map<String, Object> mp = new LinkedHashMap<>();
                    mp.put("productId", pid);
                    mp.put("productName", String.valueOf(p.get("name")));
                    mp.put("category", cat);
                    missing.add(mp);
                }
            }
            int score = Math.min(100, (int) (bought.size() * 15 + (buysFromSarv ? 25 : 10) + Math.min(30, totalInr / 1_000_000.0)));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("buyer", buyer);
            m.put("country", country);
            m.put("totalQtyKg", round4(totalKg));
            m.put("totalInr", decStr(totalInr));
            m.put("totalUsd", decStr(totalUsd));
            m.put("boughtProducts", new ArrayList<>(bought.values()));
            m.put("missingProducts", missing.subList(0, Math.min(8, missing.size())));
            m.put("buysFromSarv", buysFromSarv);
            m.put("opportunityScore", score);
            return m;
        }
    }

    private final class CompetitorAccum {
        final String canonicalName;
        final boolean isSarv;
        long rows = 0;
        final Set<String> bills = new HashSet<>();
        double totalKg = 0;
        double totalInr = 0;
        double totalUsd = 0;
        Double minRateUsd = null;
        Double maxRateUsd = null;
        final Set<String> countries = new LinkedHashSet<>();
        final Set<String> buyers = new LinkedHashSet<>();
        final Map<String, Double> countryKg = new HashMap<>();
        final Map<String, Double> countryInr = new HashMap<>();
        final Map<String, double[]> monthly = new HashMap<>();
        final Map<String, ProdAccum> products = new HashMap<>();

        CompetitorAccum(String canonicalName) {
            this.canonicalName = canonicalName;
            this.isSarv = CanonicalSchema.isSarvParty(canonicalName);
        }

        void addProduct(String desc, String hs, double kg, double inr, double usd) {
            ProdAccum pa = products.computeIfAbsent(desc, k -> new ProdAccum(desc, hs));
            pa.rows++;
            pa.kg += kg;
            pa.inr += inr;
            pa.usd += usd;
        }

        Map<String, Object> toMap() {
            List<Map<String, Object>> topProds = products.values().stream()
                    .sorted(Comparator.comparingDouble((ProdAccum p) -> p.inr).reversed())
                    .limit(8)
                    .map(p -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("product", p.desc);
                        m.put("hsCode", p.hs);
                        m.put("rows", p.rows);
                        m.put("qtyKg", round4(p.kg));
                        m.put("totalInr", decStr(p.inr));
                        m.put("totalUsd", decStr(p.usd));
                        m.put("avgRateInr", p.kg > 0 && p.inr > 0 ? round4(p.inr / p.kg) : null);
                        m.put("avgRateUsd", p.kg > 0 && p.usd > 0 ? round4(p.usd / p.kg) : null);
                        return m;
                    })
                    .toList();

            List<Map<String, Object>> trend = monthly.entrySet().stream()
                    .sorted(Map.Entry.comparingByKey())
                    .map(e -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("period", e.getKey());
                        m.put("qtyKg", round4(e.getValue()[0]));
                        m.put("totalInr", round4(e.getValue()[1]));
                        return m;
                    })
                    .toList();

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", canonicalName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-"));
            m.put("canonicalName", canonicalName);
            m.put("isSarv", isSarv);
            m.put("rows", rows);
            m.put("distinctBills", bills.size());
            m.put("totalQtyKg", round4(totalKg));
            m.put("totalInr", decStr(totalInr));
            m.put("totalUsd", decStr(totalUsd));
            m.put("avgRateInr", totalKg > 0 && totalInr > 0 ? round4(totalInr / totalKg) : null);
            m.put("avgRateUsd", totalKg > 0 && totalUsd > 0 ? round4(totalUsd / totalKg) : null);
            m.put("minRateUsd", minRateUsd != null ? round4(minRateUsd) : null);
            m.put("maxRateUsd", maxRateUsd != null ? round4(maxRateUsd) : null);
            m.put("outlierRows", 0);
            m.put("countries", new ArrayList<>(countries));
            m.put("buyers", new ArrayList<>(buyers).subList(0, Math.min(20, buyers.size())));
            m.put("topProducts", topProds);
            m.put("monthlyTrend", trend);
            return m;
        }
    }

    private static final class ProdAccum {
        final String desc;
        final String hs;
        long rows = 0;
        double kg = 0;
        double inr = 0;
        double usd = 0;

        ProdAccum(String desc, String hs) {
            this.desc = desc;
            this.hs = hs;
        }
    }
}
