import type {
  CanonicalTradeRow,
  MaterialClass,
  RateSummary,
  TradeChapter,
  TradeDirection,
} from '@/types/atlas'
import { toNullProtoMap } from '@/lib/security'

/**
 * Null-prototype map of known entity spelling variants to canonical names.
 * Keys are uppercase, whitespace-collapsed, punctuation-stripped forms.
 */
export const KNOWN_ENTITY_ALIASES: Record<string, string> = Object.assign(
  toNullProtoMap<string>(),
  {
    'SARV BIO LABS PRIVATE LIMITED': 'SARV BIOLABS PRIVATE LIMITED',
    'SARV BIOLABS PVT LTD': 'SARV BIOLABS PRIVATE LIMITED',
    'SARV BIOLABS PRIVATE LIMITED': 'SARV BIOLABS PRIVATE LIMITED',
    'SARV BIO LABS PVT LTD': 'SARV BIOLABS PRIVATE LIMITED',
    'SARV BIO LABS': 'SARV BIOLABS PRIVATE LIMITED',
    'SARV BIOLABS': 'SARV BIOLABS PRIVATE LIMITED',

    'INDIA GLYCOLS LIMITED': 'INDIA GLYCOLS LIMITED (ENATURE)',
    'INDIA GLYCOLS LTD': 'INDIA GLYCOLS LIMITED (ENATURE)',
    'INDIA GLYCOLS': 'INDIA GLYCOLS LIMITED (ENATURE)',
    ENATURE: 'INDIA GLYCOLS LIMITED (ENATURE)',
    'ENATURE INDIA GLYCOLS': 'INDIA GLYCOLS LIMITED (ENATURE)',
    'INDIA GLYCOLS LIMITED ENATURE': 'INDIA GLYCOLS LIMITED (ENATURE)',

    'SUMAR BIOTECH LLP': 'SUMAR BIOTECH LLP',
    'SMAR BIOTECH LLP': 'SUMAR BIOTECH LLP',
    'SUMAR BIOTECH': 'SUMAR BIOTECH LLP',

    'HETERO LABS LIMITED': 'HETERO LABS LIMITED',
    'HETERO LABS LTD': 'HETERO LABS LIMITED',
    'HETERO DRUGS LIMITED': 'HETERO DRUGS LIMITED',
    'HETERO DRUGS LTD': 'HETERO DRUGS LIMITED',
    'HETERO CHEMICALS': 'HETERO CHEMICALS',
    'HETERO HEALTHCARE': 'HETERO HEALTHCARE LIMITED',
    'HETERO HEALTHCARE LIMITED': 'HETERO HEALTHCARE LIMITED',
    'HETERO HEALTHCARE LTD': 'HETERO HEALTHCARE LIMITED',

    'MSN LABORATORIES PRIVATE LIMITED': 'MSN LABORATORIES PRIVATE LIMITED',
    'MSN LABORATORIES PVT LTD': 'MSN LABORATORIES PRIVATE LIMITED',
    'MSN PHARMACHEM': 'MSN PHARMACHEM PRIVATE LIMITED',
    'MSN PHARMACHEM PRIVATE LIMITED': 'MSN PHARMACHEM PRIVATE LIMITED',
    'MSN PHARMACHEM PVT LTD': 'MSN PHARMACHEM PRIVATE LIMITED',
    'MSN LIFE SCIENCES': 'MSN LIFE SCIENCES PRIVATE LIMITED',
    'MSN LIFE SCIENCES PRIVATE LIMITED': 'MSN LIFE SCIENCES PRIVATE LIMITED',
    'MSN LIFE SCIENCES PVT LTD': 'MSN LIFE SCIENCES PRIVATE LIMITED',
    'MSN ORGANICS': 'MSN ORGANICS PRIVATE LIMITED',
    'MSN ORGANICS PRIVATE LIMITED': 'MSN ORGANICS PRIVATE LIMITED',
    'MSN ORGANICS PVT LTD': 'MSN ORGANICS PRIVATE LIMITED',
  },
)

/**
 * Normalizes company/party names to canonical uppercase form with alias resolution.
 * Safe against prototype pollution via null-prototype lookup.
 */
