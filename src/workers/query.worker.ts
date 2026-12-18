import Decimal from 'decimal.js'
import type {
  CanonicalTradeRow,
  DatasetSheetMeta,
  DirectoryGroupRow,
  DirectoryResult,
  ExplorerPageResult,
  FieldHealth,
  FilterCondition,
  NetworkEntityRow,
  NetworkResult,
  OverviewResult,
  PeriodBucket,
  PivotResult,
  PivotRow,
  PivotSpec,
  ProductBreakdownItem,
  QualityResult,
  QueryState,
  ScopeSummaryStats,
  TimeGrain,
  UnitQtyTotal,
} from '@/types/atlas'
import {
  canonicalizeParty,
  computeOutlierProtectedRate,
  expandCompactRow,
} from '@/lib/schema'
import {
  decodeAccessCode,
  decryptSnapshot,
  deriveKeys,
  safeRegexTest,
  sanitizeSpreadsheetCell,
  toNullProtoMap,
  zeroizeBytes,
} from '@/lib/security'

interface SnapshotSheetPayload {
  meta: DatasetSheetMeta
  rows: unknown[][]
}

interface SnapshotPayload {
  version: number
  sheets: SnapshotSheetPayload[]
}

export interface WorkerRequest {
  id: number
  type:
    | 'INIT_SNAPSHOT'
    | 'APPEND_SHEETS'
    | 'REMOVE_SHEET'
    | 'QUERY_DIRECTORY'
    | 'QUERY_NETWORK'
    | 'QUERY_EXPLORER'
    | 'QUERY_OVERVIEW'
    | 'QUERY_PIVOT'
    | 'QUERY_QUALITY'
    | 'GET_ROW'
    | 'EXPORT_CSV'
    | 'LOCK'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any
}

export interface WorkerResponse {
  id: number
  ok: boolean
  result?: unknown
  error?: string
}

// ============================================================================
// Pure In-Memory Query Engine (also directly importable for unit/integration tests)
// ============================================================================

function tokenize(text: string): string[] {
  if (!text) return []
  const lower = text.toLowerCase()
  const tokens: string[] = []
  let start = -1
  for (let i = 0; i <= lower.length; i++) {
    const c = i < lower.length ? lower.charCodeAt(i) : 0
    const isAlnum = (c >= 97 && c <= 122) || (c >= 48 && c <= 57)
    if (isAlnum) {
      if (start === -1) start = i
    } else if (start !== -1) {
      if (i - start >= 2) {
        tokens.push(lower.slice(start, i))
      }
      start = -1
    }
  }
  return tokens
}

function levenshteinBounded(a: string, b: string, maxDist: number): number {
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > maxDist) return maxDist + 1
  if (la === 0) return lb
  if (lb === 0) return la

  const prev = new Int32Array(lb + 1)
  const curr = new Int32Array(lb + 1)
  for (let j = 0; j <= lb; j++) prev[j] = j

  for (let i = 1; i <= la; i++) {
    curr[0] = i
    let rowMin = i
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1
      const v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > maxDist) return maxDist + 1
    prev.set(curr)
  }
  return prev[lb]
}

function getIsoWeekKey(dateStr: string): string {
  if (dateStr.length < 10) return 'Unknown'
  const y = Number(dateStr.slice(0, 4))
  const m = Number(dateStr.slice(5, 7))
  const d = Number(dateStr.slice(8, 10))
  const dt = new Date(Date.UTC(y, m - 1, d))
  const dayNum = dt.getUTCDay() || 7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

export function formatTimeBucket(dateStr: string, grain: TimeGrain): { key: string; label: string } {
  if (!dateStr || dateStr.length < 7) return { key: 'Unknown', label: 'Unknown' }
  const year = Number(dateStr.slice(0, 4))
  const month = Number(dateStr.slice(5, 7))
  if (!year || !month) return { key: 'Unknown', label: 'Unknown' }

  switch (grain) {
    case 'day':
      return { key: dateStr.slice(0, 10), label: dateStr.slice(0, 10) }
    case 'week': {
      const wk = getIsoWeekKey(dateStr)
      return { key: wk, label: wk }
    }
    case 'month': {
      const key = dateStr.slice(0, 7)
      const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      return { key, label: `${names[month - 1] ?? ''} ${year}` }
    }
    case 'quarter': {
      const q = Math.ceil(month / 3)
      return { key: `${year}-Q${q}`, label: `Q${q} ${year}` }
    }
    case 'year':
      return { key: String(year), label: String(year) }
    case 'fy': {
      // Indian Financial Year: Apr (4) to Mar (3) -> e.g. 2025-04 to 2026-03 = FY25-26
      const fyStart = month >= 4 ? year : year - 1
      const fyEnd = fyStart + 1
      const label = `FY${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`
      return { key: label, label }
    }
  }
}

function dupKeyForRow(r: CanonicalTradeRow): string {
  return `${r.billNo}|${r.date}|${r.productDesc}|${r.quantity ?? ''}|${r.totalValueInr ?? ''}`
}

function getScopedText(row: CanonicalTradeRow, scope: QueryState['searchScope']): string {
  switch (scope) {
    case 'productDesc':
      return row.productDesc
    case 'indianParty':
      return `${row.indianParty} ${row.exporterName} ${row.importerName}`
    case 'foreignParty':
      return `${row.foreignParty} ${row.exporterName} ${row.importerName}`
    case 'partnerCountry':
      return row.partnerCountry
    case 'hsCode':
      return row.hsCode
    case 'billNo':
      return `${row.billNo} ${row.invoiceNo}`
    case 'all':
    default:
      return `${row.productDesc} ${row.indianParty} ${row.foreignParty} ${row.exporterName} ${row.importerName} ${row.partnerCountry} ${row.indianState} ${row.hsCode} ${row.billNo}`
  }
}

function matchesFilterCondition(row: CanonicalTradeRow, cond: FilterCondition): boolean {
  const rawVal = row[cond.field]
  const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal)
  const target = cond.value ?? ''

  switch (cond.op) {
    case 'is_blank':
      return strVal.trim() === ''
    case 'not_blank':
      return strVal.trim() !== ''
    case 'contains':
      return strVal.toLowerCase().includes(target.toLowerCase())
    case 'equals':
      return strVal.toLowerCase() === target.toLowerCase()
    case 'not_equals':
      return strVal.toLowerCase() !== target.toLowerCase()
    case 'gt': {
      const a = Number(rawVal)
      const b = Number(target)
      return Number.isFinite(a) && Number.isFinite(b) && a > b
    }
    case 'gte': {
      const a = Number(rawVal)
      const b = Number(target)
      return Number.isFinite(a) && Number.isFinite(b) && a >= b
    }
    case 'lt': {
      const a = Number(rawVal)
      const b = Number(target)
      return Number.isFinite(a) && Number.isFinite(b) && a < b
    }
    case 'lte': {
      const a = Number(rawVal)
      const b = Number(target)
      return Number.isFinite(a) && Number.isFinite(b) && a <= b
    }
    default:
      return true
  }
}

function decToStr(d: Decimal): string {
  return d.toDecimalPlaces(2).toString()
}

