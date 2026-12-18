import Decimal from 'decimal.js'
import * as XLSX from 'xlsx'
import type {
  CanonicalTradeRow,
  InternalBillingRow,
  ReconciliationMatchRow,
  ReconciliationResult,
  ReconciliationStatus,
} from '@/types/atlas'
import { isSarvParty } from '@/lib/portfolio'

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickField(
  normalizedRow: Record<string, unknown>,
  candidates: string[],
): unknown {
  for (const c of candidates) {
    if (c in normalizedRow && normalizedRow[c] !== '' && normalizedRow[c] !== null && normalizedRow[c] !== undefined) {
      return normalizedRow[c]
    }
  }
  // Substring fallback for slightly variant headers
  const keys = Object.keys(normalizedRow)
  for (const c of candidates) {
    const found = keys.find((k) => k === c || k.startsWith(`${c} `) || k.endsWith(` ${c}`))
    if (found && normalizedRow[found] !== '' && normalizedRow[found] !== null && normalizedRow[found] !== undefined) {
      return normalizedRow[found]
    }
  }
  return undefined
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') return Number.isFinite(val) ? val : null
  const cleaned = String(val)
    .replace(/[₹$,\s]/g, '')
    .replace(/^(INR|USD)/i, '')
    .trim()
  if (!cleaned) return null
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : null
}

function parseDateIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return ''
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 80000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569)
    const dt = new Date(utcDays * 86400 * 1000)
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10)
    }
  }
  const str = String(val).trim()
  if (!str) return ''
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str)
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`
  }
  const parsed = Date.parse(str)
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10)
  }
  return str
}

function normalizeInvoice(inv: string | null | undefined): string {
  if (!inv) return ''
  return inv.trim().toUpperCase().replace(/[\s\-_/]+/g, '')
}

function extractProductTokens(desc: string): Set<string> {
  const stopWords = new Set(['THE', 'AND', 'FOR', 'WITH', 'API', 'USP', 'EP', 'BP', 'IP', 'GRADE', 'PACK', 'KGS', 'QTY'])
  const tokens = desc
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t))
  return new Set(tokens)
}

function hasProductOverlap(a: string, b: string): boolean {
  const ta = extractProductTokens(a)
  const tb = extractProductTokens(b)
  if (ta.size === 0 || tb.size === 0) return false
  for (const tok of ta) {
    if (tb.has(tok)) return true
  }
  return false
}

function dateDiffDays(isoA: string, isoB: string): number | null {
  if (!isoA || !isoB) return null
  const tA = Date.parse(isoA)
  const tB = Date.parse(isoB)
  if (Number.isNaN(tA) || Number.isNaN(tB)) return null
  return Math.abs(tA - tB) / 86_400_000
}

function relativeDiff(a: number | null, b: number | null): number {
  if (a === null || b === null) return 0
  if (a === 0 && b === 0) return 0
  const denom = Math.max(Math.abs(a), Math.abs(b))
  if (denom === 0) return 0
  return Math.abs(a - b) / denom
}

/**
 * Flexibly maps raw spreadsheet rows into canonical InternalBillingRow records.
 */
export function parseBillingRowsFromSheet(rawRows: Record<string, unknown>[]): InternalBillingRow[] {
  const results: InternalBillingRow[] = []

  for (const raw of rawRows) {
    if (!raw || typeof raw !== 'object') continue
    const norm: Record<string, unknown> = Object.create(null)
    for (const [k, v] of Object.entries(raw)) {
      const nk = normalizeHeader(k)
      if (nk) norm[nk] = v
    }

    const invoiceNo = String(
      pickField(norm, [
        'invoice no',
        'bill no',
        'inv no',
        'invoice number',
        'bill number',
        'invoice',
        'inv',
        'ref no',
      ]) ?? '',
    ).trim()

    const date = parseDateIso(
      pickField(norm, ['date', 'invoice date', 'inv date', 'bill date', 'shipment date']),
    )

    const productDesc = String(
      pickField(norm, [
        'product',
        'material',
        'description',
        'product description',
        'item',
        'item description',
        'material name',
      ]) ?? '',
    ).trim()

    const buyerName = String(
      pickField(norm, [
        'buyer',
        'customer',
        'party',
        'consignee',
        'buyer name',
        'customer name',
        'importer',
      ]) ?? '',
    ).trim()

    const country = String(
      pickField(norm, ['country', 'destination', 'destination country', 'partner country']) ?? '',
    ).trim()

    const qtyKg = parseNumeric(
      pickField(norm, ['qty kg', 'quantity kg', 'qty', 'quantity', 'weight kg', 'net weight']),
    )

    const valueInr = parseNumeric(
      pickField(norm, [
        'value inr',
        'amount inr',
        'total inr',
        'inr value',
        'invoice value inr',
        'fob inr',
        'taxable value',
      ]),
    )

    const valueUsd = parseNumeric(
      pickField(norm, ['value usd', 'amount usd', 'total usd', 'usd value', 'invoice value usd', 'fob usd']),
    )

    // Skip blank trailing rows
    if (!invoiceNo && !productDesc && !buyerName && qtyKg === null && valueInr === null) {
      continue
    }

    results.push({
      invoiceNo,
      date,
      productDesc,
      buyerName,
      country,
      qtyKg,
      valueInr,
      valueUsd,
    })
  }

  return results
}

/**
 * Reconciles internal billing rows against filtered customs records.
 * Primary join: normalized invoice number (uppercase, stripped spaces/dashes).
 * Fallback join: date (±5 days) + product token overlap + qtyKg within 2%.
 */
export function reconcileBillingWithCustoms(
  fileName: string,
  billingRows: InternalBillingRow[],
  customsRows: CanonicalTradeRow[],
): ReconciliationResult {
  const byInvoice = new Map<string, CanonicalTradeRow[]>()
  for (const c of customsRows) {
    const keys = new Set<string>()
    const invKey = normalizeInvoice(c.invoiceNo)
    const billKey = normalizeInvoice(c.billNo)
    if (invKey) keys.add(invKey)
    if (billKey) keys.add(billKey)
    for (const k of keys) {
      const list = byInvoice.get(k)
      if (list) list.push(c)
      else byInvoice.set(k, [c])
    }
  }

  const matchedCustomsIds = new Set<number>()
  const matchRows: ReconciliationMatchRow[] = []

  let matchedCount = 0
  let qtyVarianceCount = 0
  let valueVarianceCount = 0
  let billingOnlyCount = 0
  let customsOnlyCount = 0

  let totalBillingKg = 0
  let totalCustomsKg = 0
  let totalBillingInrDec = new Decimal(0)
  let totalCustomsInrDec = new Decimal(0)

  for (let i = 0; i < billingRows.length; i++) {
    const b = billingRows[i]
    if (b.qtyKg !== null && Number.isFinite(b.qtyKg)) totalBillingKg += b.qtyKg
    if (b.valueInr !== null && Number.isFinite(b.valueInr)) {
      totalBillingInrDec = totalBillingInrDec.plus(b.valueInr)
    }

    const normInv = normalizeInvoice(b.invoiceNo)
    let matchedCustoms: CanonicalTradeRow | null = null

    // 1. Primary join by normalized invoice/bill number
    if (normInv) {
      const candidates = byInvoice.get(normInv)
      if (candidates) {
        matchedCustoms = candidates.find((c) => !matchedCustomsIds.has(c.id)) ?? null
      }
    }

    // 2. Fallback join by date (±5 days) + product token + qtyKg within 2% when invoice number is absent
    if (!matchedCustoms && !normInv) {
      for (const c of customsRows) {
        if (matchedCustomsIds.has(c.id)) continue
        const days = dateDiffDays(b.date, c.date)
        if (days === null || days > 5) continue
        if (!hasProductOverlap(b.productDesc, c.productDesc)) continue
        if (b.qtyKg === null || c.qtyKg === null) continue
        if (relativeDiff(b.qtyKg, c.qtyKg) <= 0.02) {
          matchedCustoms = c
          break
        }
      }
    }

    if (!matchedCustoms) {
      billingOnlyCount++
      matchRows.push({
        id: `rec_b_${i}`,
        invoiceNo: b.invoiceNo || `ROW-${i + 1}`,
        status: 'billing_only',
        billingDate: b.date,
        customsDate: '',
        productDesc: b.productDesc,
        buyerName: b.buyerName,
        country: b.country,
        billingQtyKg: b.qtyKg,
        customsQtyKg: null,
        qtyDiffKg: null,
        billingInr: b.valueInr,
        customsInr: null,
        valueDiffInr: null,
        customsRowId: null,
      })
      continue
    }

    matchedCustomsIds.add(matchedCustoms.id)
    if (matchedCustoms.qtyKg !== null && Number.isFinite(matchedCustoms.qtyKg)) {
      totalCustomsKg += matchedCustoms.qtyKg
    }
    if (matchedCustoms.totalValueInr !== null && Number.isFinite(matchedCustoms.totalValueInr)) {
      totalCustomsInrDec = totalCustomsInrDec.plus(matchedCustoms.totalValueInr)
    }

    const qtyPct = relativeDiff(b.qtyKg, matchedCustoms.qtyKg)
    const inrPct = relativeDiff(b.valueInr, matchedCustoms.totalValueInr)

    let status: ReconciliationStatus = 'matched'
    if (qtyPct > 0.01) {
      status = 'qty_variance'
      qtyVarianceCount++
    } else if (inrPct > 0.02) {
      status = 'value_variance'
      valueVarianceCount++
    } else {
      status = 'matched'
      matchedCount++
    }

    const qtyDiffKg =
      b.qtyKg !== null && matchedCustoms.qtyKg !== null
        ? Number((b.qtyKg - matchedCustoms.qtyKg).toFixed(4))
        : null

    const valueDiffInr =
      b.valueInr !== null && matchedCustoms.totalValueInr !== null
        ? new Decimal(b.valueInr).minus(matchedCustoms.totalValueInr).toDecimalPlaces(2).toNumber()
        : null

    matchRows.push({
      id: `rec_m_${i}_${matchedCustoms.id}`,
      invoiceNo: b.invoiceNo || matchedCustoms.invoiceNo || matchedCustoms.billNo || `ROW-${i + 1}`,
      status,
      billingDate: b.date,
      customsDate: matchedCustoms.date,
      productDesc: b.productDesc || matchedCustoms.productDesc,
      buyerName: b.buyerName || matchedCustoms.foreignParty,
      country: b.country || matchedCustoms.partnerCountry,
      billingQtyKg: b.qtyKg,
      customsQtyKg: matchedCustoms.qtyKg,
      qtyDiffKg,
      billingInr: b.valueInr,
      customsInr: matchedCustoms.totalValueInr,
      valueDiffInr,
      customsRowId: matchedCustoms.id,
    })
  }

  // Flag unmatched Sarv Biolabs customs rows as 'customs_only'
  for (const c of customsRows) {
    if (matchedCustomsIds.has(c.id)) continue
    const isSarv =
      isSarvParty(c.indianParty) ||
      isSarvParty(c.exporterCanonical) ||
      isSarvParty(c.importerCanonical)
    if (!isSarv) continue

    customsOnlyCount++
    if (c.qtyKg !== null && Number.isFinite(c.qtyKg)) {
      totalCustomsKg += c.qtyKg
    }
    if (c.totalValueInr !== null && Number.isFinite(c.totalValueInr)) {
      totalCustomsInrDec = totalCustomsInrDec.plus(c.totalValueInr)
    }

    matchRows.push({
      id: `rec_c_${c.id}`,
      invoiceNo: c.invoiceNo || c.billNo || `CUSTOMS-${c.id}`,
      status: 'customs_only',
      billingDate: '',
      customsDate: c.date,
      productDesc: c.productDesc,
      buyerName: c.foreignParty,
      country: c.partnerCountry,
      billingQtyKg: null,
      customsQtyKg: c.qtyKg,
      qtyDiffKg: null,
      billingInr: null,
      customsInr: c.totalValueInr,
      valueDiffInr: null,
      customsRowId: c.id,
    })
  }

  return {
    fileName,
    reconciledAt: new Date().toISOString(),
    totalBillingRows: billingRows.length,
    totalCustomsRows: customsRows.length,
    matchedCount,
    qtyVarianceCount,
    valueVarianceCount,
    billingOnlyCount,
    customsOnlyCount,
    totalBillingKg: Number(totalBillingKg.toFixed(4)),
    totalCustomsKg: Number(totalCustomsKg.toFixed(4)),
    totalBillingInr: totalBillingInrDec.toFixed(2),
    totalCustomsInr: totalCustomsInrDec.toFixed(2),
    rows: matchRows,
  }
}

/**
 * Parses an uploaded Excel (.xlsx/.xls) or CSV internal billing file.
 */
export async function parseBillingFile(file: File): Promise<InternalBillingRow[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName]
    if (!sheet) continue
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
    if (rawRows.length > 0) {
      const parsed = parseBillingRowsFromSheet(rawRows)
      if (parsed.length > 0) return parsed
    }
  }
  return []
}
