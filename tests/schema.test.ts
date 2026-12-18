import { describe, expect, it } from 'vitest'
import {
  canonicalizeParty,
  classifyMaterial,
  computeOutlierProtectedRate,
  extractIndianState,
  isWithheldBuyer,
  normalizeUnitKg,
} from '@/lib/schema'
import type { CanonicalTradeRow } from '@/types/atlas'

function makeRow(overrides: Partial<CanonicalTradeRow>): CanonicalTradeRow {
  return {
    id: 1,
    sheetId: 's1',
    sourceRow: 1,
    direction: 'IMPORT',
    chapter: '29',
    date: '2024-06-15',
    month: '2024-06',
    year: 2024,
    billNo: 'B1',
    hsCode: '29419090',
    hs4: '2941',
    productDesc: 'MICAFUNGIN SODIUM',
    materialClass: 'API',
    exporterName: 'SUPPLIER',
    exporterCanonical: 'SUPPLIER',
    exporterAddress: '',
    importerName: 'BUYER',
    importerCanonical: 'BUYER',
    importerAddress: '',
    isBuyerWithheld: false,
    indianParty: 'BUYER',
    foreignParty: 'SUPPLIER',
    partnerCountry: 'CHINA',
    region: 'ASIA',
    indianState: 'Telangana',
    indianPort: 'HYDERABAD AIR',
    foreignPort: 'SHANGHAI',
    mode: 'AIR',
    quantity: 5,
    unit: 'KGS',
    qtyKg: 5,
    invoiceCurrency: 'USD',
    unitRateFc: 60000,
    totalValueFc: 300000,
    unitRateUsd: 60000,
    totalValueUsd: 300000,
    unitRateInr: null,
    totalValueInr: null,
    exchangeRateUsd: null,
    drawback: null,
    chaName: '',
    invoiceNo: '',
    ...overrides,
  }
}