export function canonicalizeParty(raw: string): string {
  if (!raw) return ''
  let s = raw.trim().toUpperCase().replace(/\s+/g, ' ')
  if (!s) return ''

  // Direct alias lookup before suffix rewriting
  const strippedPunct = s.replace(/[.,()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (strippedPunct in KNOWN_ENTITY_ALIASES) {
    return KNOWN_ENTITY_ALIASES[strippedPunct]
  }

  // Normalize common Indian & international corporate suffix variants
  s = s
    .replace(/\bPVT\.?\s*LTD\.?$/i, 'PRIVATE LIMITED')
    .replace(/\bP\.?\s*LTD\.?$/i, 'PRIVATE LIMITED')
    .replace(/\bPRIVATE\s+LTD\.?$/i, 'PRIVATE LIMITED')
    .replace(/\bLTD\.?$/i, 'LIMITED')
    .replace(/\bL\.L\.P\.?$/i, 'LLP')
    .replace(/\s+/g, ' ')
    .trim()

  const normalizedKey = s.replace(/[.,()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (normalizedKey in KNOWN_ENTITY_ALIASES) {
    return KNOWN_ENTITY_ALIASES[normalizedKey]
  }

  return s
}

const WITHHELD_RE = /^(M\s*\/\s*S\.?\s*)?TO[\s-]+(THE[\s-]+)?ORDER\b/i

/**
 * Returns true if the buyer/importer name is blank or a "TO THE ORDER" withheld consignee.
 */
export function isWithheldBuyer(name: string): boolean {
  const trimmed = (name || '').trim()
  if (!trimmed) return true
  return WITHHELD_RE.test(trimmed)
}

// All 28 Indian states + 8 UTs with common spelling variants & major industrial city fallbacks.
// Checked via linear-time substring + word-boundary scan (zero regex backtracking, F-03).
const STATE_KEYWORDS: readonly [string, string][] = [
  // Multi-word / specific states first to avoid partial shadowing
  ['ANDHRA PRADESH', 'Andhra Pradesh'],
  ['ARUNACHAL PRADESH', 'Arunachal Pradesh'],
  ['HIMACHAL PRADESH', 'Himachal Pradesh'],
  ['MADHYA PRADESH', 'Madhya Pradesh'],
  ['UTTAR PRADESH', 'Uttar Pradesh'],
  ['WEST BENGAL', 'West Bengal'],
  ['TAMIL NADU', 'Tamil Nadu'],
  ['TAMILNADU', 'Tamil Nadu'],
  ['JAMMU AND KASHMIR', 'Jammu & Kashmir'],
  ['JAMMU & KASHMIR', 'Jammu & Kashmir'],
  ['ANDAMAN AND NICOBAR', 'Andaman & Nicobar Islands'],
  ['DADRA AND NAGAR HAVELI', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['DAMAN AND DIU', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['DAMAN', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['SILVASSA', 'Dadra & Nagar Haveli and Daman & Diu'],

  // Single-word states & UTs
  ['MAHARASHTRA', 'Maharashtra'],
  ['GUJARAT', 'Gujarat'],
  ['TELANGANA', 'Telangana'],
  ['KARNATAKA', 'Karnataka'],
  ['UTTARAKHAND', 'Uttarakhand'],
  ['UTTARANCHAL', 'Uttarakhand'],
  ['PUNJAB', 'Punjab'],
  ['HARYANA', 'Haryana'],
  ['RAJASTHAN', 'Rajasthan'],
  ['KERALA', 'Kerala'],
  ['ODISHA', 'Odisha'],
  ['ORISSA', 'Odisha'],
  ['BIHAR', 'Bihar'],
  ['JHARKHAND', 'Jharkhand'],
  ['CHHATTISGARH', 'Chhattisgarh'],
  ['ASSAM', 'Assam'],
  ['GOA', 'Goa'],
  ['TRIPURA', 'Tripura'],
  ['MEGHALAYA', 'Meghalaya'],
  ['MANIPUR', 'Manipur'],
  ['NAGALAND', 'Nagaland'],
  ['MIZORAM', 'Mizoram'],
  ['SIKKIM', 'Sikkim'],
  ['NEW DELHI', 'Delhi'],
  ['DELHI', 'Delhi'],
  ['CHANDIGARH', 'Chandigarh'],
  ['PUDUCHERRY', 'Puducherry'],
  ['PONDICHERRY', 'Puducherry'],
  ['LADAKH', 'Ladakh'],
  ['LAKSHADWEEP', 'Lakshadweep'],

  // Major Indian pharma/trade hub cities as fallback before PIN
  ['MUMBAI', 'Maharashtra'],
  ['NAVI MUMBAI', 'Maharashtra'],
  ['THANE', 'Maharashtra'],
  ['PUNE', 'Maharashtra'],
  ['AURANGABAD', 'Maharashtra'],
  ['NASHIK', 'Maharashtra'],
  ['HYDERABAD', 'Telangana'],
  ['SECUNDERABAD', 'Telangana'],
  ['MEDCHAL', 'Telangana'],
  ['SANGAREDDY', 'Telangana'],
  ['AHMEDABAD', 'Gujarat'],
  ['VADODARA', 'Gujarat'],
  ['BARODA', 'Gujarat'],
  ['SURAT', 'Gujarat'],
  ['ANKLESHWAR', 'Gujarat'],
  ['VAPI', 'Gujarat'],
  ['BHARUCH', 'Gujarat'],
  ['BENGALURU', 'Karnataka'],
  ['BANGALORE', 'Karnataka'],
  ['CHENNAI', 'Tamil Nadu'],
  ['COIMBATORE', 'Tamil Nadu'],
  ['VISAKHAPATNAM', 'Andhra Pradesh'],
  ['VIZAG', 'Andhra Pradesh'],
  ['VIJAYAWADA', 'Andhra Pradesh'],
  ['KOLKATA', 'West Bengal'],
  ['BADDI', 'Himachal Pradesh'],
  ['SOLAN', 'Himachal Pradesh'],
  ['PAONTA SAHIB', 'Himachal Pradesh'],
  ['DEHRADUN', 'Uttarakhand'],
  ['HARIDWAR', 'Uttarakhand'],
  ['KASHIPUR', 'Uttarakhand'],
  ['RUDRAPUR', 'Uttarakhand'],
  ['ROORKEE', 'Uttarakhand'],
  ['GURUGRAM', 'Haryana'],
  ['GURGAON', 'Haryana'],
  ['FARIDABAD', 'Haryana'],
  ['PANCHKULA', 'Haryana'],
  ['NOIDA', 'Uttar Pradesh'],
  ['GHAZIABAD', 'Uttar Pradesh'],
  ['LUCKNOW', 'Uttar Pradesh'],
  ['KANPUR', 'Uttar Pradesh'],
  ['LUDHIANA', 'Punjab'],
  ['MOHALI', 'Punjab'],
  ['AMRITSAR', 'Punjab'],
  ['DERABASSI', 'Punjab'],
  ['INDORE', 'Madhya Pradesh'],
  ['BHOPAL', 'Madhya Pradesh'],
  ['JAIPUR', 'Rajasthan'],
  ['BHIWADI', 'Rajasthan'],
  ['KOCHI', 'Kerala'],
  ['COCHIN', 'Kerala'],
]

function isWordChar(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 48 && code <= 57) // A-Z or 0-9
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  let start = 0
  while (start <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, start)
    if (idx === -1) return false
    const beforeOk = idx === 0 || !isWordChar(haystack.charCodeAt(idx - 1))
    const afterIdx = idx + needle.length
    const afterOk = afterIdx === haystack.length || !isWordChar(haystack.charCodeAt(afterIdx))
    if (beforeOk && afterOk) return true
    start = idx + 1
  }
  return false
}

function stateFromPinPrefix(prefix2: number): string | null {
  if (prefix2 === 11) return 'Delhi'
  if (prefix2 === 12 || prefix2 === 13) return 'Haryana'
  if (prefix2 === 14 || prefix2 === 15) return 'Punjab'
  if (prefix2 === 16) return 'Chandigarh'
  if (prefix2 === 17) return 'Himachal Pradesh'
  if (prefix2 === 18 || prefix2 === 19) return 'Jammu & Kashmir'
  if (prefix2 === 24 || prefix2 === 26) return 'Uttarakhand'
  if (prefix2 >= 20 && prefix2 <= 28) return 'Uttar Pradesh'
  if (prefix2 >= 30 && prefix2 <= 34) return 'Rajasthan'
  if (prefix2 >= 36 && prefix2 <= 39) return 'Gujarat'
  if (prefix2 >= 40 && prefix2 <= 44) return 'Maharashtra'
  if (prefix2 >= 45 && prefix2 <= 48) return 'Madhya Pradesh'
  if (prefix2 === 49) return 'Chhattisgarh'
  if (prefix2 === 50) return 'Telangana'
  if (prefix2 >= 51 && prefix2 <= 53) return 'Andhra Pradesh'
  if (prefix2 >= 56 && prefix2 <= 59) return 'Karnataka'
  if (prefix2 >= 60 && prefix2 <= 64) return 'Tamil Nadu'
  if (prefix2 >= 67 && prefix2 <= 69) return 'Kerala'
  if (prefix2 >= 70 && prefix2 <= 74) return 'West Bengal'
  if (prefix2 >= 75 && prefix2 <= 77) return 'Odisha'
  if (prefix2 === 78) return 'Assam'
  if (prefix2 >= 80 && prefix2 <= 85) return 'Bihar'
  return null
}

/**
 * Linear-time Indian state extractor (ReDoS-free, F-03).
 * Matches state/UT names, major industrial hubs, and falls back to 6-digit PIN code prefix.
 */
export function extractIndianState(address: string): string {
  if (!address) return 'State unknown'
  // Limit scan length for adversarial inputs
  const upper = address.slice(0, 1024).toUpperCase()

  for (let i = 0; i < STATE_KEYWORDS.length; i++) {
    const [kw, label] = STATE_KEYWORDS[i]
    if (containsWholePhrase(upper, kw)) {
      return label
    }
  }

  // Linear scan for standalone 6-digit Indian PIN code (100000–859999)
  let runStart = -1
  for (let i = 0; i <= upper.length; i++) {
    const code = i < upper.length ? upper.charCodeAt(i) : 0
    const isDigit = code >= 48 && code <= 57
    if (isDigit) {
      if (runStart === -1) runStart = i
    } else if (runStart !== -1) {
      const len = i - runStart
      if (len === 6) {
        const prefix2 = Number(upper.slice(runStart, runStart + 2))
        const mapped = stateFromPinPrefix(prefix2)
        if (mapped) return mapped
      }
      runStart = -1
    }
  }

  return 'State unknown'
}

/**
 * Normalizes weight units (KGS, GMS, MT) to kilograms.
 * Returns null for count/discrete units (NOS, PCS, UNT, MGS, etc.).
 */
export function normalizeUnitKg(qty: number | null, unit: string): number | null {
  if (qty === null || !Number.isFinite(qty)) return null
  const u = (unit || '').trim().toUpperCase()
  if (u === 'KGS' || u === 'KG' || u === 'KILOGRAM' || u === 'KILOGRAMS') {
    return qty
  }
  if (u === 'GMS' || u === 'GM' || u === 'G' || u === 'GRAM' || u === 'GRAMS') {
    return qty / 1000
  }
  if (u === 'MT' || u === 'MTS' || u === 'TON' || u === 'TONS' || u === 'TONNE' || u === 'TONNES') {
    return qty * 1000
  }
  return null
}

const IMPURITY_KEYWORDS = [
  'IMPURIT',
  'WORKING STD',
  'REF STD',
  'REFERENCE STD',
  'REFERENCE STANDARD',
  'ANALYTICAL STD',
  'LAB USE',
  'FOR R&D',
  'R & D',
  'SAMPLE',
  'FOC',
  'FREE OF COST',
  'NO COMMERCIAL VALUE',
]

const INTERMEDIATE_KEYWORDS = [
  'INTERMEDIATE',
  'FR179642',
  'KB1-',
  '10 DAB',
  '10-DAB',
  '7-TROC',
  '7,10 DI TROC',
  'PODOPHYLLOTOXIN',
  'HYDROXY BENZYL',
]

const IMPURITY_UNITS = new Set([
  'MGS', 'MG', 'NOS', 'PCS', 'UNT', 'VLS', 'VIAL', 'VIALS', 'AMP', 'BOT',
])

/**
 * Classifies a trade line item into API, INTERMEDIATE, or IMPURITY_STD.
 * Mirrors tools/pack_workbooks.py classify_material().
 */
export function classifyMaterial(desc: string, unit: string): MaterialClass {
  const d = (desc || '').toUpperCase()
  const u = (unit || '').trim().toUpperCase()

  for (let i = 0; i < IMPURITY_KEYWORDS.length; i++) {
    if (d.includes(IMPURITY_KEYWORDS[i])) return 'IMPURITY_STD'
  }
  for (let i = 0; i < INTERMEDIATE_KEYWORDS.length; i++) {
    if (d.includes(INTERMEDIATE_KEYWORDS[i])) return 'INTERMEDIATE'
  }
  if (IMPURITY_UNITS.has(u)) {
    return 'IMPURITY_STD'
  }
  return 'API'
}

function asStr(v: unknown): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v)
}

function asNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Expands a 30-element compact positional tuple from snapshot.bin (tools/pack_workbooks.py)
 * into a full CanonicalTradeRow.
 */
export function expandCompactRow(
  id: number,
  sheetId: string,
  direction: TradeDirection,
  tuple: unknown[],
): CanonicalTradeRow {
  const sourceRow = asNum(tuple[0]) ?? 0
  const date = asStr(tuple[1])
  const month = date.length >= 7 ? date.slice(0, 7) : ''
  const year = date.length >= 4 ? Number(date.slice(0, 4)) || null : null
  const billNo = asStr(tuple[2])
  const hsCode = asStr(tuple[3])
  const hs4 = hsCode.length >= 4 ? hsCode.slice(0, 4) : hsCode
  const rawChapter = asStr(tuple[4])
  const chapter: TradeChapter = rawChapter === '29' || rawChapter === '30' ? rawChapter : 'OTHER'
  const productDesc = asStr(tuple[5])
  const rawMat = asStr(tuple[6])
  const materialClass: MaterialClass =
    rawMat === 'API' ||
    rawMat === 'INTERMEDIATE' ||
    rawMat === 'IMPURITY_STD' ||
    rawMat === 'SAMPLE_FOC' ||
    rawMat === 'UNKNOWN'
      ? rawMat
      : classifyMaterial(productDesc, asStr(tuple[17]))

  const exporterName = asStr(tuple[7])
  const exporterAddress = asStr(tuple[8])
  const importerName = asStr(tuple[9])
  const importerAddress = asStr(tuple[10])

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

  const indianAddress = direction === 'EXPORT' ? exporterAddress : importerAddress
  const indianState = extractIndianState(indianAddress)

  const partnerCountry = asStr(tuple[11]).toUpperCase()
  const region = asStr(tuple[12]).toUpperCase()
  const indianPort = asStr(tuple[13]).toUpperCase()
  const foreignPort = asStr(tuple[14]).toUpperCase()
  const mode = asStr(tuple[15]).toUpperCase()

  const quantity = asNum(tuple[16])
  const unit = asStr(tuple[17]).toUpperCase()
  const qtyKg = tuple[18] !== undefined ? asNum(tuple[18]) : normalizeUnitKg(quantity, unit)
  const invoiceCurrency = asStr(tuple[19]).toUpperCase()
  const unitRateFc = asNum(tuple[20])
  const totalValueFc = asNum(tuple[21])
  const unitRateUsd = asNum(tuple[22])
  const totalValueUsd = asNum(tuple[23])
  const unitRateInr = asNum(tuple[24])
  const totalValueInr = asNum(tuple[25])
  const exchangeRateUsd = asNum(tuple[26])
  const drawback = asNum(tuple[27])
  const chaName = asStr(tuple[28])
  const invoiceNo = asStr(tuple[29])

  return {
    id,
    sheetId,
    sourceRow,
    direction,
    chapter,
    date,
    month,
    year,
    billNo,
    hsCode,
    hs4,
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
  }
}

function medianOf(sorted: number[]): number {
  const n = sorted.length
  if (n === 0) return 0
  const mid = Math.floor(n / 2)
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

interface CandidateRate {
  qtyKg: number
  inrTotal: number | null
  usdTotal: number | null
  rateInr: number | null
  rateUsd: number | null
}

/**
 * Computes min, max, and volume-weighted average INR/kg & USD/kg rates,
 * excluding zero/negative qty rows and flagging 10x-median / extreme-IQR outliers
 * (e.g. Micafungin Row 17 @ $100/kg vs $50k-$92k/kg commercial shipments).
 */
export function computeOutlierProtectedRate(rows: CanonicalTradeRow[]): RateSummary | null {
  if (rows.length === 0) return null

  const candidates: CandidateRate[] = []
  let excludedRows = 0

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (r.qtyKg === null || r.qtyKg <= 0) {
      excludedRows++
      continue
    }

    const inrTotal = r.totalValueInr !== null && r.totalValueInr > 0 ? r.totalValueInr : null
    const usdTotal = r.totalValueUsd !== null && r.totalValueUsd > 0 ? r.totalValueUsd : null

    const rateInr =
      inrTotal !== null
        ? inrTotal / r.qtyKg
        : r.unitRateInr !== null && r.unitRateInr > 0
          ? r.unitRateInr
          : null

    const rateUsd =
      usdTotal !== null
        ? usdTotal / r.qtyKg
        : r.unitRateUsd !== null && r.unitRateUsd > 0
          ? r.unitRateUsd
          : null

    if (rateInr === null && rateUsd === null) {
      excludedRows++
      continue
    }

    candidates.push({
      qtyKg: r.qtyKg,
      inrTotal: inrTotal ?? (rateInr !== null ? rateInr * r.qtyKg : null),
      usdTotal: usdTotal ?? (rateUsd !== null ? rateUsd * r.qtyKg : null),
      rateInr,
      rateUsd,
    })
  }

  if (candidates.length === 0) return null

  // Determine primary rate series for outlier detection (prefer USD if available, else INR)
  const usdRates = candidates.map((c) => c.rateUsd).filter((v): v is number => v !== null).sort((a, b) => a - b)
  const inrRates = candidates.map((c) => c.rateInr).filter((v): v is number => v !== null).sort((a, b) => a - b)

  const useUsdForOutlier = usdRates.length >= 3
  const primarySeries = useUsdForOutlier ? usdRates : inrRates
  const med = primarySeries.length >= 3 ? medianOf(primarySeries) : 0

  let lowerBound = 0
  let upperBound = Infinity
  if (med > 0 && primarySeries.length >= 3) {
    lowerBound = med / 10
    upperBound = med * 10
    if (primarySeries.length >= 6) {
      const q1 = primarySeries[Math.floor(primarySeries.length * 0.25)]
      const q3 = primarySeries[Math.floor(primarySeries.length * 0.75)]
      const iqr = q3 - q1
      if (iqr > 0) {
        lowerBound = Math.max(lowerBound, q1 - 3 * iqr)
        upperBound = Math.min(upperBound, q3 + 3 * iqr)
      }
    }
  }

  let outlierRows = 0
  let validRows = 0
  let minInr = Infinity
  let maxInr = -Infinity
  let sumInr = 0
  let sumKgInr = 0

  let minUsd = Infinity
  let maxUsd = -Infinity
  let sumUsd = 0
  let sumKgUsd = 0

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    const checkVal = useUsdForOutlier ? c.rateUsd : c.rateInr
    if (med > 0 && checkVal !== null && (checkVal < lowerBound || checkVal > upperBound)) {
      outlierRows++
      continue
    }

    validRows++
    if (c.rateInr !== null && c.inrTotal !== null) {
      if (c.rateInr < minInr) minInr = c.rateInr
      if (c.rateInr > maxInr) maxInr = c.rateInr
      sumInr += c.inrTotal
      sumKgInr += c.qtyKg
    }
    if (c.rateUsd !== null && c.usdTotal !== null) {
      if (c.rateUsd < minUsd) minUsd = c.rateUsd
      if (c.rateUsd > maxUsd) maxUsd = c.rateUsd
      sumUsd += c.usdTotal
      sumKgUsd += c.qtyKg
    }
  }

  return {
    unit: 'KG',
    validRows,
    excludedRows,
    outlierRows,
    minInr: sumKgInr > 0 ? minInr : null,
    maxInr: sumKgInr > 0 ? maxInr : null,
    weightedAvgInr: sumKgInr > 0 ? sumInr / sumKgInr : null,
    minUsd: sumKgUsd > 0 ? minUsd : null,
    maxUsd: sumKgUsd > 0 ? maxUsd : null,
    weightedAvgUsd: sumKgUsd > 0 ? sumUsd / sumKgUsd : null,
  }
}
