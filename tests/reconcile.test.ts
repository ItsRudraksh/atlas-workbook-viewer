import { describe, expect, it } from 'vitest'
import {
  parseBillingRowsFromSheet,
  reconcileBillingWithCustoms,
} from '@/lib/reconcile'
import type { CanonicalTradeRow, InternalBillingRow } from '@/types/atlas'

function makeCustomsRow(overrides: Partial<CanonicalTradeRow> & { id: number }): CanonicalTradeRow {
  return {
    sheetId: 'sheet_1',
    sourceRow: overrides.id + 1,
    direction: 'EXPORT',
    chapter: '29',
    date: '2026-01-15',
    month: '2026-01',
    year: 2026,
    billNo: `SB-${overrides.id}`,
    hsCode: '29419090',
    hs4: '2941',
    productDesc: 'MICAFUNGIN SODIUM USP',
    materialClass: 'API',
    exporterName: 'SARV BIOLABS PRIVATE LIMITED',
    exporterCanonical: 'SARV BIOLABS PRIVATE LIMITED',
    exporterAddress: 'BADDI, HIMACHAL PRADESH',
    importerName: 'GLOBAL PHARMA GMBH',
    importerCanonical: 'GLOBAL PHARMA GMBH',
    importerAddress: 'BERLIN',
    isBuyerWithheld: false,
    indianParty: 'SARV BIOLABS PRIVATE LIMITED',
    foreignParty: 'GLOBAL PHARMA GMBH',
    partnerCountry: 'GERMANY',
    region: 'EMEA',
    indianState: 'Himachal Pradesh',
    indianPort: 'DELHI AIR CARGO',
    foreignPort: 'FRANKFURT',
    mode: 'AIR',
    quantity: 100,
    unit: 'KGS',
    qtyKg: 100,
    invoiceCurrency: 'USD',
    unitRateFc: 1000,
    totalValueFc: 100000,
    unitRateUsd: 1000,
    totalValueUsd: 100000,
    unitRateInr: 83000,
    totalValueInr: 8300000,
    exchangeRateUsd: 83,
    drawback: 0,
    chaName: 'DHL',
    invoiceNo: `INV-${overrides.id}`,
    ...overrides,
  }
}