export class AtlasQueryEngine {
  sheets: DatasetSheetMeta[] = []
  rows: CanonicalTradeRow[] = []

  // Typed-array numeric columns for fast sub-10ms scans
  colQtyKg = new Float64Array(0)
  colTotalInr = new Float64Array(0)
  colTotalUsd = new Float64Array(0)
  colUnitRateInr = new Float64Array(0)
  colUnitRateUsd = new Float64Array(0)
  dupFlags = new Uint8Array(0)

  // Inverted token index: token -> sorted Uint32Array of row indices
  tokenIndex = new Map<string, Uint32Array>()
  vocabKeys: string[] = []
  searchAllLower: string[] = []

  private nextRowId = 1

  reset(): void {
    this.sheets = []
    this.rows = []
    this.colQtyKg = new Float64Array(0)
    this.colTotalInr = new Float64Array(0)
    this.colTotalUsd = new Float64Array(0)
    this.colUnitRateInr = new Float64Array(0)
    this.colUnitRateUsd = new Float64Array(0)
    this.dupFlags = new Uint8Array(0)
    this.tokenIndex.clear()
    this.vocabKeys = []
    this.searchAllLower = []
    this.nextRowId = 1
  }

  loadSnapshotObject(snapshot: SnapshotPayload): { sheets: DatasetSheetMeta[]; totalRows: number } {
    this.reset()
    const expandedSheets: DatasetSheetMeta[] = []
    const expandedRows: CanonicalTradeRow[] = []

    for (const s of snapshot.sheets) {
      expandedSheets.push(s.meta)
      const direction = s.meta.direction
      const sheetId = s.meta.id
      for (let i = 0; i < s.rows.length; i++) {
        expandedRows.push(expandCompactRow(this.nextRowId++, sheetId, direction, s.rows[i]))
      }
    }

    this.sheets = expandedSheets
    this.rows = expandedRows
    this.rebuildIndexes()
    return { sheets: this.sheets, totalRows: this.rows.length }
  }

  appendSheets(
    incoming: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[],
  ): { sheets: DatasetSheetMeta[]; addedCount: number; totalRows: number } {
    const existingFingerprints = new Set(this.sheets.map((s) => s.fingerprint))
    let addedCount = 0

    for (const item of incoming) {
      if (existingFingerprints.has(item.meta.fingerprint)) continue
      existingFingerprints.add(item.meta.fingerprint)
      this.sheets.push(item.meta)
      for (let i = 0; i < item.rows.length; i++) {
        this.rows.push({
          ...item.rows[i],
          id: this.nextRowId++,
          sheetId: item.meta.id,
        })
      }
      addedCount++
    }

    if (addedCount > 0) {
      this.rebuildIndexes()
    }
    return { sheets: [...this.sheets], addedCount, totalRows: this.rows.length }
  }

  removeSheet(sheetId: string): { sheets: DatasetSheetMeta[]; totalRows: number } {
    this.sheets = this.sheets.filter((s) => s.id !== sheetId)
    this.rows = this.rows.filter((r) => r.sheetId !== sheetId)
    this.rebuildIndexes()
    return { sheets: [...this.sheets], totalRows: this.rows.length }
  }

  private rebuildIndexes(): void {
    const n = this.rows.length
    this.colQtyKg = new Float64Array(n)
    this.colTotalInr = new Float64Array(n)
    this.colTotalUsd = new Float64Array(n)
    this.colUnitRateInr = new Float64Array(n)
    this.colUnitRateUsd = new Float64Array(n)
    this.dupFlags = new Uint8Array(n)
    this.searchAllLower = new Array<string>(n)

    const postings = new Map<string, number[]>()
    const seenDups = new Set<string>()

    for (let i = 0; i < n; i++) {
      const r = this.rows[i]
      this.colQtyKg[i] = r.qtyKg ?? NaN
      this.colTotalInr[i] = r.totalValueInr ?? NaN
      this.colTotalUsd[i] = r.totalValueUsd ?? NaN
      this.colUnitRateInr[i] = r.unitRateInr ?? NaN
      this.colUnitRateUsd[i] = r.unitRateUsd ?? NaN

      const dk = dupKeyForRow(r)
      if (r.billNo && seenDups.has(dk)) {
        this.dupFlags[i] = 1
      } else if (r.billNo) {
        seenDups.add(dk)
      }

      const fullText = `${r.productDesc} ${r.indianParty} ${r.foreignParty} ${r.exporterName} ${r.importerName} ${r.partnerCountry} ${r.indianState} ${r.hsCode} ${r.billNo}`
      const lower = fullText.toLowerCase()
      this.searchAllLower[i] = lower

      const rowTokens = tokenize(lower)
      const uniqueRowTokens = new Set(rowTokens)
      for (const tok of uniqueRowTokens) {
        let list = postings.get(tok)
        if (!list) {
          list = []
          postings.set(tok, list)
        }
        list.push(i)
      }
    }

    this.tokenIndex.clear()
    for (const [tok, list] of postings.entries()) {
      this.tokenIndex.set(tok, Uint32Array.from(list))
    }
    this.vocabKeys = Array.from(this.tokenIndex.keys())
  }

  private getPrefixMatches(prefix: string): Set<number> {
    const matched = new Set<number>()
    const exact = this.tokenIndex.get(prefix)
    if (exact) {
      for (let i = 0; i < exact.length; i++) matched.add(exact[i])
    }
    if (prefix.length >= 2) {
      for (let k = 0; k < this.vocabKeys.length; k++) {
        const key = this.vocabKeys[k]
        if (key !== prefix && key.startsWith(prefix)) {
          const arr = this.tokenIndex.get(key)!
          for (let i = 0; i < arr.length; i++) matched.add(arr[i])
        }
      }
    }
    return matched
  }

  private getFuzzyMatches(token: string): Set<number> {
    const matched = new Set<number>()
    const maxDist = token.length <= 4 ? 1 : 2
    for (let k = 0; k < this.vocabKeys.length; k++) {
      const key = this.vocabKeys[k]
      if (Math.abs(key.length - token.length) > maxDist) continue
      if (levenshteinBounded(token, key, maxDist) <= maxDist) {
        const arr = this.tokenIndex.get(key)!
        for (let i = 0; i < arr.length; i++) matched.add(arr[i])
      }
    }
    return matched
  }

