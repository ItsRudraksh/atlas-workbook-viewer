import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { buildWordReport } from '@/lib/reports/wordReport'
import { buildPdfReport } from '@/lib/reports/pdfReport'
import { buildExcelReport } from '@/lib/reports/excelReport'
import type {
  CanonicalTradeRow,
  DatasetSheetMeta,
  DirectoryResult,
  OverviewResult,
  QualityResult,
  ScopeSummaryStats,
} from '@/types/atlas'

const SAMPLE_STATS: ScopeSummaryStats = {
  totalRows: 42,
  distinctBills: 38,
  distinctIndianParties: 6,
  distinctForeignParties: 14,
  distinctCountries: 9,
  withheldRows: 3,
  totalInr: '96115485.50',
  totalUsd: '1152463.85',
  totalKg: 1420.5,
  apiKg: 1210.25,
  intermediateKg: 210.25,
  quantitiesByUnit: [{ unit: 'KGS', quantity: 1420.5, rows: 42 }],
  approximateMatch: false,
  queryMs: 12,
}

const SAMPLE_SHEETS: DatasetSheetMeta[] = [
  {
    id: 'sheet_exp_2026',
    fileName: 'Ch29_Exports_Jan26.xlsx',
    sheetName: 'Raw_Export',
    fingerprint: 'fp_exp_2026',
    direction: 'EXPORT',
    chapter: '29',
    rows: 42,
    dateMin: '2026-01-01',
    dateMax: '2026-01-31',
    importedAt: '2026-02-01T00:00:00Z',
    sourceType: 'snapshot',
    warnings: [],
  },
]

const SAMPLE_DIRECTORY: DirectoryResult = {
  level: 'country',
  direction: 'EXPORT',
  stats: SAMPLE_STATS,
  groups: [
    {
      key: 'TURKEY',
      label: 'TURKEY',
      rows: 15,
      distinctBills: 14,
      counterpartyCount: 4,
      totalInr: '42500000',
      totalUsd: '510000',
      totalKg: 520,
      quantitiesByUnit: [{ unit: 'KGS', quantity: 520, rows: 15 }],
      topProducts: [],
      rateSummary: {
        unit: 'KGS',
        validRows: 13,
        excludedRows: 1,
        outlierRows: 2,
        minInr: 72000,
        maxInr: 91000,
        weightedAvgInr: 81730,
        minUsd: 860,
        maxUsd: 1090,
        weightedAvgUsd: 980.77,
      },
      addresses: [],
      countries: ['TURKEY'],
    },
  ],
  totalGroups: 1,
  periods: [],
  availableUnits: ['KGS'],
  availableHsCodes: ['29419090'],
}

const SAMPLE_OVERVIEW: OverviewResult = {
  stats: SAMPLE_STATS,
  timeline: [],
  topCountries: [
    { name: 'TURKEY', totalInr: 42500000, totalUsd: 510000, totalKg: 520, rows: 15 },
    { name: 'GERMANY', totalInr: 31200000, totalUsd: 374000, totalKg: 410.5, rows: 12 },
    { name: 'BRAZIL', totalInr: 22415485.5, totalUsd: 268463.85, totalKg: 490, rows: 15 },
  ],
  topIndianParties: [
    { name: 'SARV BIOLABS PRIVATE LIMITED', totalInr: 68500000, totalUsd: 822000, totalKg: 980, rows: 28 },
    { name: 'INDIA GLYCOLS LIMITED', totalInr: 27615485.5, totalUsd: 330463.85, totalKg: 440.5, rows: 14 },
  ],
  topProducts: [
    {
      product: 'MICAFUNGIN SODIUM USP',
      hsCode: '29419090',
      rows: 22,
      qtyKg: 820,
      totalInr: '58200000',
      totalUsd: '698000',
      avgRateInr: 70975,
      avgRateUsd: 851.22,
    },
    {
      product: 'PACLITAXEL IP/USP',
      hsCode: '29329990',
      rows: 20,
      qtyKg: 600.5,
      totalInr: '37915485.50',
      totalUsd: '454463.85',
      avgRateInr: 63139,
      avgRateUsd: 756.81,
    },
  ],
  byMode: [{ name: 'AIR', totalInr: 96115485.5, rows: 42 }],
  byMaterialClass: [{ name: 'API', totalKg: 1210.25, rows: 35 }],
}

const SAMPLE_QUALITY: QualityResult = {
  stats: SAMPLE_STATS,
  duplicateRowCount: 2,
  duplicateInrImpact: '1450000',
  missingCurrencyRows: 1,
  withheldBuyerRows: 3,
  unknownStateRows: 4,
  sheetWarnings: [],
  fieldHealth: [],
}

