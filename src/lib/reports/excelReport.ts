import ExcelJS from 'exceljs'
import type {
  CanonicalTradeRow,
  DatasetSheetMeta,
  DirectoryResult,
  OverviewResult,
  QualityResult,
} from '@/types/atlas'
import { sanitizeSpreadsheetCell } from '@/lib/security'

export interface ExcelReportInput {
  title: string
  queryHash: string
  activeSheets: DatasetSheetMeta[]
  directory: DirectoryResult
  overview: OverviewResult
  quality: QualityResult
  sampleRows: CanonicalTradeRow[]
}

const NAVY_ARGB = 'FF1B365D'
const ZEBRA_ARGB = 'FFF4F7FA'
const TOTAL_ARGB = 'FFE2E8F0'
const BORDER_ARGB = 'FFCBD5E1'
const WHITE_ARGB = 'FFFFFFFF'
const INK_ARGB = 'FF1E293B'

const KG_FMT = '#,##0.00 "kg"'
const INR_FMT = '"₹"#,##0'
const USD_FMT = '$#,##0'
const INT_FMT = '#,##0'
const MAX_SHIPMENT_ROWS = 25_000

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_ARGB } },
  bottom: { style: 'thin', color: { argb: BORDER_ARGB } },
  left: { style: 'thin', color: { argb: BORDER_ARGB } },
  right: { style: 'thin', color: { argb: BORDER_ARGB } },
}

/**
 * Runs every text cell through sanitizeSpreadsheetCell (formula-injection neutralizer)
 * and strips only RFC-4180 outer CSV quotes while preserving the leading `'` guard.
 */
function sanitizeExcelText(val: unknown): string {
  const sanitized = sanitizeSpreadsheetCell(val)
  if (sanitized.length >= 2 && sanitized.startsWith('"') && sanitized.endsWith('"')) {
    return sanitized.slice(1, -1).replace(/""/g, '"')
  }
  return sanitized
}

function toSafeNum(val: number | string | null | undefined): number {
  if (val === null || val === undefined || val === '') return 0
  const n = typeof val === 'number' ? val : Number(val)
  return Number.isFinite(n) ? n : 0
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c)
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } }
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: WHITE_ARGB } }
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center', wrapText: true }
    cell.border = THIN_BORDER
  }
}

function styleZebraRow(row: ExcelJS.Row, colCount: number, isShaded: boolean): void {
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c)
    if (isShaded) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_ARGB } }
    }
    cell.font = { name: 'Calibri', size: 10, color: { argb: INK_ARGB } }
    cell.border = THIN_BORDER
  }
}