  /**
   * Filters rows according to QueryState and returns matching indices + approximateMatch flag.
   */
  filterIndices(query: QueryState): { indices: number[]; approximateMatch: boolean } {
    const activeSet =
      query.activeSheetIds.length > 0 ? new Set(query.activeSheetIds) : null

    const trimmedQ = (query.q || '').trim()
    let candidateSet: Set<number> | null = null
    let approximateMatch = false

    // Fast pre-filtering via inverted index for searchScope === 'all' and token-based modes
    if (trimmedQ && query.searchScope === 'all') {
      const mode = query.searchMode
      if (mode === 'smart' || mode === 'all' || mode === 'any' || mode === 'fuzzy') {
        const tokens = tokenize(trimmedQ)
        // Check if query resolves to a canonical alias (e.g. "Sarv Biolabs" -> "SARV BIOLABS PRIVATE LIMITED")
        const canonicalQ = canonicalizeParty(trimmedQ)
        const canonicalTokens = canonicalQ ? tokenize(canonicalQ) : []

        if (mode === 'fuzzy') {
          approximateMatch = true
          if (tokens.length > 0) {
            let acc: Set<number> | null = null
            for (const tok of tokens) {
              const m = this.getFuzzyMatches(tok)
              if (acc === null) {
                acc = m
              } else {
                const next = new Set<number>()
                for (const id of acc) if (m.has(id)) next.add(id)
                acc = next
              }
            }
            candidateSet = acc ?? new Set()
          }
        } else if (mode === 'any') {
          const union = new Set<number>()
          for (const tok of tokens) {
            for (const id of this.getPrefixMatches(tok)) union.add(id)
          }
          candidateSet = union
        } else {
          // 'all' or 'smart'
          let exactAcc: Set<number> | null = null
          for (const tok of tokens) {
            const m = this.getPrefixMatches(tok)
            if (exactAcc === null) {
              exactAcc = m
            } else {
              const next = new Set<number>()
              for (const id of exactAcc) if (m.has(id)) next.add(id)
              exactAcc = next
            }
          }

          // In smart mode, also union canonical alias matches (e.g. "Sarv Biolabs" matches "SARV BIOLABS PRIVATE LIMITED")
          if (mode === 'smart' && canonicalTokens.length > 0) {
            let aliasAcc: Set<number> | null = null
            for (const tok of canonicalTokens) {
              const m = this.getPrefixMatches(tok)
              if (aliasAcc === null) {
                aliasAcc = m
              } else {
                const next = new Set<number>()
                for (const id of aliasAcc) if (m.has(id)) next.add(id)
                aliasAcc = next
              }
            }
            if (aliasAcc && aliasAcc.size > 0) {
              const merged = new Set<number>(exactAcc ?? [])
              for (const id of aliasAcc) merged.add(id)
              exactAcc = merged
            }
          }

          // Smart mode fuzzy fallback if 0 exact/alias hits
          if (mode === 'smart' && (!exactAcc || exactAcc.size === 0) && tokens.length > 0) {
            let fuzzyAcc: Set<number> | null = null
            for (const tok of tokens) {
              const m = this.getFuzzyMatches(tok)
              if (fuzzyAcc === null) {
                fuzzyAcc = m
              } else {
                const next = new Set<number>()
                for (const id of fuzzyAcc) if (m.has(id)) next.add(id)
                fuzzyAcc = next
              }
            }
            if (fuzzyAcc && fuzzyAcc.size > 0) {
              exactAcc = fuzzyAcc
              approximateMatch = true
            }
          }

          candidateSet = exactAcc ?? new Set()
        }
      }
    }

    const indices: number[] = []
    const qLower = trimmedQ.toLowerCase()
    const canonicalQLower = trimmedQ ? canonicalizeParty(trimmedQ).toLowerCase() : ''
    const qTokens = trimmedQ ? tokenize(trimmedQ) : []

    const iterateList = candidateSet !== null ? Array.from(candidateSet) : null
    const total = iterateList ? iterateList.length : this.rows.length

    for (let pos = 0; pos < total; pos++) {
      const i = iterateList ? iterateList[pos] : pos
      const r = this.rows[i]

      if (activeSet && !activeSet.has(r.sheetId)) continue
      if (query.excludeDuplicates && this.dupFlags[i] === 1) continue
      if (query.direction !== 'ALL' && r.direction !== query.direction) continue
      if (query.chapter !== 'ALL' && r.chapter !== query.chapter) continue
      if (query.materialClass !== 'ALL' && r.materialClass !== query.materialClass) continue
      if (query.dateStart && (!r.date || r.date < query.dateStart)) continue
      if (query.dateEnd && (!r.date || r.date > query.dateEnd)) continue

      // Drilldown filters
      if (query.countryFilter && r.partnerCountry !== query.countryFilter) continue
      if (query.stateFilter && r.indianState !== query.stateFilter) continue
      if (query.unitFilter && r.unit !== query.unitFilter) continue
      if (query.hsFilter && r.hsCode !== query.hsFilter && r.hs4 !== query.hsFilter) continue
      if (query.productFilter && r.productDesc !== query.productFilter) continue

      if (query.buyerFilter) {
        const buyer = r.direction === 'EXPORT' ? r.foreignParty : r.indianParty
        if (buyer !== query.buyerFilter) continue
      }
      if (query.supplierFilter) {
        const supplier = r.direction === 'EXPORT' ? r.indianParty : r.foreignParty
        if (supplier !== query.supplierFilter) continue
      }

      // Structured filter conditions
      if (query.filters.length > 0) {
        if (query.filterLogic === 'OR') {
          let anyOk = false
          for (let f = 0; f < query.filters.length; f++) {
            if (matchesFilterCondition(r, query.filters[f])) {
              anyOk = true
              break
            }
          }
          if (!anyOk) continue
        } else {
          let allOk = true
          for (let f = 0; f < query.filters.length; f++) {
            if (!matchesFilterCondition(r, query.filters[f])) {
              allOk = false
              break
            }
          }
          if (!allOk) continue
        }
      }

      // Text search when not already satisfied by inverted index
      if (trimmedQ && candidateSet === null) {
        const hay =
          query.searchScope === 'all'
            ? this.searchAllLower[i]
            : getScopedText(r, query.searchScope).toLowerCase()

        if (query.searchMode === 'phrase') {
          if (!hay.includes(qLower)) continue
        } else if (query.searchMode === 'exact') {
          const exactVal = getScopedText(r, query.searchScope).trim().toLowerCase()
          if (exactVal !== qLower && r.productDesc.toLowerCase() !== qLower && r.indianParty.toLowerCase() !== qLower) {
            continue
          }
        } else if (query.searchMode === 'regex') {
          if (!safeRegexTest(trimmedQ, hay)) continue
        } else if (query.searchMode === 'any') {
          let ok = false
          for (const t of qTokens) {
            if (hay.includes(t)) {
              ok = true
              break
            }
          }
          if (!ok) continue
        } else if (query.searchMode === 'fuzzy') {
          const hayTokens = tokenize(hay)
          let allFuzzy = true
          for (const qt of qTokens) {
            const maxD = qt.length <= 4 ? 1 : 2
            let hit = false
            for (const ht of hayTokens) {
              if (ht.startsWith(qt) || levenshteinBounded(qt, ht, maxD) <= maxD) {
                hit = true
                break
              }
            }
            if (!hit) {
              allFuzzy = false
              break
            }
          }
          if (!allFuzzy) continue
          approximateMatch = true
        } else {
          // 'all' or 'smart' on scoped field
          let ok = true
          for (const t of qTokens) {
            if (!hay.includes(t)) {
              ok = false
              break
            }
          }
          if (!ok && query.searchMode === 'smart' && canonicalQLower && hay.includes(canonicalQLower)) {
            ok = true
          }
          if (!ok) continue
        }
      }

      indices.push(i)
    }

    return { indices, approximateMatch }
  }