describe('Atlas V1 Schema Normalization & Benchmarks', () => {
  it('canonicalizes known Indian pharma entity aliases', () => {
    expect(canonicalizeParty('SARV BIO LABS PRIVATE LIMITED')).toBe('SARV BIOLABS PRIVATE LIMITED')
    expect(canonicalizeParty('Sarv Biolabs Pvt. Ltd.')).toBe('SARV BIOLABS PRIVATE LIMITED')
    expect(canonicalizeParty('SARV BIO LABS')).toBe('SARV BIOLABS PRIVATE LIMITED')

    expect(canonicalizeParty('INDIA GLYCOLS LIMITED')).toBe('INDIA GLYCOLS LIMITED (ENATURE)')
    expect(canonicalizeParty('India Glycols Ltd.')).toBe('INDIA GLYCOLS LIMITED (ENATURE)')
    expect(canonicalizeParty('ENATURE')).toBe('INDIA GLYCOLS LIMITED (ENATURE)')

    expect(canonicalizeParty('SUMAR BIOTECH LLP')).toBe('SUMAR BIOTECH LLP')
    expect(canonicalizeParty('SMAR BIOTECH LLP')).toBe('SUMAR BIOTECH LLP')
    expect(canonicalizeParty('SUMAR BIOTECH')).toBe('SUMAR BIOTECH LLP')

    // Prototype pollution safety on party lookup
    expect(canonicalizeParty('__proto__')).toBe('__PROTO__')
    expect(canonicalizeParty('constructor')).toBe('CONSTRUCTOR')
  })

  it('detects withheld TO THE ORDER buyers', () => {
    expect(isWithheldBuyer('')).toBe(true)
    expect(isWithheldBuyer('TO THE ORDER')).toBe(true)
    expect(isWithheldBuyer('TO ORDER OF BANK')).toBe(true)
    expect(isWithheldBuyer('M/S. TO THE ORDER')).toBe(true)
    expect(isWithheldBuyer('M/S TO-ORDER')).toBe(true)
    expect(isWithheldBuyer('ABDI IBRAHIM ILAC SANAYI')).toBe(false)
  })

  it('extracts Indian states from addresses and PIN prefixes', () => {
    expect(extractIndianState('VILLAGE KALA AMB, HIMACHAL PRADESH')).toBe('Himachal Pradesh')
    expect(extractIndianState('PLOT 12, ANKLESHWAR, GUJARAT 393002')).toBe('Gujarat')
    expect(extractIndianState('BANJARA HILLS, HYDERABAD')).toBe('Telangana')
    expect(extractIndianState('INDUSTRIAL AREA, 140507')).toBe('Punjab')
    expect(extractIndianState('SECTOR 17, 160017')).toBe('Chandigarh')
    expect(extractIndianState('PLOT 9, 400001')).toBe('Maharashtra')
    expect(extractIndianState('UNKNOWN FOREIGN ADDRESS')).toBe('State unknown')
  })

  it('normalizes KGS/GMS/MT to kg and returns null for NOS/MGS', () => {
    expect(normalizeUnitKg(152, 'KGS')).toBe(152)
    expect(normalizeUnitKg(250, 'GMS')).toBeCloseTo(0.25, 6)
    expect(normalizeUnitKg(2.5, 'MT')).toBe(2500)
    expect(normalizeUnitKg(100, 'NOS')).toBeNull()
    expect(normalizeUnitKg(500, 'MGS')).toBeNull()
    expect(normalizeUnitKg(null, 'KGS')).toBeNull()
  })

  it('classifies API vs INTERMEDIATE vs IMPURITY_STD accurately', () => {
    expect(classifyMaterial('THIOCOLCHICOSIDE EP/IP', 'KGS')).toBe('API')
    expect(classifyMaterial('MICAFUNGIN SODIUM API', 'KGS')).toBe('API')
    expect(classifyMaterial('FR179642 INTERMEDIATE FOR MICAFUNGIN', 'KGS')).toBe('INTERMEDIATE')
    expect(classifyMaterial('10-DAB III CRUDE', 'KGS')).toBe('INTERMEDIATE')
    expect(classifyMaterial('MICAFUNGIN IMPURITY A WORKING STD', 'GMS')).toBe('IMPURITY_STD')
    expect(classifyMaterial('MICAFUNGIN SODIUM', 'MGS')).toBe('IMPURITY_STD')
    expect(classifyMaterial('MICAFUNGIN SODIUM', 'NOS')).toBe('IMPURITY_STD')
  })

  it('excludes extreme rate outliers (reproducing Micafungin Row 17 $100/kg vs $50k-$92k/kg)', () => {
    const rows: CanonicalTradeRow[] = [
      makeRow({ id: 1, qtyKg: 5, totalValueUsd: 260_000, unitRateUsd: 52_000 }),
      makeRow({ id: 2, qtyKg: 10, totalValueUsd: 580_000, unitRateUsd: 58_000 }),
      makeRow({ id: 3, qtyKg: 4, totalValueUsd: 248_000, unitRateUsd: 62_000 }),
      makeRow({ id: 4, qtyKg: 2, totalValueUsd: 184_000, unitRateUsd: 92_000 }),
      // Row 17 style outlier: $100/kg
      makeRow({ id: 17, qtyKg: 5, totalValueUsd: 500, unitRateUsd: 100 }),
      // Zero-qty excluded row
      makeRow({ id: 18, qtyKg: null, unit: 'NOS', quantity: 2, totalValueUsd: 1000 }),
    ]

    const summary = computeOutlierProtectedRate(rows)
    expect(summary).not.toBeNull()
    expect(summary!.validRows).toBe(4)
    expect(summary!.outlierRows).toBe(1)
    expect(summary!.excludedRows).toBe(1)
    expect(summary!.minUsd).toBe(52_000)
    expect(summary!.maxUsd).toBe(92_000)
    // Weighted avg of the 4 valid rows: (260k+580k+248k+184k) / (5+10+4+2) = 1,272,000 / 21 = 60,571.43
    expect(summary!.weightedAvgUsd).toBeCloseTo(1_272_000 / 21, 1)
  })
})
