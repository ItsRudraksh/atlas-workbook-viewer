package com.sarvbiolabs.atlas.ingest;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sarvbiolabs.atlas.config.AtlasProperties;
import com.sarvbiolabs.atlas.exception.AtlasException;
import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import com.sarvbiolabs.atlas.model.WorkbookRecord;
import com.sarvbiolabs.atlas.repository.WorkbookRepository;
import com.sarvbiolabs.atlas.security.AtlasUserPrincipal;
import com.sarvbiolabs.atlas.service.AuditService;
import com.sarvbiolabs.atlas.service.UserManagementService;
import org.dhatim.fastexcel.reader.Cell;
import org.dhatim.fastexcel.reader.CellType;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.dhatim.fastexcel.reader.Sheet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

@Service
public class WorkbookIngestService {

    private static final Logger log = LoggerFactory.getLogger(WorkbookIngestService.class);
    private static final long MAX_UPLOAD_BYTES = 250L * 1024L * 1024L;

    private static final String DUCKDB_CSV_COLUMNS = "{"
            + "'workbook_id': 'VARCHAR',"
            + "'source_sheet': 'VARCHAR',"
            + "'row_idx': 'INTEGER',"
            + "'direction': 'VARCHAR',"
            + "'chapter': 'VARCHAR',"
            + "'record_date': 'VARCHAR',"
            + "'ym': 'VARCHAR',"
            + "'hs_code': 'VARCHAR',"
            + "'product_desc': 'VARCHAR',"
            + "'exporter_raw': 'VARCHAR',"
            + "'exporter_canon': 'VARCHAR',"
            + "'exporter_addr': 'VARCHAR',"
            + "'exporter_state': 'VARCHAR',"
            + "'importer_raw': 'VARCHAR',"
            + "'importer_canon': 'VARCHAR',"
            + "'importer_addr': 'VARCHAR',"
            + "'is_withheld_buyer': 'BOOLEAN',"
            + "'partner_country': 'VARCHAR',"
            + "'region': 'VARCHAR',"
            + "'indian_port': 'VARCHAR',"
            + "'foreign_port': 'VARCHAR',"
            + "'mode': 'VARCHAR',"
            + "'quantity': 'DOUBLE',"
            + "'unit': 'VARCHAR',"
            + "'qty_kg': 'DOUBLE',"
            + "'material_class': 'VARCHAR',"
            + "'currency': 'VARCHAR',"
            + "'unit_rate_fc': 'DOUBLE',"
            + "'total_value_fc': 'DOUBLE',"
            + "'unit_rate_usd': 'DOUBLE',"
            + "'total_value_usd': 'DOUBLE',"
            + "'unit_rate_inr': 'DOUBLE',"
            + "'total_value_inr': 'DOUBLE',"
            + "'exchange_rate_usd': 'DOUBLE',"
            + "'drawback_inr': 'DOUBLE',"
            + "'bill_no': 'VARCHAR',"
            + "'invoice_no': 'VARCHAR',"
            + "'cha_name': 'VARCHAR'"
            + "}";

    private final AtlasProperties atlasProperties;
    private final WorkbookRepository workbookRepository;
    private final UserManagementService userManagementService;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    private final ExecutorService ingestExecutor = Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String, IngestJobState> jobs = new ConcurrentHashMap<>();