  private computeStats(indices: number[], approximateMatch: boolean, startMs: number): ScopeSummaryStats {
    const bills = new Set<string>()
    const indianParties = new Set<string>()
    const foreignParties = new Set<string>()
    const countries = new Set<string>()
    let withheldRows = 0
    let totalInr = new Decimal(0)
    let totalUsd = new Decimal(0)
    let totalKg = 0
    let apiKg = 0
    let intermediateKg = 0
    const unitMap = toNullProtoMap<{ qty: number; rows: number }>()

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]
      if (r.billNo) bills.add(r.billNo)
      if (r.indianParty) indianParties.add(r.indianParty)
      if (r.foreignParty) foreignParties.add(r.foreignParty)
      if (r.partnerCountry) countries.add(r.partnerCountry)
      if (r.isBuyerWithheld) withheldRows++

      const inr = this.colTotalInr[i]
      if (!Number.isNaN(inr)) totalInr = totalInr.plus(inr)
      const usd = this.colTotalUsd[i]
      if (!Number.isNaN(usd)) totalUsd = totalUsd.plus(usd)

      const kg = this.colQtyKg[i]
      if (!Number.isNaN(kg)) {
        totalKg += kg
        if (r.materialClass === 'API') apiKg += kg
        else if (r.materialClass === 'INTERMEDIATE') intermediateKg += kg
      }

