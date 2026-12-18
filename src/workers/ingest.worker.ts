import * as XLSX from 'xlsx'
import type {
  CanonicalTradeRow,
  DatasetSheetMeta,
  IngestSheetPreview,
  TradeChapter,
  TradeDirection,
} from '@/types/atlas'
import {
  canonicalizeParty,
  classifyMaterial,
  extractIndianState,
  isWithheldBuyer,
  normalizeUnitKg,
} from '@/lib/schema'
import { toNullProtoMap } from '@/lib/security'

const MAX_FILE_BYTES = 80 * 1024 * 1024 // 80 MB security guard (F-06)
const NA_TOKENS = new Set(['', 'n/a', 'na', 'null', 'none', '-', '--', 'nil'])

const EXPORT_REQUIRED = ['exporter names', 'importer names', 'foreign country']
const IMPORT_REQUIRED = ['exporter names', 'importer names', 'origin country']

export interface IngestRequest {
  id: number
  type: 'PREVIEW_WORKBOOK' | 'PARSE_WORKBOOK'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any
}

export interface IngestResponse {
  id: number
  ok: boolean
  result?: unknown
  error?: string
}

function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return ''
  const s = String(val).trim()
  if (NA_TOKENS.has(s.toLowerCase())) return ''
  return s.replace(/\s+/g, ' ')
}

function cleanNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') return Number.isFinite(val) ? val : null
  const s = String(val).trim().replace(/,/g, '')
  if (!s || NA_TOKENS.has(s.toLowerCase())) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function parseExcelDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return ''
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10)
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val)
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
    }
  }
  const s = String(val).trim()
  if (!s || NA_TOKENS.has(s.toLowerCase())) return ''

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s

  // DD-MMM-YYYY (e.g. 12-Feb-2026)
  const monMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  }
  const m1 = /^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{4})$/.exec(s)
  if (m1) {
    const mo = monMap[m1[2].slice(0, 3).toLowerCase()]
    if (mo) return `${m1[3]}-${mo}-${m1[1].padStart(2, '0')}`
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const m2 = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s)
  if (m2) {
    const d = Number(m2[1])
    const mo = Number(m2[2])
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${m2[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
  }

  return ''
}

async function computeFileHashHex(buffer: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16)
}

function validateFileSecurity(fileName: string, byteLength: number): string[] {
  const warnings: string[] = []
  if (byteLength > MAX_FILE_BYTES) {
    throw new Error(
      `File "${fileName}" exceeds the 80 MB upload safety limit (${(byteLength / (1024 * 1024)).toFixed(1)} MB).`,
    )
  }
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'xlsm' || ext === 'xlsb') {
    throw new Error(
      `Macro-enabled workbook format (.${ext}) is blocked for security. Please re-save as .xlsx or .csv.`,
    )
  }
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    warnings.push(`Unusual file extension ".${ext}" — attempting spreadsheet parse.`)
  }
  return warnings
}

function detectHeaderRow(rows: unknown[][]): { headerIdx: number; headers: string[]; normMap: Record<string, number> } | null {
  const maxScan = Math.min(rows.length, 6)
  for (let i = 0; i < maxScan; i++) {
    const row = rows[i]
    if (!Array.isArray(row)) continue
    const cleaned = row.map(cleanStr)
    const nonEmpty = cleaned.filter(Boolean)
    if (nonEmpty.length >= 6) {
      const normMap = toNullProtoMap<number>()
      cleaned.forEach((h, idx) => {
        if (h) normMap[h.toLowerCase()] = idx
      })
      return { headerIdx: i, headers: cleaned, normMap }
    }
  }
  return null
}

function classifySheet(
  sheetName: string,
  headers: string[],
  normMap: Record<string, number>,
  rowCount: number,
): {
  classification: IngestSheetPreview['classification']
  recommended: boolean
  reason: string
  direction: TradeDirection
} {
  const low = sheetName.trim().toLowerCase()
  const hasExport = EXPORT_REQUIRED.every((k) => k in normMap)
  const hasImport = IMPORT_REQUIRED.every((k) => k in normMap)

  if (low === 'sheet2' || headers.filter(Boolean).length < 6 || rowCount <= 1) {
    return {
      classification: 'scratchpad',
      recommended: false,
      reason: 'Unheaded or scratchpad sheet',
      direction: 'EXPORT',
    }
  }

  if (
    low.includes('detail') ||
    low === 'thio' ||
    low === 'colchicine' ||
    low === 'hyoscine' ||
    low.includes('summary') ||
    low.includes('pivot')
  ) {
    return {
      classification: 'working_summary',
      recommended: false,
      reason: 'Working summary or derived analysis tab (excluded by default to avoid double counting)',
      direction: hasImport ? 'IMPORT' : 'EXPORT',
    }
  }

  if (hasExport) {
    return {
      classification: 'raw_export',
      recommended: true,
      reason: 'Detected standard raw Export customs schema',
      direction: 'EXPORT',
    }
  }

  if (hasImport) {
    return {
      classification: 'raw_import',
      recommended: true,
      reason: 'Detected standard raw Import customs schema',
      direction: 'IMPORT',
    }
  }

  return {
    classification: 'working_summary',
    recommended: false,
    reason: 'Missing required customs trade columns (Exporter, Importer, Country)',
    direction: 'EXPORT',
  }
}