const SAMPLE_ROWS: CanonicalTradeRow[] = [
  {
    id: 1,
    sheetId: 'sheet_exp_2026',
    sourceRow: 2,
    direction: 'EXPORT',
    chapter: '29',
    date: '2026-01-14',
    month: '2026-01',
    year: 2026,
    billNo: 'SB-9001',
    hsCode: '29419090',
    hs4: '2941',
    productDesc: "=CMD|' /C calc'!A0",
    materialClass: 'API',
    exporterName: 'SARV BIOLABS PRIVATE LIMITED',
    exporterCanonical: 'SARV BIOLABS PRIVATE LIMITED',
    exporterAddress: 'BADDI, HIMACHAL PRADESH',
    importerName: 'ANATOLIA PHARMA AS',
    importerCanonical: 'ANATOLIA PHARMA AS',
    importerAddress: 'ISTANBUL',
    isBuyerWithheld: false,
    indianParty: 'SARV BIOLABS PRIVATE LIMITED',
    foreignParty: 'ANATOLIA PHARMA AS',
    partnerCountry: 'TURKEY',
    region: 'EMEA',
    indianState: 'Himachal Pradesh',
    indianPort: 'DELHI AIR CARGO',
    foreignPort: 'ISTANBUL',
    mode: 'AIR',
    quantity: 50,
    unit: 'KGS',
    qtyKg: 50,
    invoiceCurrency: 'USD',
    unitRateFc: 900,
    totalValueFc: 45000,
    unitRateUsd: 900,
    totalValueUsd: 45000,
    unitRateInr: 75000,
    totalValueInr: 3750000,
    exchangeRateUsd: 83.33,
    drawback: 0,
    chaName: 'DHL GLOBAL',
    invoiceNo: 'INV-2026-001',
  },
]

const SAMPLE_HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'

describe('Executive Report Generators (V3)', () => {
  it('buildWordReport produces a valid .docx ZIP archive (> 5 KB)', async () => {
    const blob = await buildWordReport({
      title: 'Micafungin Sodium Market Summary 2026',
      subtitle: 'Export & Import Executive Overview',
      queryHash: SAMPLE_HASH,
      activeSheets: SAMPLE_SHEETS,
      directory: SAMPLE_DIRECTORY,
      overview: SAMPLE_OVERVIEW,
      quality: SAMPLE_QUALITY,
    })

    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(bytes.byteLength).toBeGreaterThan(5 * 1024)
    // ZIP magic bytes: 'P' (0x50), 'K' (0x4B)
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
  })

  it('buildPdfReport produces a valid vector PDF (%PDF- header, > 3 KB)', async () => {
    const blob = await buildPdfReport({
      title: 'Micafungin Sodium Market Summary 2026',
      subtitle: 'Export & Import Executive Overview',
      queryHash: SAMPLE_HASH,
      activeSheets: SAMPLE_SHEETS,
      directory: SAMPLE_DIRECTORY,
      overview: SAMPLE_OVERVIEW,
      quality: SAMPLE_QUALITY,
    })

    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(bytes.byteLength).toBeGreaterThan(3 * 1024)
    const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4])
    expect(header).toBe('%PDF-')
  })

  it('buildExcelReport produces a styled 4-sheet .xlsx workbook and neutralizes formula injection', async () => {
    const blob = await buildExcelReport({
      title: 'Atlas Executive Trade Report',
      queryHash: SAMPLE_HASH,
      activeSheets: SAMPLE_SHEETS,
      directory: SAMPLE_DIRECTORY,
      overview: SAMPLE_OVERVIEW,
      quality: SAMPLE_QUALITY,
      sampleRows: SAMPLE_ROWS,
    })

    const arrayBuf = await blob.arrayBuffer()
    const bytes = new Uint8Array(arrayBuf)
    // ZIP magic bytes 'PK'
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)

    // Re-load with ExcelJS and verify all 4 sheets + formula neutralization
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(arrayBuf)

    const sheetNames = wb.worksheets.map((ws) => ws.name)
    expect(sheetNames).toEqual([
      'Executive Summary',
      'Country Summary',
      'Product Breakdown',
      'Filtered Shipments',
    ])

    const shipSheet = wb.getWorksheet('Filtered Shipments')
    expect(shipSheet).toBeDefined()
    // Row 2, Col 6 is Product Description
    const productCellVal = String(shipSheet!.getRow(2).getCell(6).value ?? '')
    expect(productCellVal.startsWith("'")).toBe(true)
    expect(productCellVal).toBe("'=CMD|' /C calc'!A0")
  })
})
