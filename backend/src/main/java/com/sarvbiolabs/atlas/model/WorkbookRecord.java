package com.sarvbiolabs.atlas.model;

import java.time.Instant;

public record WorkbookRecord(
        String id,
        String originalFilename,
        String displayName,
        String parquetPath,
        String fileHash,
        long sizeBytes,
        long rowCount,
        int sheetCount,
        String sheetsJson,
        String columnsJson,
        boolean active,
        String uploadedByUserId,
        String uploadedByName,
        Instant uploadedAt
) {
}