      const u = r.unit || 'UNKNOWN'
      if (!(u in unitMap)) {
        unitMap[u] = { qty: 0, rows: 0 }
      }
      unitMap[u].rows++
      if (r.quantity !== null && Number.isFinite(r.quantity)) {
        unitMap[u].qty += r.quantity
      }
    }

    const quantitiesByUnit: UnitQtyTotal[] = Object.keys(unitMap)
      .map((unit) => ({
        unit,
        quantity: Number(unitMap[unit].qty.toFixed(4)),
        rows: unitMap[unit].rows,
      }))
      .sort((a, b) => b.rows - a.rows)

    return {
      totalRows: indices.length,
      distinctBills: bills.size,
      distinctIndianParties: indianParties.size,
      distinctForeignParties: foreignParties.size,
      distinctCountries: countries.size,
      withheldRows,
      totalInr: decToStr(totalInr),
      totalUsd: decToStr(totalUsd),
      totalKg: Number(totalKg.toFixed(4)),
      apiKg: Number(apiKg.toFixed(4)),
      intermediateKg: Number(intermediateKg.toFixed(4)),
      quantitiesByUnit,
      approximateMatch,
      queryMs: Number((performance.now() - startMs).toFixed(2)),
    }
  }

  private buildTopProducts(groupRows: CanonicalTradeRow[], limit = 10): ProductBreakdownItem[] {
    const prodMap = toNullProtoMap<{
      product: string
      hsCode: string
      rows: number
      qtyKg: number
      totalInr: Decimal
      totalUsd: Decimal
    }>()

    for (let i = 0; i < groupRows.length; i++) {
      const r = groupRows[i]
      const key = r.productDesc || 'Unspecified Product'
      if (!(key in prodMap)) {
        prodMap[key] = {
          product: key,
          hsCode: r.hsCode,
          rows: 0,
          qtyKg: 0,
          totalInr: new Decimal(0),
          totalUsd: new Decimal(0),
        }
      }
      const entry = prodMap[key]
      entry.rows++
      if (!entry.hsCode && r.hsCode) entry.hsCode = r.hsCode
      if (r.qtyKg !== null) entry.qtyKg += r.qtyKg
      if (r.totalValueInr !== null) entry.totalInr = entry.totalInr.plus(r.totalValueInr)
      if (r.totalValueUsd !== null) entry.totalUsd = entry.totalUsd.plus(r.totalValueUsd)
    }

    return Object.values(prodMap)
      .sort((a, b) => {
        const cmpInr = b.totalInr.comparedTo(a.totalInr)
        if (cmpInr !== 0) return cmpInr
        const cmpUsd = b.totalUsd.comparedTo(a.totalUsd)
        if (cmpUsd !== 0) return cmpUsd
        return b.qtyKg - a.qtyKg
      })
      .slice(0, limit)
      .map((p) => {
        const inrNum = p.totalInr.toNumber()
        const usdNum = p.totalUsd.toNumber()
        return {
          product: p.product,
          hsCode: p.hsCode,
          rows: p.rows,
          qtyKg: Number(p.qtyKg.toFixed(4)),
          totalInr: decToStr(p.totalInr),
          totalUsd: decToStr(p.totalUsd),
          avgRateInr: p.qtyKg > 0 && inrNum > 0 ? Number((inrNum / p.qtyKg).toFixed(2)) : null,
          avgRateUsd: p.qtyKg > 0 && usdNum > 0 ? Number((usdNum / p.qtyKg).toFixed(2)) : null,
        }
      })
  }

  private buildPeriods(indices: number[], grain: TimeGrain = 'month'): PeriodBucket[] {
    const map = toNullProtoMap<{
      period: string
      label: string
      rows: number
      totalInr: Decimal
      totalUsd: Decimal
      totalKg: number
    }>()

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]
      const { key, label } = formatTimeBucket(r.date, grain)
      if (!(key in map)) {
        map[key] = {
          period: key,
          label,
          rows: 0,
          totalInr: new Decimal(0),
          totalUsd: new Decimal(0),
          totalKg: 0,
        }
      }
      const b = map[key]
      b.rows++
      const inr = this.colTotalInr[i]
      if (!Number.isNaN(inr)) b.totalInr = b.totalInr.plus(inr)
      const usd = this.colTotalUsd[i]
      if (!Number.isNaN(usd)) b.totalUsd = b.totalUsd.plus(usd)
      const kg = this.colQtyKg[i]
      if (!Number.isNaN(kg)) b.totalKg += kg
    }

    const sorted = Object.values(map).sort((a, b) => a.period.localeCompare(b.period))
    return sorted.map((b, idx) => {
      const prev = idx > 0 ? sorted[idx - 1] : null
      const inrNum = b.totalInr.toNumber()
      const usdNum = b.totalUsd.toNumber()
      const prevInr = prev ? prev.totalInr.toNumber() : 0
      const prevKg = prev ? prev.totalKg : 0

      return {
        period: b.period,
        label: b.label,
        rows: b.rows,
        totalInr: decToStr(b.totalInr),
        totalUsd: decToStr(b.totalUsd),
        totalKg: Number(b.totalKg.toFixed(4)),
        avgRateInr: b.totalKg > 0 && inrNum > 0 ? Number((inrNum / b.totalKg).toFixed(2)) : null,
        avgRateUsd: b.totalKg > 0 && usdNum > 0 ? Number((usdNum / b.totalKg).toFixed(2)) : null,
        deltaPctInr: prev && prevInr > 0 ? Number((((inrNum - prevInr) / prevInr) * 100).toFixed(2)) : null,
        deltaPctKg: prev && prevKg > 0 ? Number((((b.totalKg - prevKg) / prevKg) * 100).toFixed(2)) : null,
      }
    })
  }

  queryDirectory(
    query: QueryState,
    explicitLevel?: 'country' | 'buyer' | 'supplier',
  ): DirectoryResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    let level: 'country' | 'buyer' | 'supplier' = explicitLevel ?? 'country'
    if (!explicitLevel) {
      if (!query.countryFilter) {
        level = 'country'
      } else if (query.direction === 'IMPORT') {
        level = !query.supplierFilter ? 'supplier' : 'buyer'
      } else {
        level = !query.buyerFilter ? 'buyer' : 'supplier'
      }
    }

    const groupMap = toNullProtoMap<{
      key: string
      label: string
      isWithheld: boolean
      rows: CanonicalTradeRow[]
      bills: Set<string>
      counterparties: Set<string>
      totalInr: Decimal
      totalUsd: Decimal
      totalKg: number
      units: Record<string, { qty: number; rows: number }>
      addresses: Set<string>
      countries: Set<string>
    }>()

    const availableUnitsSet = new Set<string>()
    const availableHsSet = new Set<string>()

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]
      if (r.unit) availableUnitsSet.add(r.unit)
      if (r.hsCode) availableHsSet.add(r.hsCode)

      let key = ''
      let counterparty = ''
      let addr = ''
      let withheld = false

      if (level === 'country') {
        key = r.partnerCountry || 'UNKNOWN'
        counterparty = r.direction === 'EXPORT' ? r.foreignParty : r.indianParty
        addr = r.direction === 'EXPORT' ? r.exporterAddress : r.importerAddress
      } else if (level === 'buyer') {
        key = (r.direction === 'EXPORT' ? r.foreignParty : r.indianParty) || 'UNKNOWN'
        counterparty = r.direction === 'EXPORT' ? r.indianParty : r.foreignParty
        addr = r.importerAddress
        withheld = r.direction === 'EXPORT' && r.isBuyerWithheld
      } else {
        key = (r.direction === 'EXPORT' ? r.indianParty : r.foreignParty) || 'UNKNOWN'
        counterparty = r.direction === 'EXPORT' ? r.foreignParty : r.indianParty
        addr = r.exporterAddress
      }

      if (!(key in groupMap)) {
        groupMap[key] = {
          key,
          label: key,
          isWithheld: withheld,
          rows: [],
          bills: new Set(),
          counterparties: new Set(),
          totalInr: new Decimal(0),
          totalUsd: new Decimal(0),
          totalKg: 0,
          units: toNullProtoMap(),
          addresses: new Set(),
          countries: new Set(),
        }
      }

      const g = groupMap[key]
      g.rows.push(r)
      if (withheld) g.isWithheld = true
      if (r.billNo) g.bills.add(r.billNo)
      if (counterparty) g.counterparties.add(counterparty)
      if (addr && g.addresses.size < 5) g.addresses.add(addr)
      if (r.partnerCountry) g.countries.add(r.partnerCountry)

      const inr = this.colTotalInr[i]
      if (!Number.isNaN(inr)) g.totalInr = g.totalInr.plus(inr)
      const usd = this.colTotalUsd[i]
      if (!Number.isNaN(usd)) g.totalUsd = g.totalUsd.plus(usd)
      const kg = this.colQtyKg[i]
      if (!Number.isNaN(kg)) g.totalKg += kg

      const u = r.unit || 'UNKNOWN'
      if (!(u in g.units)) g.units[u] = { qty: 0, rows: 0 }
      g.units[u].rows++
      if (r.quantity !== null && Number.isFinite(r.quantity)) g.units[u].qty += r.quantity
    }

    const groups: DirectoryGroupRow[] = Object.values(groupMap)
      .sort((a, b) => {
        const cmpInr = b.totalInr.comparedTo(a.totalInr)
        if (cmpInr !== 0) return cmpInr
        const cmpUsd = b.totalUsd.comparedTo(a.totalUsd)
        if (cmpUsd !== 0) return cmpUsd
        return b.rows.length - a.rows.length
      })
      .map((g) => ({
        key: g.key,
        label: g.label,
        isWithheld: g.isWithheld || undefined,
        rows: g.rows.length,
        distinctBills: g.bills.size,
        counterpartyCount: g.counterparties.size,
        totalInr: decToStr(g.totalInr),
        totalUsd: decToStr(g.totalUsd),
        totalKg: Number(g.totalKg.toFixed(4)),
        quantitiesByUnit: Object.keys(g.units)
          .map((u) => ({ unit: u, quantity: Number(g.units[u].qty.toFixed(4)), rows: g.units[u].rows }))
          .sort((a, b) => b.rows - a.rows),
        topProducts: this.buildTopProducts(g.rows, 8),
        rateSummary: computeOutlierProtectedRate(g.rows),
        addresses: Array.from(g.addresses),
        countries: Array.from(g.countries).sort(),
      }))

    const periods = this.buildPeriods(indices, 'month')

    return {
      level,
      direction: query.direction,
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
      groups,
      totalGroups: groups.length,
      periods,
      availableUnits: Array.from(availableUnitsSet).sort(),
      availableHsCodes: Array.from(availableHsSet).sort().slice(0, 200),
    }
  }

  queryNetwork(query: QueryState, mode: 'companies' | 'states'): NetworkResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    const qTrim = (query.q || '').trim().toUpperCase()
    const canonicalQ = qTrim ? canonicalizeParty(qTrim) : ''

    const entityMap = toNullProtoMap<{
      key: string
      label: string
      role: 'indian' | 'foreign' | 'state'
      aliases: Set<string>
      rows: CanonicalTradeRow[]
      totalInr: Decimal
      totalUsd: Decimal
      totalKg: number
      units: Record<string, { qty: number; rows: number }>
      countries: Set<string>
      counterparties: Set<string>
      addresses: Set<string>
    }>()

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]

      const key = mode === 'states' ? r.indianState || 'State unknown' : r.indianParty || 'UNKNOWN'
      const role: 'indian' | 'foreign' | 'state' = mode === 'states' ? 'state' : 'indian'
      const rawAlias = r.direction === 'EXPORT' ? r.exporterName : r.importerName
      const addr = r.direction === 'EXPORT' ? r.exporterAddress : r.importerAddress
      const counterparty = mode === 'states' ? r.indianParty : r.foreignParty

      if (!(key in entityMap)) {
        entityMap[key] = {
          key,
          label: key,
          role,
          aliases: new Set(),
          rows: [],
          totalInr: new Decimal(0),
          totalUsd: new Decimal(0),
          totalKg: 0,
          units: toNullProtoMap(),
          countries: new Set(),
          counterparties: new Set(),
          addresses: new Set(),
        }
      }

      const e = entityMap[key]
      e.rows.push(r)
      if (mode === 'companies' && rawAlias && rawAlias !== key) e.aliases.add(rawAlias)
      if (r.partnerCountry) e.countries.add(r.partnerCountry)
      if (counterparty) e.counterparties.add(counterparty)
      if (addr && e.addresses.size < 5) e.addresses.add(addr)

      const inr = this.colTotalInr[i]
      if (!Number.isNaN(inr)) e.totalInr = e.totalInr.plus(inr)
      const usd = this.colTotalUsd[i]
      if (!Number.isNaN(usd)) e.totalUsd = e.totalUsd.plus(usd)
      const kg = this.colQtyKg[i]
      if (!Number.isNaN(kg)) e.totalKg += kg

      const u = r.unit || 'UNKNOWN'
      if (!(u in e.units)) e.units[u] = { qty: 0, rows: 0 }
      e.units[u].rows++
      if (r.quantity !== null && Number.isFinite(r.quantity)) e.units[u].qty += r.quantity
    }

    const entities: NetworkEntityRow[] = Object.values(entityMap)
      .sort((a, b) => {
        const cmpInr = b.totalInr.comparedTo(a.totalInr)
        if (cmpInr !== 0) return cmpInr
        return b.rows.length - a.rows.length
      })
      .map((e) => {
        let matchReason: NetworkEntityRow['matchReason']
        if (qTrim) {
          if (e.label.includes(qTrim)) matchReason = 'exact'
          else if (canonicalQ && e.label === canonicalQ) matchReason = 'alias'
          else if (Array.from(e.addresses).some((a) => a.toUpperCase().includes(qTrim))) matchReason = 'address'
          else if (approximateMatch) matchReason = 'fuzzy'
          else matchReason = 'alias'
        }

        return {
          key: e.key,
          label: e.label,
          role: e.role,
          aliases: Array.from(e.aliases).slice(0, 10),
          matchReason,
          rows: e.rows.length,
          totalInr: decToStr(e.totalInr),
          totalUsd: decToStr(e.totalUsd),
          totalKg: Number(e.totalKg.toFixed(4)),
          quantitiesByUnit: Object.keys(e.units)
            .map((u) => ({ unit: u, quantity: Number(e.units[u].qty.toFixed(4)), rows: e.units[u].rows }))
            .sort((a, b) => b.rows - a.rows),
          countries: Array.from(e.countries).sort(),
          counterparties: Array.from(e.counterparties).slice(0, 20),
          topProducts: this.buildTopProducts(e.rows, 8),
          addresses: Array.from(e.addresses),
        }
      })

    return {
      mode,
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
      entities,
      totalEntities: entities.length,
    }
  }

  queryExplorer(
    query: QueryState,
    offset = 0,
    limit = 100,
    sortField: keyof CanonicalTradeRow = 'date',
    sortDesc = true,
  ): ExplorerPageResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    const dir = sortDesc ? -1 : 1
    indices.sort((ia, ib) => {
      const va = this.rows[ia][sortField]
      const vb = this.rows[ib][sortField]
      if (va === vb) return 0
      if (va === null || va === undefined || va === '') return 1
      if (vb === null || vb === undefined || vb === '') return -1
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir
      }
      return String(va).localeCompare(String(vb)) * dir
    })

    const safeOffset = Math.max(0, offset)
    const safeLimit = Math.min(Math.max(1, limit), 1000)
    const pageRows: CanonicalTradeRow[] = []
    const end = Math.min(indices.length, safeOffset + safeLimit)
    for (let i = safeOffset; i < end; i++) {
      pageRows.push(this.rows[indices[i]])
    }

    return {
      rows: pageRows,
      totalRows: indices.length,
      offset: safeOffset,
      limit: safeLimit,
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
    }
  }

  queryOverview(query: QueryState, grain: TimeGrain = 'month'): OverviewResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    const countryMap = toNullProtoMap<{ inr: number; usd: number; kg: number; rows: number }>()
    const partyMap = toNullProtoMap<{ inr: number; usd: number; kg: number; rows: number }>()
    const modeMap = toNullProtoMap<{ inr: number; rows: number }>()
    const matMap = toNullProtoMap<{ kg: number; rows: number }>()
    const matchedRows: CanonicalTradeRow[] = new Array(indices.length)

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]
      matchedRows[k] = r

      const inr = Number.isNaN(this.colTotalInr[i]) ? 0 : this.colTotalInr[i]
      const usd = Number.isNaN(this.colTotalUsd[i]) ? 0 : this.colTotalUsd[i]
      const kg = Number.isNaN(this.colQtyKg[i]) ? 0 : this.colQtyKg[i]

      const c = r.partnerCountry || 'UNKNOWN'
      if (!(c in countryMap)) countryMap[c] = { inr: 0, usd: 0, kg: 0, rows: 0 }
      countryMap[c].inr += inr
      countryMap[c].usd += usd
      countryMap[c].kg += kg
      countryMap[c].rows++

      const p = r.indianParty || 'UNKNOWN'
      if (!(p in partyMap)) partyMap[p] = { inr: 0, usd: 0, kg: 0, rows: 0 }
      partyMap[p].inr += inr
      partyMap[p].usd += usd
      partyMap[p].kg += kg
      partyMap[p].rows++

      const m = r.mode || 'UNKNOWN'
      if (!(m in modeMap)) modeMap[m] = { inr: 0, rows: 0 }
      modeMap[m].inr += inr
      modeMap[m].rows++

      const mc = r.materialClass || 'UNKNOWN'
      if (!(mc in matMap)) matMap[mc] = { kg: 0, rows: 0 }
      matMap[mc].kg += kg
      matMap[mc].rows++
    }

    const topCountries = Object.keys(countryMap)
      .map((name) => ({
        name,
        totalInr: Number(countryMap[name].inr.toFixed(2)),
        totalUsd: Number(countryMap[name].usd.toFixed(2)),
        totalKg: Number(countryMap[name].kg.toFixed(4)),
        rows: countryMap[name].rows,
      }))
      .sort((a, b) => b.totalInr - a.totalInr || b.totalUsd - a.totalUsd || b.rows - a.rows)
      .slice(0, 12)

    const topIndianParties = Object.keys(partyMap)
      .map((name) => ({
        name,
        totalInr: Number(partyMap[name].inr.toFixed(2)),
        totalUsd: Number(partyMap[name].usd.toFixed(2)),
        totalKg: Number(partyMap[name].kg.toFixed(4)),
        rows: partyMap[name].rows,
      }))
      .sort((a, b) => b.totalInr - a.totalInr || b.totalUsd - a.totalUsd || b.rows - a.rows)
      .slice(0, 12)

    const byMode = Object.keys(modeMap)
      .map((name) => ({ name, totalInr: Number(modeMap[name].inr.toFixed(2)), rows: modeMap[name].rows }))
      .sort((a, b) => b.rows - a.rows)

    const byMaterialClass = Object.keys(matMap)
      .map((name) => ({ name, totalKg: Number(matMap[name].kg.toFixed(4)), rows: matMap[name].rows }))
      .sort((a, b) => b.totalKg - a.totalKg || b.rows - a.rows)

    return {
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
      timeline: this.buildPeriods(indices, grain),
      topCountries,
      topIndianParties,
      topProducts: this.buildTopProducts(matchedRows, 12),
      byMode,
      byMaterialClass,
    }
  }

  queryPivot(query: QueryState, spec: PivotSpec): PivotResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    const dims = spec.groupBy.length > 0 ? spec.groupBy : (['partnerCountry'] as PivotSpec['groupBy'])

    const map = toNullProtoMap<{
      keys: string[]
      rows: number
      totalKg: number
      totalInr: Decimal
      totalUsd: Decimal
      minRateUsd: number
      maxRateUsd: number
      hasRateUsd: boolean
    }>()

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]
      const keys = dims.map((dim) => {
        if (dim === 'month') return formatTimeBucket(r.date, spec.grain).label
        if (dim === 'year') return r.year ? String(r.year) : 'Unknown'
        const val = r[dim]
        return val === null || val === undefined || val === '' ? 'Unknown' : String(val)
      })
      const composite = keys.join('\u001F')

      if (!(composite in map)) {
        map[composite] = {
          keys,
          rows: 0,
          totalKg: 0,
          totalInr: new Decimal(0),
          totalUsd: new Decimal(0),
          minRateUsd: Infinity,
          maxRateUsd: -Infinity,
          hasRateUsd: false,
        }
      }

      const g = map[composite]
      g.rows++
      const kg = this.colQtyKg[i]
      if (!Number.isNaN(kg)) g.totalKg += kg
      const inr = this.colTotalInr[i]
      if (!Number.isNaN(inr)) g.totalInr = g.totalInr.plus(inr)
      const usd = this.colTotalUsd[i]
      if (!Number.isNaN(usd)) g.totalUsd = g.totalUsd.plus(usd)

      if (!Number.isNaN(kg) && kg > 0 && !Number.isNaN(usd) && usd > 0) {
        const rate = usd / kg
        if (rate < g.minRateUsd) g.minRateUsd = rate
        if (rate > g.maxRateUsd) g.maxRateUsd = rate
        g.hasRateUsd = true
      }
    }

    const allGroups = Object.values(map)
    const dir = spec.desc ? -1 : 1
    allGroups.sort((a, b) => {
      switch (spec.sortBy) {
        case 'totalInr':
          return a.totalInr.comparedTo(b.totalInr) * dir
        case 'totalUsd':
          return a.totalUsd.comparedTo(b.totalUsd) * dir
        case 'rows':
          return (a.rows - b.rows) * dir
        case 'totalKg':
        default:
          return (a.totalKg - b.totalKg) * dir
      }
    })

    const pivotRows: PivotRow[] = allGroups.slice(0, Math.max(1, spec.limit || 200)).map((g) => {
      const inrNum = g.totalInr.toNumber()
      const usdNum = g.totalUsd.toNumber()
      return {
        keys: g.keys,
        rows: g.rows,
        totalKg: Number(g.totalKg.toFixed(4)),
        totalInr: decToStr(g.totalInr),
        totalUsd: decToStr(g.totalUsd),
        avgRateInr: g.totalKg > 0 && inrNum > 0 ? Number((inrNum / g.totalKg).toFixed(2)) : null,
        avgRateUsd: g.totalKg > 0 && usdNum > 0 ? Number((usdNum / g.totalKg).toFixed(2)) : null,
        minRateUsd: g.hasRateUsd ? Number(g.minRateUsd.toFixed(2)) : null,
        maxRateUsd: g.hasRateUsd ? Number(g.maxRateUsd.toFixed(2)) : null,
      }
    })

    return {
      spec,
      rows: pivotRows,
      totalGroups: allGroups.length,
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
    }
  }

  queryQuality(query: QueryState): QualityResult {
    const startMs = performance.now()
    const { indices, approximateMatch } = this.filterIndices(query)
    const stats = this.computeStats(indices, approximateMatch, startMs)

    let duplicateRowCount = 0
    let duplicateInrImpact = new Decimal(0)
    let missingCurrencyRows = 0
    let withheldBuyerRows = 0
    let unknownStateRows = 0

    const fieldsToInspect: { field: keyof CanonicalTradeRow; label: string }[] = [
      { field: 'date', label: 'Shipment Date' },
      { field: 'billNo', label: 'Bill No.' },
      { field: 'hsCode', label: 'HS Code' },
      { field: 'productDesc', label: 'Product Description' },
      { field: 'indianParty', label: 'Indian Party' },
      { field: 'foreignParty', label: 'Foreign Counterparty' },
      { field: 'partnerCountry', label: 'Partner Country' },
      { field: 'indianState', label: 'Indian State' },
      { field: 'qtyKg', label: 'Normalized Qty (kg)' },
      { field: 'invoiceCurrency', label: 'Invoice Currency' },
      { field: 'totalValueInr', label: 'Total Value (INR)' },
      { field: 'totalValueUsd', label: 'Total Value (USD)' },
    ]

    const healthAccum = fieldsToInspect.map((f) => ({
      field: String(f.field),
      label: f.label,
      filled: 0,
      blank: 0,
      distinct: new Set<string>(),
      sample: '',
    }))

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      const r = this.rows[i]

      if (this.dupFlags[i] === 1) {
        duplicateRowCount++
        const inr = this.colTotalInr[i]
        if (!Number.isNaN(inr)) duplicateInrImpact = duplicateInrImpact.plus(inr)
      }
      if (!r.invoiceCurrency || r.invoiceCurrency === 'N/A') missingCurrencyRows++
      if (r.isBuyerWithheld) withheldBuyerRows++
      if (!r.indianState || r.indianState === 'State unknown') unknownStateRows++

      for (let f = 0; f < fieldsToInspect.length; f++) {
        const val = r[fieldsToInspect[f].field]
        const acc = healthAccum[f]
        const isBlank =
          val === null ||
          val === undefined ||
          val === '' ||
          (fieldsToInspect[f].field === 'indianState' && val === 'State unknown')
        if (isBlank) {
          acc.blank++
        } else {
          acc.filled++
          const s = String(val)
          if (acc.distinct.size < 10_000) acc.distinct.add(s)
          if (!acc.sample) acc.sample = s.slice(0, 60)
        }
      }
    }

    const fieldHealth: FieldHealth[] = healthAccum.map((a) => ({
      field: a.field,
      label: a.label,
      filled: a.filled,
      blank: a.blank,
      distinct: a.distinct.size,
      sample: a.sample,
    }))

    const sheetWarnings = this.sheets
      .filter((s) => s.warnings.length > 0)
      .map((s) => ({ sheetId: s.id, fileName: s.fileName, warnings: s.warnings }))

    return {
      stats: { ...stats, queryMs: Number((performance.now() - startMs).toFixed(2)) },
      duplicateRowCount,
      duplicateInrImpact: decToStr(duplicateInrImpact),
      missingCurrencyRows,
      withheldBuyerRows,
      unknownStateRows,
      sheetWarnings,
      fieldHealth,
    }
  }

  getRow(rowId: number): CanonicalTradeRow | null {
    for (let i = 0; i < this.rows.length; i++) {
      if (this.rows[i].id === rowId) return this.rows[i]
    }
    return null
  }

  exportCsv(
    kind: 'filtered' | 'all' | 'directory' | 'pivot',
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    spec?: PivotSpec,
  ): Uint8Array {
    const lines: string[] = []

    if (kind === 'directory') {
      const res = this.queryDirectory(query, level)
      lines.push(
        ['Group', 'Rows', 'Distinct Bills', 'Counterparties', 'Total Qty (kg)', 'Total INR', 'Total USD', 'Weighted Avg INR/kg', 'Weighted Avg USD/kg', 'Top Products']
          .map(sanitizeSpreadsheetCell)
          .join(','),
      )
      for (const g of res.groups) {
        const topProd = g.topProducts.slice(0, 3).map((p) => p.product).join('; ')
        lines.push(
          [
            g.label,
            g.rows,
            g.distinctBills,
            g.counterpartyCount,
            g.totalKg,
            g.totalInr,
            g.totalUsd,
            g.rateSummary?.weightedAvgInr ?? '',
            g.rateSummary?.weightedAvgUsd ?? '',
            topProd,
          ]
            .map(sanitizeSpreadsheetCell)
            .join(','),
        )
      }
    } else if (kind === 'pivot' && spec) {
      const res = this.queryPivot(query, spec)
      lines.push(
        [...spec.groupBy, 'Rows', 'Total Qty (kg)', 'Total INR', 'Total USD', 'Avg Rate INR/kg', 'Avg Rate USD/kg', 'Min Rate USD/kg', 'Max Rate USD/kg']
          .map(sanitizeSpreadsheetCell)
          .join(','),
      )
      for (const r of res.rows) {
        lines.push(
          [
            ...r.keys,
            r.rows,
            r.totalKg,
            r.totalInr,
            r.totalUsd,
            r.avgRateInr ?? '',
            r.avgRateUsd ?? '',
            r.minRateUsd ?? '',
            r.maxRateUsd ?? '',
          ]
            .map(sanitizeSpreadsheetCell)
            .join(','),
        )
      }
    } else {
      const indices =
        kind === 'all'
          ? Array.from({ length: this.rows.length }, (_, i) => i)
          : this.filterIndices(query).indices

      lines.push(
        [
          'Direction',
          'Chapter',
          'Date',
          'Bill No',
          'HS Code',
          'Product Description',
          'Material Class',
          'Indian Party',
          'Foreign Party',
          'Partner Country',
          'Indian State',
          'Mode',
          'Quantity',
          'Unit',
          'Qty (kg)',
          'Currency',
          'Unit Rate USD',
          'Total Value USD',
          'Unit Rate INR',
          'Total Value INR',
          'Indian Port',
          'Foreign Port',
          'Invoice No',
        ]
          .map(sanitizeSpreadsheetCell)
          .join(','),
      )

      for (let k = 0; k < indices.length; k++) {
        const r = this.rows[indices[k]]
        lines.push(
          [
            r.direction,
            r.chapter,
            r.date,
            r.billNo,
            r.hsCode,
            r.productDesc,
            r.materialClass,
            r.indianParty,
            r.foreignParty,
            r.partnerCountry,
            r.indianState,
            r.mode,
            r.quantity ?? '',
            r.unit,
            r.qtyKg ?? '',
            r.invoiceCurrency,
            r.unitRateUsd ?? '',
            r.totalValueUsd ?? '',
            r.unitRateInr ?? '',
            r.totalValueInr ?? '',
            r.indianPort,
            r.foreignPort,
            r.invoiceNo,
          ]
            .map(sanitizeSpreadsheetCell)
            .join(','),
        )
      }
    }

    const csvText = lines.join('\r\n')
    const encoded = new TextEncoder().encode(csvText)
    // Prepend UTF-8 BOM (0xEF, 0xBB, 0xBF) for clean Excel opening on Windows
    const withBom = new Uint8Array(3 + encoded.byteLength)
    withBom[0] = 0xef
    withBom[1] = 0xbb
    withBom[2] = 0xbf
    withBom.set(encoded, 3)
    return withBom
  }
}