    public WorkbookIngestService(
            AtlasProperties atlasProperties,
            WorkbookRepository workbookRepository,
            UserManagementService userManagementService,
            AuditService auditService,
            ObjectMapper objectMapper
    ) {
        this.atlasProperties = atlasProperties;
        this.workbookRepository = workbookRepository;
        this.userManagementService = userManagementService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    public String startAsyncIngest(MultipartFile file, AtlasUserPrincipal uploader, String clientIp) {
        validateUploadFile(file);
        String originalFilename = sanitizeFilename(file.getOriginalFilename());
        Path stagingPath = stageMultipartFile(file, originalFilename);

        String jobId = UUID.randomUUID().toString();
        IngestJobState job = new IngestJobState(jobId);
        jobs.put(jobId, job);

        ingestExecutor.submit(() -> {
            try {
                job.emitProgress("Uploading", 15, "Received " + originalFilename + "; starting streaming parse...");
                WorkbookRecord record = ingestFileInternal(stagingPath, originalFilename, uploader, clientIp, job);
                Map<String, Object> wbDto = toWorkbookDto(record, true);
                job.emitComplete(wbDto);
            } catch (Exception ex) {
                log.error("Async workbook ingest failed for job {}", jobId, ex);
                String msg = ex.getMessage() != null ? ex.getMessage() : "Workbook ingestion failed";
                job.emitError(msg);
            } finally {
                deleteQuietly(stagingPath);
            }
        });

        return jobId;
    }

    public WorkbookRecord ingestMultipartSync(MultipartFile file, AtlasUserPrincipal uploader, String clientIp) {
        validateUploadFile(file);
        String originalFilename = sanitizeFilename(file.getOriginalFilename());
        Path stagingPath = stageMultipartFile(file, originalFilename);
        try {
            return ingestFileInternal(stagingPath, originalFilename, uploader, clientIp, null);
        } finally {
            deleteQuietly(stagingPath);
        }
    }

    /**
     * Synchronous ingestion helper for direct local files and integration tests.
     */
    public WorkbookRecord ingestFileSync(Path file, String originalFilename, AtlasUserPrincipal uploader) {
        return ingestFileInternal(file, sanitizeFilename(originalFilename), uploader, "127.0.0.1", null);
    }

    public SseEmitter subscribeJob(String jobId) {
        IngestJobState job = jobs.get(jobId);
        if (job == null) {
            throw AtlasException.notFound("Ingest job not found: " + jobId);
        }
        return job.attachEmitter();
    }

    public boolean canDelete(WorkbookRecord workbook, UserRecord freshUser) {
        if (workbook == null || freshUser == null || !freshUser.active()) {
            return false;
        }
        if (freshUser.role() == UserRole.SUPER_ADMIN) {
            return true;
        }
        if (freshUser.permissions().contains(Permission.DELETE_ANY_WORKBOOK)) {
            return true;
        }
        return freshUser.permissions().contains(Permission.DELETE_OWN_WORKBOOK)
                && workbook.uploadedByUserId() != null
                && workbook.uploadedByUserId().equals(freshUser.id());
    }

    public void deleteWorkbook(String id, AtlasUserPrincipal actor, String ip) {
        if (actor == null) {
            throw AtlasException.unauthorized("Authentication required");
        }
        UserRecord freshUser = userManagementService.getFreshUserRecord(actor.getId());
        if (!freshUser.active()) {
            throw AtlasException.forbidden("User account is deactivated");
        }
        WorkbookRecord existing = workbookRepository.findById(id)
                .orElseThrow(() -> AtlasException.notFound("Workbook not found: " + id));

        if (!canDelete(existing, freshUser)) {
            throw AtlasException.forbidden("You do not have permission to delete this workbook");
        }

        if (existing.parquetPath() != null && !existing.parquetPath().isBlank()) {
            deleteQuietly(Path.of(existing.parquetPath()));
        }
        workbookRepository.deleteById(id);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("filename", existing.originalFilename());
        details.put("rowCount", existing.rowCount());
        details.put("uploadedByUserId", existing.uploadedByUserId());
        auditService.log(actor, "WORKBOOK_DELETED", "workbook", id, details, ip);
    }

    public Map<String, Object> toWorkbookDto(WorkbookRecord wb, boolean canDeleteFlag) {
        List<Map<String, Object>> sheets = Collections.emptyList();
        try {
            if (wb.sheetsJson() != null && !wb.sheetsJson().isBlank()) {
                sheets = objectMapper.readValue(wb.sheetsJson(),
                        objectMapper.getTypeFactory().constructCollectionType(List.class, Map.class));
            }
        } catch (Exception ignored) {
            // Keep empty list
        }
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", wb.id());
        dto.put("originalFilename", wb.originalFilename());
        dto.put("displayName", wb.displayName());
        dto.put("sizeBytes", wb.sizeBytes());
        dto.put("rowCount", wb.rowCount());
        dto.put("sheetCount", wb.sheetCount());
        dto.put("sheets", sheets);
        dto.put("active", wb.active());
        dto.put("uploadedByUserId", wb.uploadedByUserId());
        dto.put("uploadedByName", wb.uploadedByName());
        dto.put("uploadedAt", wb.uploadedAt().toString());
        dto.put("canDelete", canDeleteFlag);
        return dto;
    }

    private WorkbookRecord ingestFileInternal(
            Path file,
            String originalFilename,
            AtlasUserPrincipal uploader,
            String clientIp,
            IngestJobState job
    ) {
        if (file == null || !Files.exists(file)) {
            throw AtlasException.badRequest("Workbook file does not exist");
        }
        String lowerName = originalFilename.toLowerCase(Locale.ROOT);
        boolean isXlsx = lowerName.endsWith(".xlsx");
        boolean isCsv = lowerName.endsWith(".csv");
        if (!isXlsx && !isCsv) {
            throw AtlasException.badRequest("Only .xlsx and .csv trade workbooks are supported");
        }

        try {
            long sizeBytes = Files.size(file);
            if (sizeBytes <= 0) {
                throw AtlasException.badRequest("Uploaded file is empty");
            }
            if (sizeBytes > MAX_UPLOAD_BYTES) {
                throw AtlasException.badRequest("Uploaded file exceeds 250 MB limit");
            }

            if (job != null) {
                job.emitProgress("Hashing", 20, "Computing SHA-256 integrity fingerprint...");
            }
            String fileHash = sha256Hex(file);
            String workbookId = UUID.randomUUID().toString();

            Path storageRoot = Path.of(atlasProperties.getStorage().getDir()).toAbsolutePath().normalize();
            Path parquetDir = storageRoot.resolve("parquet");
            Path tmpDir = storageRoot.resolve("tmp");
            Files.createDirectories(parquetDir);
            Files.createDirectories(tmpDir);

            Path tempCsv = tmpDir.resolve(workbookId + ".csv");
            Path parquetPath = parquetDir.resolve(workbookId + ".parquet");

            List<Map<String, Object>> sheetStats = new ArrayList<>();
            long totalRows;
            try {
                if (job != null) {
                    job.emitProgress("Streaming", 35, "Streaming and canonicalizing trade records...");
                }
                if (isXlsx) {
                    totalRows = streamXlsxToCsv(file, workbookId, tempCsv, sheetStats, job);
                } else {
                    totalRows = streamCsvToCsv(file, workbookId, tempCsv, sheetStats);
                }

                if (totalRows == 0) {
                    throw AtlasException.badRequest("No valid trade data rows found in " + originalFilename);
                }

                if (job != null) {
                    job.emitProgress("Parquet", 80, "Compressing " + totalRows + " rows to ZSTD Parquet via DuckDB...");
                }
                convertCsvToParquet(tempCsv, parquetPath);
            } finally {
                deleteQuietly(tempCsv);
            }

            String sheetsJson = serializeJson(sheetStats);
            String columnsJson = serializeJson(CanonicalSchema.CANONICAL_COLUMNS);
            String displayName = deriveDisplayName(originalFilename);
            String uploaderId = uploader != null ? uploader.getId() : "system";
            String uploaderName = uploader != null ? uploader.getDisplayName() : "System";

            WorkbookRecord record = new WorkbookRecord(
                    workbookId,
                    originalFilename,
                    displayName,
                    parquetPath.toString(),
                    fileHash,
                    sizeBytes,
                    totalRows,
                    sheetStats.size(),
                    sheetsJson,
                    columnsJson,
                    true,
                    uploaderId,
                    uploaderName,
                    Instant.now()
            );
            workbookRepository.insert(record);

            Map<String, Object> auditDetails = new LinkedHashMap<>();
            auditDetails.put("filename", originalFilename);
            auditDetails.put("rowCount", totalRows);
            auditDetails.put("sheetCount", sheetStats.size());
            auditDetails.put("fileHash", fileHash);
            auditService.log(uploader, "WORKBOOK_UPLOADED", "workbook", workbookId, auditDetails, clientIp);

            if (job != null) {
                job.emitProgress("Complete", 100, "Ingested " + totalRows + " rows across " + sheetStats.size() + " sheet(s).");
            }
            return record;
        } catch (AtlasException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Failed to ingest workbook {}", originalFilename, ex);
            throw AtlasException.badRequest("Failed to ingest workbook '" + originalFilename + "': " + ex.getMessage());
        }
    }

    private long streamXlsxToCsv(
            Path xlsxFile,
            String workbookId,
            Path tempCsv,
            List<Map<String, Object>> sheetStats,
            IngestJobState job
    ) throws IOException {
        long totalRows = 0;
        int globalRowIdx = 0;

        try (ReadableWorkbook wb = new ReadableWorkbook(xlsxFile.toFile());
             BufferedWriter writer = Files.newBufferedWriter(tempCsv, StandardCharsets.UTF_8)) {

            writeCsvHeader(writer);

            List<Sheet> sheets = wb.getSheets().toList();
            Map<String, SheetHeaderInfo> headerMap = new LinkedHashMap<>();
            boolean workbookHasFullRaw = false;

            // Pass 1: inspect first 5 rows of each sheet to detect headers & full raw schema
            for (Sheet sheet : sheets) {
                SheetHeaderInfo info = inspectSheetHeader(sheet);
                headerMap.put(sheet.getName(), info);
                if (info.headers() != null && CanonicalSchema.isFullRawExportSchema(info.normSet(), null)) {
                    workbookHasFullRaw = true;
                }
            }

            // Pass 2: stream non-working sheets to canonical CSV
            int processedSheets = 0;
            for (Sheet sheet : sheets) {
                String sheetName = sheet.getName();
                SheetHeaderInfo info = headerMap.get(sheetName);
                if (info == null || info.headers() == null) {
                    continue;
                }
                if (CanonicalSchema.isWorkingSheet(sheetName, info.normSet(), null, workbookHasFullRaw)) {
                    log.debug("Skipping derived/working sheet '{}'", sheetName);
                    continue;
                }

                String direction;
                if (info.normSet().containsAll(CanonicalSchema.EXPORT_REQUIRED)) {
                    direction = "EXPORT";
                } else if (info.normSet().containsAll(CanonicalSchema.IMPORT_REQUIRED)) {
                    direction = "IMPORT";
                } else {
                    continue;
                }

                Map<String, Integer> normIdx = new HashMap<>();
                for (int i = 0; i < info.headers().size(); i++) {
                    String h = info.headers().get(i);
                    if (!h.isEmpty()) {
                        normIdx.putIfAbsent(h.toLowerCase(Locale.ROOT), i);
                    }
                }

                long sheetRows = 0;
                try (Stream<Row> rowStream = sheet.openStream()) {
                    var iterator = rowStream.iterator();
                    while (iterator.hasNext()) {
                        Row row = iterator.next();
                        int rowNum = row.getRowNum();
                        if (rowNum <= info.headerRowNum()) {
                            continue;
                        }
                        int cellCount = row.getCellCount();
                        if (cellCount == 0) {
                            continue;
                        }

                        Object[] vals = new Object[cellCount];
                        boolean allBlank = true;
                        for (int c = 0; c < cellCount; c++) {
                            Object v = extractCellValue(row.getCell(c));
                            vals[c] = v;
                            if (v != null && !String.valueOf(v).isBlank()) {
                                allBlank = false;
                            }
                        }
                        if (allBlank) {
                            continue;
                        }

                        String firstCell = CanonicalSchema.cleanStr(vals[0]).toLowerCase(Locale.ROOT);
                        if (firstCell.equals("bill of entry date")
                                || firstCell.equals("shipping bill date")
                                || firstCell.equals("bill no.")) {
                            continue;
                        }

                        globalRowIdx++;
                        if (writeNormalizedRow(writer, workbookId, sheetName.trim(), rowNum, direction, normIdx, vals)) {
                            sheetRows++;
                            totalRows++;
                        }
                    }
                }

                if (sheetRows > 0) {
                    Map<String, Object> stat = new LinkedHashMap<>();
                    stat.put("name", sheetName.trim());
                    stat.put("rowCount", sheetRows);
                    sheetStats.add(stat);
                }

                processedSheets++;
                if (job != null && !sheets.isEmpty()) {
                    int pct = 35 + (int) ((processedSheets * 40.0) / sheets.size());
                    job.emitProgress("Streaming", Math.min(75, pct),
                            "Processed sheet '" + sheetName + "' (" + totalRows + " rows so far)...");
                }
            }
        }

        return totalRows;
    }

    private long streamCsvToCsv(
            Path csvFile,
            String workbookId,
            Path tempCsv,
            List<Map<String, Object>> sheetStats
    ) throws IOException {
        long totalRows = 0;
        try (BufferedReader reader = Files.newBufferedReader(csvFile, StandardCharsets.UTF_8);
             BufferedWriter writer = Files.newBufferedWriter(tempCsv, StandardCharsets.UTF_8)) {

            writeCsvHeader(writer);

            List<String> headerRow = null;
            int lineNum = 0;
            String line;
            while ((line = reader.readLine()) != null && lineNum < 5) {
                lineNum++;
                if (lineNum == 1 && !line.isEmpty() && line.charAt(0) == '\uFEFF') {
                    line = line.substring(1);
                }
                List<String> parsed = parseCsvLine(line);
                long nonEmpty = parsed.stream().map(CanonicalSchema::cleanStr).filter(s -> !s.isEmpty()).count();
                if (nonEmpty >= 4) {
                    headerRow = parsed.stream().map(CanonicalSchema::cleanStr).toList();
                    break;
                }
            }

            if (headerRow == null) {
                return 0;
            }

            Set<String> normSet = new HashSet<>();
            Map<String, Integer> normIdx = new HashMap<>();
            for (int i = 0; i < headerRow.size(); i++) {
                String h = headerRow.get(i).toLowerCase(Locale.ROOT);
                if (!h.isEmpty()) {
                    normSet.add(h);
                    normIdx.putIfAbsent(h, i);
                }
            }

            String direction = normSet.containsAll(CanonicalSchema.IMPORT_REQUIRED) ? "IMPORT" : "EXPORT";

            while ((line = reader.readLine()) != null) {
                lineNum++;
                if (line.isBlank()) {
                    continue;
                }
                List<String> cols = parseCsvLine(line);
                Object[] vals = cols.toArray(new Object[0]);
                if (vals.length == 0) {
                    continue;
                }
                String firstCell = CanonicalSchema.cleanStr(vals[0]).toLowerCase(Locale.ROOT);
                if (firstCell.equals("bill of entry date")
                        || firstCell.equals("shipping bill date")
                        || firstCell.equals("bill no.")) {
                    continue;
                }

                if (writeNormalizedRow(writer, workbookId, "CSV", lineNum, direction, normIdx, vals)) {
                    totalRows++;
                }
            }
        }

        if (totalRows > 0) {
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("name", "CSV");
            stat.put("rowCount", totalRows);
            sheetStats.add(stat);
        }
        return totalRows;
    }

    private boolean writeNormalizedRow(
            BufferedWriter writer,
            String workbookId,
            String sourceSheet,
            int rowIdx,
            String direction,
            Map<String, Integer> normIdx,
            Object[] vals
    ) throws IOException {
        String recDate = CanonicalSchema.parseDate(col(vals, normIdx, "shipping bill date", "bill of entry date", "be date", "date"));
        String ym = recDate.length() >= 7 ? recDate.substring(0, 7) : "";
        String exporterRaw = CanonicalSchema.cleanStr(col(vals, normIdx, "exporter names", "exporter name", "supplier"));
        String importerRaw = CanonicalSchema.cleanStr(col(vals, normIdx, "importer names", "importer name", "buyer"));
        String productDesc = CanonicalSchema.cleanStr(col(vals, normIdx, "product description", "item description", "product"));

        if (exporterRaw.isEmpty() && importerRaw.isEmpty() && productDesc.isEmpty()) {
            return false;
        }

        String hsCode = CanonicalSchema.cleanStr(col(vals, normIdx, "hs code", "hsn code", "itchs"));
        if (hsCode.endsWith(".0")) {
            hsCode = hsCode.substring(0, hsCode.length() - 2);
        }
        String chRaw = CanonicalSchema.cleanStr(col(vals, normIdx, "chapter"));
        if (chRaw.endsWith(".0")) {
            chRaw = chRaw.substring(0, chRaw.length() - 2);
        }
        if (chRaw.isEmpty() && hsCode.length() >= 2) {
            chRaw = hsCode.substring(0, 2);
        }
        String chapter = (chRaw.equals("29") || chRaw.equals("30")) ? chRaw : "OTHER";

        String exporterCanon = CanonicalSchema.canonicalizeParty(exporterRaw);
        String importerCanon = CanonicalSchema.canonicalizeParty(importerRaw);
        String exporterAddr = CanonicalSchema.cleanStr(col(vals, normIdx, "exporter address & state", "exporter address"));
        String importerAddr = CanonicalSchema.cleanStr(col(vals, normIdx, "importer address"));
        String indianAddr = "EXPORT".equals(direction) ? exporterAddr : importerAddr;
        String exporterState = CanonicalSchema.extractIndianState(indianAddr);
        boolean isWithheldBuyer = "EXPORT".equals(direction) && CanonicalSchema.isWithheldBuyer(importerRaw);

        String partnerCountry = CanonicalSchema.cleanStr(col(vals, normIdx, "foreign country", "origin country")).toUpperCase(Locale.ROOT);
        String region = CanonicalSchema.cleanStr(col(vals, normIdx, "region")).toUpperCase(Locale.ROOT);
        String indianPort = CanonicalSchema.cleanStr(col(vals, normIdx, "indian port", "party", "port of loading")).toUpperCase(Locale.ROOT);
        String foreignPort = CanonicalSchema.cleanStr(col(vals, normIdx, "foreign port")).toUpperCase(Locale.ROOT);
        String mode = CanonicalSchema.cleanStr(col(vals, normIdx, "mode")).toUpperCase(Locale.ROOT);

        Double qty = CanonicalSchema.cleanNum(col(vals, normIdx, "quantity"));
        String unit = CanonicalSchema.cleanStr(col(vals, normIdx, "unit quantity", "unit quantity code", "uqc", "unit")).toUpperCase(Locale.ROOT);
        Double qtyKg = CanonicalSchema.normalizeUnitKg(qty, unit);
        String materialClass = CanonicalSchema.classifyMaterial(productDesc, unit);

        String currency = CanonicalSchema.cleanStr(col(vals, normIdx, "currency", "invoice currency")).toUpperCase(Locale.ROOT);
        Double unitRateFc = CanonicalSchema.cleanNum(col(vals, normIdx, "unit rate in fc", "unit value as per the invoice"));
        Double totalFc = CanonicalSchema.cleanNum(col(vals, normIdx, "total value in fc", "total value in foreign currency"));
        Object rawUnitRateUsdObj = col(vals, normIdx, "unit rate in usd (exchange)");
        Double unitRateUsd = CanonicalSchema.cleanNum(rawUnitRateUsdObj);
        Double totalUsd = CanonicalSchema.cleanNum(col(vals, normIdx, "total value in usd (exchange)"));
        Double unitRateInr = CanonicalSchema.cleanNum(col(vals, normIdx, "unit rate in inr"));
        Double totalInr = CanonicalSchema.cleanNum(col(vals, normIdx, "fob in inr", "assessable value in inr", "cif in inr"));
        Double exRate = CanonicalSchema.cleanNum(col(vals, normIdx, "exchange rate (usd)"));
        Double drawback = CanonicalSchema.cleanNum(col(vals, normIdx, "drawback"));

        // Derive total FC when only Quantity + Unit Rate in FC are present
        if (totalFc == null && qty != null && unitRateFc != null) {
            totalFc = round4(qty * unitRateFc);
        }

        // Derive USD/INR totals & unit rates when exchange columns are absent
        if ("USD".equals(currency)) {
            if (unitRateUsd == null && unitRateFc != null) {
                unitRateUsd = unitRateFc;
            }
            if (totalUsd == null && totalFc != null) {
                totalUsd = totalFc;
            }
            if ((unit.equals("GMS") || unit.equals("GM") || unit.equals("G"))
                    && unitRateUsd != null
                    && qtyKg != null && qtyKg > 0.0
                    && totalUsd != null
                    && rawUnitRateUsdObj == null) {
                unitRateUsd = round4(totalUsd / qtyKg);
            }
        } else if ("INR".equals(currency)) {
            if (unitRateInr == null && unitRateFc != null) {
                unitRateInr = unitRateFc;
            }
            if (totalInr == null && totalFc != null) {
                totalInr = totalFc;
            }
        }

        String billNo = CanonicalSchema.cleanStr(col(vals, normIdx, "bill no.", "bill of entry no."));
        String invoiceNo = CanonicalSchema.cleanStr(col(vals, normIdx, "invoice no."));
        String chaName = CanonicalSchema.cleanStr(col(vals, normIdx, "cha_name"));

        StringBuilder sb = new StringBuilder(512);
        appendCsvStr(sb, workbookId); sb.append(',');
        appendCsvStr(sb, sourceSheet); sb.append(',');
        sb.append(rowIdx); sb.append(',');
        appendCsvStr(sb, direction); sb.append(',');
        appendCsvStr(sb, chapter); sb.append(',');
        appendCsvStr(sb, recDate); sb.append(',');
        appendCsvStr(sb, ym); sb.append(',');
        appendCsvStr(sb, hsCode); sb.append(',');
        appendCsvStr(sb, productDesc); sb.append(',');
        appendCsvStr(sb, exporterRaw); sb.append(',');
        appendCsvStr(sb, exporterCanon); sb.append(',');
        appendCsvStr(sb, exporterAddr); sb.append(',');
        appendCsvStr(sb, exporterState); sb.append(',');
        appendCsvStr(sb, importerRaw); sb.append(',');
        appendCsvStr(sb, importerCanon); sb.append(',');
        appendCsvStr(sb, importerAddr); sb.append(',');
        sb.append(isWithheldBuyer ? "true" : "false"); sb.append(',');
        appendCsvStr(sb, partnerCountry); sb.append(',');
        appendCsvStr(sb, region); sb.append(',');
        appendCsvStr(sb, indianPort); sb.append(',');
        appendCsvStr(sb, foreignPort); sb.append(',');
        appendCsvStr(sb, mode); sb.append(',');
        appendCsvNum(sb, qty); sb.append(',');
        appendCsvStr(sb, unit); sb.append(',');
        appendCsvNum(sb, qtyKg); sb.append(',');
        appendCsvStr(sb, materialClass); sb.append(',');
        appendCsvStr(sb, currency); sb.append(',');
        appendCsvNum(sb, unitRateFc); sb.append(',');
        appendCsvNum(sb, totalFc); sb.append(',');
        appendCsvNum(sb, unitRateUsd); sb.append(',');
        appendCsvNum(sb, totalUsd); sb.append(',');
        appendCsvNum(sb, unitRateInr); sb.append(',');
        appendCsvNum(sb, totalInr); sb.append(',');
        appendCsvNum(sb, exRate); sb.append(',');
        appendCsvNum(sb, drawback); sb.append(',');
        appendCsvStr(sb, billNo); sb.append(',');
        appendCsvStr(sb, invoiceNo); sb.append(',');
        appendCsvStr(sb, chaName); sb.append('\n');

        writer.write(sb.toString());
        return true;
    }

    private void convertCsvToParquet(Path csvPath, Path parquetPath) throws Exception {
        String csvSqlPath = escapeSqlPath(csvPath);
        String parquetSqlPath = escapeSqlPath(parquetPath);
        String sql = "COPY (SELECT * FROM read_csv('" + csvSqlPath + "', header=true, columns="
                + DUCKDB_CSV_COLUMNS + ", nullstr='', strict_mode=false, ignore_errors=false)) TO '"
                + parquetSqlPath + "' (FORMAT PARQUET, COMPRESSION ZSTD)";

        try (Connection conn = DriverManager.getConnection("jdbc:duckdb:");
             Statement st = conn.createStatement()) {
            st.execute(sql);
        }
    }

    private SheetHeaderInfo inspectSheetHeader(Sheet sheet) throws IOException {
        try (Stream<Row> rows = sheet.openStream()) {
            var it = rows.iterator();
            int seen = 0;
            while (it.hasNext() && seen < 5) {
                Row row = it.next();
                seen++;
                int cellCount = row.getCellCount();
                List<String> headers = new ArrayList<>(cellCount);
                int nonEmpty = 0;
                for (int c = 0; c < cellCount; c++) {
                    String s = CanonicalSchema.cleanStr(extractCellValue(row.getCell(c)));
                    headers.add(s);
                    if (!s.isEmpty()) {
                        nonEmpty++;
                    }
                }
                if (nonEmpty >= 6) {
                    Set<String> normSet = new HashSet<>();
                    for (String h : headers) {
                        if (!h.isEmpty()) {
                            normSet.add(h.toLowerCase(Locale.ROOT));
                        }
                    }
                    return new SheetHeaderInfo(headers, row.getRowNum(), normSet);
                }
            }
        }
        return new SheetHeaderInfo(null, 0, Set.of());
    }

    private Object extractCellValue(Cell cell) {
        if (cell == null) {
            return null;
        }
        CellType type = cell.getType();
        if (type == null || type == CellType.EMPTY || type == CellType.ERROR) {
            return null;
        }
        try {
            return switch (type) {
                case NUMBER -> cell.asNumber();
                case STRING -> cell.asString();
                case BOOLEAN -> cell.asBoolean();
                case FORMULA -> cell.getRawValue() != null ? cell.getRawValue() : cell.getText();
                default -> cell.getText();
            };
        } catch (Exception e) {
            return cell.getRawValue();
        }
    }

    private Object col(Object[] vals, Map<String, Integer> normIdx, String... candidates) {
        for (String cand : candidates) {
            Integer idx = normIdx.get(cand);
            if (idx != null && idx >= 0 && idx < vals.length) {
                return vals[idx];
            }
        }
        return null;
    }

    private void writeCsvHeader(BufferedWriter writer) throws IOException {
        writer.write(String.join(",", CanonicalSchema.CANONICAL_COLUMNS));
        writer.write('\n');
    }

    private void appendCsvStr(StringBuilder sb, String value) {
        if (value == null || value.isEmpty()) {
            return;
        }
        boolean needsQuotes = false;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == ',' || c == '"' || c == '\n' || c == '\r') {
                needsQuotes = true;
                break;
            }
        }
        if (!needsQuotes) {
            sb.append(value);
            return;
        }
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"') {
                sb.append("\"\"");
            } else if (c == '\n' || c == '\r') {
                sb.append(' ');
            } else {
                sb.append(c);
            }
        }
        sb.append('"');
    }

    private void appendCsvNum(StringBuilder sb, Double value) {
        if (value != null && Double.isFinite(value)) {
            sb.append(value);
        }
    }

    private List<String> parseCsvLine(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (inQuotes) {
                if (c == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        cur.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cur.append(c);
                }
            } else {
                if (c == '"') {
                    inQuotes = true;
                } else if (c == ',') {
                    out.add(cur.toString());
                    cur.setLength(0);
                } else {
                    cur.append(c);
                }
            }
        }
        out.add(cur.toString());
        return out;
    }

    private void validateUploadFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw AtlasException.badRequest("Workbook file is required");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw AtlasException.badRequest("Uploaded file exceeds maximum allowed size of 250 MB");
        }
        String name = sanitizeFilename(file.getOriginalFilename()).toLowerCase(Locale.ROOT);
        if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) {
            throw AtlasException.badRequest("Only .xlsx and .csv files are supported");
        }
    }

    private Path stageMultipartFile(MultipartFile file, String originalFilename) {
        try {
            Path tmpDir = Path.of(atlasProperties.getStorage().getDir()).toAbsolutePath().normalize().resolve("tmp");
            Files.createDirectories(tmpDir);
            String ext = originalFilename.toLowerCase(Locale.ROOT).endsWith(".csv") ? ".csv" : ".xlsx";
            Path staged = tmpDir.resolve("upload-" + UUID.randomUUID() + ext);
            file.transferTo(staged);
            return staged;
        } catch (IOException e) {
            throw AtlasException.badRequest("Failed to store uploaded file: " + e.getMessage());
        }
    }

    private String sanitizeFilename(String raw) {
        if (raw == null || raw.isBlank()) {
            return "workbook.xlsx";
        }
        String name = Path.of(raw).getFileName().toString().trim();
        return name.isEmpty() ? "workbook.xlsx" : name;
    }

    private String deriveDisplayName(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.substring(0, dot) : filename;
    }

    private String sha256Hex(Path file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[65536];
        try (InputStream in = Files.newInputStream(file)) {
            int read;
            while ((read = in.read(buf)) != -1) {
                digest.update(buf, 0, read);
            }
        }
        byte[] hash = digest.digest();
        StringBuilder hex = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            hex.append(String.format("%02x", b));
        }
        return hex.toString();
    }

    private String serializeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    private double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    private String escapeSqlPath(Path path) {
        return path.toAbsolutePath().normalize().toString().replace("'", "''");
    }

    private void deleteQuietly(Path path) {
        if (path != null) {
            try {
                Files.deleteIfExists(path);
            } catch (IOException ignored) {
                // Best effort cleanup
            }
        }
    }

    private record SheetHeaderInfo(List<String> headers, int headerRowNum, Set<String> normSet) {
    }

    private final class IngestJobState {
        private final String jobId;
        private final CopyOnWriteArrayList<SseEmitter> emitters = new CopyOnWriteArrayList<>();
        private volatile String lastStage = "Queued";
        private volatile int lastPercent = 5;
        private volatile String lastMessage = "Queued for ingestion...";
        private volatile Map<String, Object> completedWorkbook;
        private volatile String errorMessage;

        private IngestJobState(String jobId) {
            this.jobId = jobId;
        }

        synchronized SseEmitter attachEmitter() {
            SseEmitter emitter = new SseEmitter(15L * 60L * 1000L);
            emitter.onCompletion(() -> emitters.remove(emitter));
            emitter.onTimeout(() -> emitters.remove(emitter));
            emitter.onError(e -> emitters.remove(emitter));

            if (completedWorkbook != null) {
                sendEvent(emitter, "complete", Map.of("workbook", completedWorkbook));
                emitter.complete();
                return emitter;
            }
            if (errorMessage != null) {
                sendEvent(emitter, "error", Map.of("message", errorMessage));
                emitter.complete();
                return emitter;
            }

            emitters.add(emitter);
            sendEvent(emitter, "progress", progressPayload(lastStage, lastPercent, lastMessage));
            return emitter;
        }

        synchronized void emitProgress(String stage, int percent, String message) {
            this.lastStage = stage;
            this.lastPercent = percent;
            this.lastMessage = message;
            Map<String, Object> payload = progressPayload(stage, percent, message);
            for (SseEmitter emitter : emitters) {
                sendEvent(emitter, "progress", payload);
            }
        }

        synchronized void emitComplete(Map<String, Object> workbook) {
            this.completedWorkbook = workbook;
            this.lastStage = "Complete";
            this.lastPercent = 100;
            this.lastMessage = "Workbook ready.";
            Map<String, Object> payload = Map.of("workbook", workbook);
            for (SseEmitter emitter : emitters) {
                sendEvent(emitter, "complete", payload);
                emitter.complete();
            }
            emitters.clear();
        }

        synchronized void emitError(String message) {
            this.errorMessage = message;
            Map<String, Object> payload = Map.of("message", message);
            for (SseEmitter emitter : emitters) {
                sendEvent(emitter, "error", payload);
                emitter.complete();
            }
            emitters.clear();
        }

        private Map<String, Object> progressPayload(String stage, int percent, String message) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("jobId", jobId);
            m.put("stage", stage);
            m.put("percent", percent);
            m.put("message", message);
            return m;
        }

        private void sendEvent(SseEmitter emitter, String name, Object data) {
            try {
                emitter.send(SseEmitter.event().name(name).data(data));
            } catch (Exception e) {
                emitters.remove(emitter);
            }
        }
    }
}