export async function buildExcelReport(input: ExcelReportInput): Promise<Blob> {
  const { title, queryHash, activeSheets, directory, overview, quality, sampleRows } = input
  const stats = overview.stats ?? directory.stats
  const generatedIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Atlas Platform V3 — Sarv Biolabs Private Limited'
  wb.created = new Date()

  // ============================================================================
  // Sheet 1: Executive Summary
  // ============================================================================
  const summarySheet = wb.addWorksheet('Executive Summary', {
    views: [{ showGridLines: true }],
  })
  summarySheet.columns = [
    { width: 34 },
    { width: 26 },
    { width: 42 },
  ]

  // Navy title banner
  summarySheet.mergeCells('A1:C1')
  const bannerCell = summarySheet.getCell('A1')
  bannerCell.value = sanitizeExcelText(title)
  bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } }
  bannerCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: WHITE_ARGB } }
  bannerCell.alignment = { vertical: 'middle', horizontal: 'left' }
  summarySheet.getRow(1).height = 34

  summarySheet.mergeCells('A2:C2')
  const metaCell = summarySheet.getCell('A2')
  metaCell.value = `Atlas Platform V3 — Sarv Biolabs Private Limited | Generated: ${generatedIso}`
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } }
  metaCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } }
  metaCell.alignment = { vertical: 'middle', horizontal: 'left' }
  summarySheet.getRow(2).height = 20

  // Audit Hash row
  summarySheet.getCell('A4').value = 'SHA-256 Audit Fingerprint'
  summarySheet.getCell('A4').font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY_ARGB } }
  summarySheet.mergeCells('B4:C4')
  summarySheet.getCell('B4').value = queryHash
  summarySheet.getCell('B4').font = { name: 'Consolas', size: 9, color: { argb: INK_ARGB } }

  // KPI Header
  const kpiHeaderRow = summarySheet.getRow(6)
  kpiHeaderRow.values = ['Executive KPI', 'Value', 'Notes']
  styleHeaderRow(kpiHeaderRow, 3)

  const kpiRows: [string, number, string, string][] = [
    ['Total Quantity (kg)', toSafeNum(stats.totalKg), KG_FMT, 'Normalized across KGS, GMS, and MT'],
    ['Classified API (kg)', toSafeNum(stats.apiKg), KG_FMT, 'Commercial API material class'],
    ['Total Value (INR)', toSafeNum(stats.totalInr), INR_FMT, 'Exact Decimal.js summation'],
    ['Total Value (USD)', toSafeNum(stats.totalUsd), USD_FMT, 'Exact Decimal.js summation'],
    ['Shipments', toSafeNum(stats.totalRows), INT_FMT, 'Matched trade records in active scope'],
    ['Distinct Bills', toSafeNum(stats.distinctBills), INT_FMT, 'Unique shipping / entry bills'],
    ['Indian Parties', toSafeNum(stats.distinctIndianParties), INT_FMT, 'Distinct Indian exporters/importers'],
    ['Foreign Parties', toSafeNum(stats.distinctForeignParties), INT_FMT, 'Distinct foreign counterparties'],
    ['Partner Countries', toSafeNum(stats.distinctCountries), INT_FMT, 'Distinct destination/origin countries'],
    ['Duplicate Rows Flagged', toSafeNum(quality.duplicateRowCount), INT_FMT, `INR impact: ₹${Math.round(toSafeNum(quality.duplicateInrImpact)).toLocaleString('en-IN')}`],
    ['Withheld Buyer Rows', toSafeNum(quality.withheldBuyerRows), INT_FMT, 'TO THE ORDER / masked counterparties'],
  ]

  kpiRows.forEach(([label, numVal, fmt, note], idx) => {
    const r = summarySheet.getRow(7 + idx)
    r.values = [label, numVal, note]
    styleZebraRow(r, 3, idx % 2 === 1)
    r.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: INK_ARGB } }
    r.getCell(2).numFmt = fmt
    r.getCell(2).alignment = { horizontal: 'right' }
  })

  // Active Workbooks list
  const sheetListStart = 7 + kpiRows.length + 2
  const wbHeader = summarySheet.getRow(sheetListStart)
  wbHeader.values = ['Active Workbook File', 'Sheet Name', 'Rows / Direction']
  styleHeaderRow(wbHeader, 3)

  activeSheets.forEach((s, idx) => {
    const r = summarySheet.getRow(sheetListStart + 1 + idx)
    r.values = [
      sanitizeExcelText(s.fileName),
      sanitizeExcelText(s.sheetName),
      `${s.rows.toLocaleString('en-IN')} rows (${s.direction}, Ch ${s.chapter})`,
    ]
    styleZebraRow(r, 3, idx % 2 === 1)
  })

  // ============================================================================
  // Sheet 2: Country Summary
  // ============================================================================
  const countrySheet = wb.addWorksheet('Country Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  countrySheet.columns = [
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Partner Country', key: 'country', width: 28 },
    { header: 'Shipments', key: 'rows', width: 14 },
    { header: 'Total Qty (kg)', key: 'kg', width: 18 },
    { header: 'Total Value (INR)', key: 'inr', width: 22 },
    { header: 'Total Value (USD)', key: 'usd', width: 20 },
  ]
  styleHeaderRow(countrySheet.getRow(1), 6)
  countrySheet.autoFilter = 'A1:F1'

  let sumRows = 0
  let sumKg = 0
  let sumInr = 0
  let sumUsd = 0

  ;(overview.topCountries ?? []).forEach((c, idx) => {
    const r = countrySheet.addRow({
      rank: idx + 1,
      country: sanitizeExcelText(c.name || 'Unknown'),
      rows: c.rows,
      kg: c.totalKg,
      inr: c.totalInr,
      usd: c.totalUsd,
    })
    styleZebraRow(r, 6, idx % 2 === 1)
    r.getCell(1).alignment = { horizontal: 'center' }
    r.getCell(3).numFmt = INT_FMT
    r.getCell(4).numFmt = KG_FMT
    r.getCell(5).numFmt = INR_FMT
    r.getCell(6).numFmt = USD_FMT

    sumRows += c.rows
    sumKg += c.totalKg
    sumInr += c.totalInr
    sumUsd += c.totalUsd
  })

  const totalCountryRow = countrySheet.addRow({
    rank: '',
    country: 'TOTAL',
    rows: sumRows,
    kg: sumKg,
    inr: sumInr,
    usd: sumUsd,
  })
  for (let c = 1; c <= 6; c++) {
    const cell = totalCountryRow.getCell(c)
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_ARGB } }
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY_ARGB } }
    cell.border = THIN_BORDER
  }
  totalCountryRow.getCell(3).numFmt = INT_FMT
  totalCountryRow.getCell(4).numFmt = KG_FMT
  totalCountryRow.getCell(5).numFmt = INR_FMT
  totalCountryRow.getCell(6).numFmt = USD_FMT

  // ============================================================================
  // Sheet 3: Product Breakdown
  // ============================================================================
  const productSheet = wb.addWorksheet('Product Breakdown', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  productSheet.columns = [
    { header: 'Product', key: 'product', width: 38 },
    { header: 'HS Code', key: 'hsCode', width: 14 },
    { header: 'Shipments', key: 'rows', width: 14 },
    { header: 'Qty (kg)', key: 'qtyKg', width: 18 },
    { header: 'Total INR', key: 'totalInr', width: 22 },
    { header: 'Total USD', key: 'totalUsd', width: 20 },
    { header: 'Avg INR/kg', key: 'avgInr', width: 18 },
    { header: 'Avg USD/kg', key: 'avgUsd', width: 18 },
  ]
  styleHeaderRow(productSheet.getRow(1), 8)
  productSheet.autoFilter = 'A1:H1'

  ;(overview.topProducts ?? []).forEach((pr, idx) => {
    const r = productSheet.addRow({
      product: sanitizeExcelText(pr.product || 'Unspecified'),
      hsCode: sanitizeExcelText(pr.hsCode || ''),
      rows: pr.rows,
      qtyKg: pr.qtyKg,
      totalInr: toSafeNum(pr.totalInr),
      totalUsd: toSafeNum(pr.totalUsd),
      avgInr: pr.avgRateInr ?? null,
      avgUsd: pr.avgRateUsd ?? null,
    })
    styleZebraRow(r, 8, idx % 2 === 1)
    r.getCell(2).alignment = { horizontal: 'center' }
    r.getCell(3).numFmt = INT_FMT
    r.getCell(4).numFmt = KG_FMT
    r.getCell(5).numFmt = INR_FMT
    r.getCell(6).numFmt = USD_FMT
    r.getCell(7).numFmt = INR_FMT
    r.getCell(8).numFmt = '$#,##0.00'
  })

  // ============================================================================
  // Sheet 4: Filtered Shipments (up to 25,000 rows, formula-injection neutralized)
  // ============================================================================
  const shipSheet = wb.addWorksheet('Filtered Shipments', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  shipSheet.columns = [
    { header: 'Date', key: 'date', width: 13 },
    { header: 'Direction', key: 'direction', width: 11 },
    { header: 'Bill No', key: 'billNo', width: 16 },
    { header: 'Invoice No', key: 'invoiceNo', width: 18 },
    { header: 'HS Code', key: 'hsCode', width: 12 },
    { header: 'Product Description', key: 'productDesc', width: 42 },
    { header: 'Material Class', key: 'materialClass', width: 15 },
    { header: 'Indian Party', key: 'indianParty', width: 32 },
    { header: 'Foreign Party', key: 'foreignParty', width: 32 },
    { header: 'Partner Country', key: 'partnerCountry', width: 20 },
    { header: 'Qty (kg)', key: 'qtyKg', width: 15 },
    { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Total INR', key: 'totalValueInr', width: 18 },
    { header: 'Total USD', key: 'totalValueUsd', width: 16 },
    { header: 'Port', key: 'indianPort', width: 18 },
    { header: 'Mode', key: 'mode', width: 12 },
  ]
  styleHeaderRow(shipSheet.getRow(1), 16)
  shipSheet.autoFilter = 'A1:P1'

  const cappedRows = sampleRows.slice(0, MAX_SHIPMENT_ROWS)
  for (let i = 0; i < cappedRows.length; i++) {
    const row = cappedRows[i]
    const excelRow = shipSheet.addRow({
      date: sanitizeExcelText(row.date),
      direction: sanitizeExcelText(row.direction),
      billNo: sanitizeExcelText(row.billNo),
      invoiceNo: sanitizeExcelText(row.invoiceNo),
      hsCode: sanitizeExcelText(row.hsCode),
      productDesc: sanitizeExcelText(row.productDesc),
      materialClass: sanitizeExcelText(row.materialClass),
      indianParty: sanitizeExcelText(row.indianParty),
      foreignParty: sanitizeExcelText(row.foreignParty),
      partnerCountry: sanitizeExcelText(row.partnerCountry),
      qtyKg: row.qtyKg ?? null,
      unit: sanitizeExcelText(row.unit),
      totalValueInr: row.totalValueInr ?? null,
      totalValueUsd: row.totalValueUsd ?? null,
      indianPort: sanitizeExcelText(row.indianPort),
      mode: sanitizeExcelText(row.mode),
    })
    excelRow.getCell(11).numFmt = KG_FMT
    excelRow.getCell(13).numFmt = INR_FMT
    excelRow.getCell(14).numFmt = USD_FMT
  }

  const buffer = await wb.xlsx.writeBuffer()
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}