function detectChapterFromRows(rows: unknown[][], headerIdx: number, normMap: Record<string, number>): TradeChapter {
  const chIdx = normMap['chapter']
  const hsIdx = normMap['hs code'] ?? normMap['hsn code'] ?? normMap['itchs']
  const seen = new Set<string>()
  const limit = Math.min(rows.length, headerIdx + 200)
  for (let i = headerIdx + 1; i < limit; i++) {
    const r = rows[i]
    if (!Array.isArray(r)) continue
    let ch = chIdx !== undefined ? cleanStr(r[chIdx]) : ''
    if (ch.endsWith('.0')) ch = ch.slice(0, -2)
    if (!ch && hsIdx !== undefined) {
      const hs = cleanStr(r[hsIdx])
      if (hs.length >= 2) ch = hs.slice(0, 2)
    }
    if (ch === '29' || ch === '30') seen.add(ch)
  }
  if (seen.size === 1) return Array.from(seen)[0] as TradeChapter
  if (seen.has('29')) return '29'
  return 'OTHER'
}

export async function previewWorkbook(
  fileName: string,
  buffer: ArrayBuffer,
  existingFingerprints: string[] = [],
): Promise<{ previews: IngestSheetPreview[]; warnings: string[]; fileHash: string }> {
  const warnings = validateFileSecurity(fileName, buffer.byteLength)
  const fileHash = await computeFileHashHex(buffer)
  const existingSet = new Set(existingFingerprints)

  const wb = XLSX.read(buffer, { type: 'array', dense: true, cellDates: true })
  const previews: IngestSheetPreview[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null })
    const detected = detectHeaderRow(aoa)

    if (!detected) {
      previews.push({
        sheetName,
        classification: 'scratchpad',
        recommended: false,
        reason: 'No recognizable header row found in first 6 rows',
        rowCount: aoa.length,
        colCount: aoa[0]?.length ?? 0,
        detectedDirection: 'EXPORT',
        detectedChapter: 'OTHER',
        headers: [],
        isDuplicate: false,
      })
      continue
    }

    const dataRowCount = Math.max(0, aoa.length - detected.headerIdx - 1)
    const cls = classifySheet(sheetName, detected.headers, detected.normMap, dataRowCount)
    const chapter = detectChapterFromRows(aoa, detected.headerIdx, detected.normMap)

    // Check if fingerprint prefix matches an already-loaded sheet
    const fpPrefix = `${fileHash}:${sheetName.trim()}:`
    const isDuplicate = Array.from(existingSet).some((fp) => fp.startsWith(fpPrefix))

    previews.push({
      sheetName,
      classification: cls.classification,
      recommended: cls.recommended && !isDuplicate,
      reason: isDuplicate ? 'Already loaded in workspace (duplicate fingerprint)' : cls.reason,
      rowCount: dataRowCount,
      colCount: detected.headers.filter(Boolean).length,
      detectedDirection: cls.direction,
      detectedChapter: chapter,
      headers: detected.headers.filter(Boolean),
      isDuplicate,
    })
  }

  return { previews, warnings, fileHash }
}