describe('Billing vs. Customs Reconciliation Engine (V3)', () => {
  it('parses flexible spreadsheet column headers into InternalBillingRow[]', () => {
    const parsed = parseBillingRowsFromSheet([
      {
        'Inv No': 'SB/2026-001',
        'Invoice Date': '15/01/2026',
        Material: 'Paclitaxel USP',
        Customer: 'EuroMed AG',
        Destination: 'Switzerland',
        'Qty (kg)': '25.5',
        'Amount INR': '₹21,50,000',
        'Amount USD': '$25,800',
      },
      {
        'Inv No': '',
        Material: '',
      },
    ])

    expect(parsed).toHaveLength(1)
    expect(parsed[0]).toEqual({
      invoiceNo: 'SB/2026-001',
      date: '2026-01-15',
      productDesc: 'Paclitaxel USP',
      buyerName: 'EuroMed AG',
      country: 'Switzerland',
      qtyKg: 25.5,
      valueInr: 2150000,
      valueUsd: 25800,
    })
  })

  it('classifies matched, qty_variance, value_variance, billing_only, and customs_only accurately', () => {
    const customsRows: CanonicalTradeRow[] = [
      // 1. Exact invoice match (with formatting difference in dashes/spaces)
      makeCustomsRow({
        id: 101,
        invoiceNo: 'SB-2026-001',
        qtyKg: 100,
        totalValueInr: 1000000.1,
      }),
      // 2. Fallback match (no invoice on billing; matched by date ±5d + product token + qty <= 2%)
      makeCustomsRow({
        id: 102,
        invoiceNo: '',
        billNo: 'BL-102',
        date: '2026-01-18',
        productDesc: 'PACLITAXEL API USP GRADE',
        qtyKg: 50,
        totalValueInr: 500000,
      }),
      // 3. Qty variance (> 1% difference)
      makeCustomsRow({
        id: 103,
        invoiceNo: 'SB-2026-003',
        qtyKg: 100,
        totalValueInr: 2000000,
      }),
      // 4. Value variance (qty <= 1% diff, INR > 2% diff)
      makeCustomsRow({
        id: 104,
        invoiceNo: 'SB-2026-004',
        qtyKg: 100,
        totalValueInr: 2000000,
      }),
      // 5. Unmatched Sarv Biolabs customs row -> customs_only
      makeCustomsRow({
        id: 105,
        invoiceNo: 'SB-2026-005',
        qtyKg: 40,
        totalValueInr: 800000.2,
      }),
      // 6. Unmatched competitor customs row -> NOT flagged as Sarv customs_only
      makeCustomsRow({
        id: 106,
        invoiceNo: 'COMP-999',
        indianParty: 'HETERO LABS LIMITED',
        exporterCanonical: 'HETERO LABS LIMITED',
        exporterName: 'HETERO LABS LIMITED',
        qtyKg: 75,
        totalValueInr: 1500000,
      }),
    ]

    const billingRows: InternalBillingRow[] = [
      // Matched via normalized invoice (spaces/lowercase)
      {
        invoiceNo: ' sb 2026 001 ',
        date: '2026-01-15',
        productDesc: 'Micafungin Sodium',
        buyerName: 'Global Pharma',
        country: 'Germany',
        qtyKg: 100.5, // 0.5% diff -> within 1%
        valueInr: 1010000.2, // ~1% diff -> within 2%
        valueUsd: 12000,
      },
      // Matched via fallback (no invoiceNo, date +2 days, PACLITAXEL token, qty 50.5 -> 1% diff)
      {
        invoiceNo: '',
        date: '2026-01-20',
        productDesc: 'Paclitaxel Commercial Batch',
        buyerName: 'EuroMed',
        country: 'Germany',
        qtyKg: 50.4,
        valueInr: 505000,
        valueUsd: 6000,
      },
      // Qty variance (110 vs 100 -> 9.1% diff)
      {
        invoiceNo: 'SB-2026-003',
        date: '2026-01-15',
        productDesc: 'Micafungin Sodium',
        buyerName: 'Global Pharma',
        country: 'Germany',
        qtyKg: 110,
        valueInr: 2000000,
        valueUsd: 24000,
      },
      // Value variance (qty 100 vs 100, INR 2,200,000 vs 2,000,000 -> 9.1% diff)
      {
        invoiceNo: 'SB-2026-004',
        date: '2026-01-15',
        productDesc: 'Micafungin Sodium',
        buyerName: 'Global Pharma',
        country: 'Germany',
        qtyKg: 100,
        valueInr: 2200000,
        valueUsd: 26500,
      },
      // Billing only (no matching customs row)
      {
        invoiceNo: 'SB-2026-999',
        date: '2026-01-25',
        productDesc: 'Docetaxel Trihydrate',
        buyerName: 'Missing Customs Buyer',
        country: 'Brazil',
        qtyKg: 20,
        valueInr: 400000.3,
        valueUsd: 4800,
      },
    ]

    const result = reconcileBillingWithCustoms('jan-billing.xlsx', billingRows, customsRows)

    expect(result.fileName).toBe('jan-billing.xlsx')
    expect(result.totalBillingRows).toBe(5)
    expect(result.totalCustomsRows).toBe(6)
    expect(result.matchedCount).toBe(2)
    expect(result.qtyVarianceCount).toBe(1)
    expect(result.valueVarianceCount).toBe(1)
    expect(result.billingOnlyCount).toBe(1)
    expect(result.customsOnlyCount).toBe(1)

    // Exact Decimal.js totals:
    // Billing INR: 1010000.2 + 505000 + 2000000 + 2200000 + 400000.3 = 6115000.50
    expect(result.totalBillingInr).toBe('6115000.50')
    // Customs INR (matched + Sarv customs_only): 1000000.1 + 500000 + 2000000 + 2000000 + 800000.2 = 6300000.30
    expect(result.totalCustomsInr).toBe('6300000.30')

    const byStatus = new Map(result.rows.map((r) => [r.invoiceNo.trim(), r.status]))
    expect(byStatus.get('sb 2026 001')).toBe('matched')
    expect(byStatus.get('BL-102')).toBe('matched')
    expect(byStatus.get('SB-2026-003')).toBe('qty_variance')
    expect(byStatus.get('SB-2026-004')).toBe('value_variance')
    expect(byStatus.get('SB-2026-999')).toBe('billing_only')
    expect(byStatus.get('SB-2026-005')).toBe('customs_only')
  })
})