// ============================================================================
// Web Worker Message Handler
// ============================================================================

const engine = new AtlasQueryEngine()

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', async (ev: MessageEvent<WorkerRequest>) => {
    const req = ev.data
    if (!req || typeof req.id !== 'number') return

    const reply = (ok: boolean, result?: unknown, error?: string, transfer?: Transferable[]) => {
      const msg: WorkerResponse = ok ? { id: req.id, ok: true, result } : { id: req.id, ok: false, error }
      if (transfer && transfer.length > 0) {
        self.postMessage(msg, transfer)
      } else {
        self.postMessage(msg)
      }
    }

    try {
      switch (req.type) {
        case 'INIT_SNAPSHOT': {
          const t0 = performance.now()
          const { buffer, code } = req.payload as { buffer: ArrayBuffer; code: string }
          const masterBytes = decodeAccessCode(code)
          try {
            const { snapshotKey } = await deriveKeys(masterBytes)
            const snapshot = (await decryptSnapshot(buffer, snapshotKey)) as SnapshotPayload
            const loaded = engine.loadSnapshotObject(snapshot)
            reply(true, {
              sheets: loaded.sheets,
              totalRows: loaded.totalRows,
              loadMs: Number((performance.now() - t0).toFixed(1)),
            })
          } finally {
            zeroizeBytes(masterBytes)
          }
          break
        }
        case 'APPEND_SHEETS': {
          const { sheets } = req.payload as {
            sheets: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[]
          }
          reply(true, engine.appendSheets(sheets))
          break
        }
        case 'REMOVE_SHEET': {
          const { sheetId } = req.payload as { sheetId: string }
          reply(true, engine.removeSheet(sheetId))
          break
        }
        case 'QUERY_DIRECTORY': {
          const { query, level } = req.payload as {
            query: QueryState
            level?: 'country' | 'buyer' | 'supplier'
          }
          reply(true, engine.queryDirectory(query, level))
          break
        }
        case 'QUERY_NETWORK': {
          const { query, mode } = req.payload as {
            query: QueryState
            mode: 'companies' | 'states'
          }
          reply(true, engine.queryNetwork(query, mode))
          break
        }
        case 'QUERY_EXPLORER': {
          const { query, offset, limit, sortField, sortDesc } = req.payload as {
            query: QueryState
            offset?: number
            limit?: number
            sortField?: keyof CanonicalTradeRow
            sortDesc?: boolean
          }
          reply(true, engine.queryExplorer(query, offset, limit, sortField, sortDesc))
          break
        }
        case 'QUERY_OVERVIEW': {
          const { query, grain } = req.payload as { query: QueryState; grain?: TimeGrain }
          reply(true, engine.queryOverview(query, grain))
          break
        }
        case 'QUERY_PIVOT': {
          const { query, spec } = req.payload as { query: QueryState; spec: PivotSpec }
          reply(true, engine.queryPivot(query, spec))
          break
        }
        case 'QUERY_QUALITY': {
          const { query } = req.payload as { query: QueryState }
          reply(true, engine.queryQuality(query))
          break
        }
        case 'GET_ROW': {
          const { rowId } = req.payload as { rowId: number }
          reply(true, engine.getRow(rowId))
          break
        }
        case 'EXPORT_CSV': {
          const { kind, query, level, spec } = req.payload as {
            kind: 'filtered' | 'all' | 'directory' | 'pivot'
            query: QueryState
            level?: 'country' | 'buyer' | 'supplier'
            spec?: PivotSpec
          }
          const bytes = engine.exportCsv(kind, query, level, spec)
          reply(true, bytes, undefined, [bytes.buffer])
          break
        }
        case 'LOCK': {
          engine.reset()
          reply(true, { locked: true })
          break
        }
        default:
          reply(false, undefined, `Unknown worker action: ${String(req.type)}`)
      }
    } catch (err) {
      reply(false, undefined, err instanceof Error ? err.message : String(err))
    }
  })
}