export async function parseWorkbook(
  fileName: string,
  buffer: ArrayBuffer,
  selectedSheetNames: string[],
): Promise<{ sheets: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[] }> {
  const warnings = validateFileSecurity(fileName, buffer.byteLength)
  const fileHash = await computeFileHashHex(buffer)
  const wb = XLSX.read(buffer, { type: 'array', dense: true, cellDates: true })
  const selectedSet = new Set(selectedSheetNames)

  const parsedSheets: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[] = []

  for (const sheetName of wb.SheetNames) {
    if (selectedSet.size > 0 && !selectedSet.has(sheetName)) continue
    const ws = wb.Sheets[sheetName]
    if (!ws) continue

    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null })
    const detected = detectHeaderRow(aoa)
    if (!detected) continue

    const { headerIdx, normMap } = detected
    const cls = classifySheet(sheetName, detected.headers, normMap, aoa.length)
    const direction = cls.direction
    const sheetId = `${fileHash}:${sheetName.trim()}`

    const col = (row: unknown[], ...candidates: string[]): unknown => {
      for (const c of candidates) {
        const idx = normMap[c]
        if (idx !== undefined && idx < row.length) return row[idx]
      }
      return null
    }

    const rows: CanonicalTradeRow[] = []
    let dateMin: string | null = null
    let dateMax: string | null = null
    const chaptersSeen = new Set<string>()

    for (let rIdx = headerIdx + 1; rIdx < aoa.length; rIdx++) {
      const row = aoa[rIdx]
      if (!Array.isArray(row) || row.every((v) => v === null || v === undefined || String(v).trim() === '')) {
        continue
      }

      const firstCell = cleanStr(row[0]).toLowerCase()
      if (firstCell === 'bill of entry date' || firstCell === 'shipping bill date' || firstCell === 'bill no.') {
        continue
      }

      const recDate = parseExcelDate(col(row, 'shipping bill date', 'bill of entry date', 'be date', 'date'))
      const exporterName = cleanStr(col(row, 'exporter names', 'exporter name', 'supplier'))
      const importerName = cleanStr(col(row, 'importer names', 'importer name', 'buyer'))
      const productDesc = cleanStr(col(row, 'product description', 'item description', 'product'))
      if (!exporterName && !importerName && !productDesc) continue

      if (recDate) {
        if (!dateMin || recDate < dateMin) dateMin = recDate
        if (!dateMax || recDate > dateMax) dateMax = recDate
      }

      let hsCode = cleanStr(col(row, 'hs code', 'hsn code', 'itchs'))
      if (hsCode.endsWith('.0')) hsCode = hsCode.slice(0, -2)
      let chRaw = cleanStr(col(row, 'chapter'))
      if (chRaw.endsWith('.0')) chRaw = chRaw.slice(0, -2)
      if (!chRaw && hsCode.length >= 2) chRaw = hsCode.slice(0, 2)
      const chapter: TradeChapter = chRaw === '29' || chRaw === '30' ? chRaw : 'OTHER'
      if (chapter === '29' || chapter === '30') chaptersSeen.add(chapter)

      const quantity = cleanNum(col(row, 'quantity'))
      const unit = cleanStr(col(row, 'unit quantity', 'unit quantity code', 'uqc', 'unit')).toUpperCase()
      const qtyKg = normalizeUnitKg(quantity, unit)
      const materialClass = classifyMaterial(productDesc, unit)

      const invoiceCurrency = cleanStr(col(row, 'currency', 'invoice currency')).toUpperCase()
      const unitRateFc = cleanNum(col(row, 'unit rate in fc', 'unit value as per the invoice'))
      const totalValueFc = cleanNum(col(row, 'total value in fc', 'total value in foreign currency'))
      let unitRateUsd = cleanNum(col(row, 'unit rate in usd (exchange)'))
      let totalValueUsd = cleanNum(col(row, 'total value in usd (exchange)'))
      let unitRateInr = cleanNum(col(row, 'unit rate in inr'))
      let totalValueInr = cleanNum(col(row, 'fob in inr', 'assessable value in inr', 'cif in inr'))
      const exchangeRateUsd = cleanNum(col(row, 'exchange rate (usd)'))
      const drawback = cleanNum(col(row, 'drawback'))

      if (direction === 'IMPORT') {
        if (invoiceCurrency === 'USD') {
          if (unitRateUsd === null && unitRateFc !== null) unitRateUsd = unitRateFc
          if (totalValueUsd === null && totalValueFc !== null) totalValueUsd = totalValueFc
          if ((unit === 'GMS' || unit === 'GM' || unit === 'G') && unitRateUsd !== null && qtyKg && totalValueUsd !== null) {
            unitRateUsd = Number((totalValueUsd / qtyKg).toFixed(4))
          }
        } else if (invoiceCurrency === 'INR') {
          if (unitRateInr === null && unitRateFc !== null) unitRateInr = unitRateFc
          if (totalValueInr === null && totalValueFc !== null) totalValueInr = totalValueFc
        }
      }

      const partnerCountry = cleanStr(col(row, 'foreign country', 'origin country')).toUpperCase()
      const region = cleanStr(col(row, 'region')).toUpperCase()
      const billNo = cleanStr(col(row, 'bill no.', 'bill of entry no.'))
      const exporterAddress = cleanStr(col(row, 'exporter address & state', 'exporter address'))
      const importerAddress = cleanStr(col(row, 'importer address'))
      const indianPort = cleanStr(col(row, 'indian port')).toUpperCase()
      const foreignPort = cleanStr(col(row, 'foreign port')).toUpperCase()
      const mode = cleanStr(col(row, 'mode')).toUpperCase()
      const chaName = cleanStr(col(row, 'cha_name'))
      const invoiceNo = cleanStr(col(row, 'invoice no.'))

      const exporterCanonical = canonicalizeParty(exporterName)
      const importerCanonical = canonicalizeParty(importerName)
      const isBuyerWithheld = direction === 'EXPORT' ? isWithheldBuyer(importerName) : false
      const indianParty = direction === 'EXPORT' ? exporterCanonical : importerCanonical
      const foreignParty =
        direction === 'EXPORT'
          ? isBuyerWithheld
            ? 'TO THE ORDER (WITHHELD)'
            : importerCanonical
          : exporterCanonical
      const indianState = extractIndianState(direction === 'EXPORT' ? exporterAddress : importerAddress)

      rows.push({
        id: rIdx + 1,
        sheetId,
        sourceRow: rIdx + 1,
        direction,
        chapter,
        date: recDate,
        month: recDate.length >= 7 ? recDate.slice(0, 7) : '',
        year: recDate.length >= 4 ? Number(recDate.slice(0, 4)) || null : null,
        billNo,
        hsCode,
        hs4: hsCode.length >= 4 ? hsCode.slice(0, 4) : hsCode,
        productDesc,
        materialClass,
        exporterName,
        exporterCanonical,
        exporterAddress,
        importerName,
        importerCanonical,
        importerAddress,
        isBuyerWithheld,
        indianParty,
        foreignParty,
        partnerCountry,
        region,
        indianState,
        indianPort,
        foreignPort,
        mode,
        quantity,
        unit,
        qtyKg,
        invoiceCurrency,
        unitRateFc,
        totalValueFc,
        unitRateUsd,
        totalValueUsd,
        unitRateInr,
        totalValueInr,
        exchangeRateUsd,
        drawback,
        chaName,
        invoiceNo,
      })
    }

    if (rows.length === 0) continue

    const sheetChapter: TradeChapter =
      chaptersSeen.size === 1
        ? (Array.from(chaptersSeen)[0] as TradeChapter)
        : chaptersSeen.has('29')
          ? '29'
          : 'OTHER'

    parsedSheets.push({
      meta: {
        id: sheetId,
        fileName,
        sheetName: sheetName.trim(),
        fingerprint: `${fileHash}:${sheetName.trim()}:${rows.length}`,
        direction,
        chapter: sheetChapter,
        rows: rows.length,
        dateMin,
        dateMax,
        importedAt: new Date().toISOString(),
        sourceType: 'upload',
        warnings: [...warnings],
      },
      rows,
    })
  }

  return { sheets: parsedSheets }
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', async (ev: MessageEvent<IngestRequest>) => {
    const req = ev.data
    if (!req || typeof req.id !== 'number') return

    const reply = (ok: boolean, result?: unknown, error?: string) => {
      const msg: IngestResponse = ok ? { id: req.id, ok: true, result } : { id: req.id, ok: false, error }
      self.postMessage(msg)
    }

    try {
      if (req.type === 'PREVIEW_WORKBOOK') {
        const { fileName, buffer, existingFingerprints } = req.payload as {
          fileName: string
          buffer: ArrayBuffer
          existingFingerprints?: string[]
        }
        const res = await previewWorkbook(fileName, buffer, existingFingerprints)
        reply(true, res)
      } else if (req.type === 'PARSE_WORKBOOK') {
        const { fileName, buffer, selectedSheetNames } = req.payload as {
          fileName: string
          buffer: ArrayBuffer
          selectedSheetNames: string[]
        }
        const res = await parseWorkbook(fileName, buffer, selectedSheetNames)
        reply(true, res)
      } else {
        reply(false, undefined, `Unknown ingest action: ${String(req.type)}`)
      }
    } catch (err) {
      reply(false, undefined, err instanceof Error ? err.message : String(err))
    }
  })
}
