export type TradeDirection = 'EXPORT' | 'IMPORT'
export type TradeChapter = '29' | '30' | 'OTHER'
export type MaterialClass = 'API' | 'INTERMEDIATE' | 'IMPURITY_STD' | 'SAMPLE_FOC' | 'UNKNOWN'

export type SearchMode = 'smart' | 'all' | 'any' | 'phrase' | 'exact' | 'fuzzy' | 'regex'
export type TimeGrain = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'fy'
export type AppView = 'directory' | 'explorer' | 'overview' | 'pivot' | 'quality'
export type DirectoryMode = 'trade' | 'companies' | 'states'
export type ThemePreference = 'system' | 'light' | 'dark'
export type DrawerId =
  | null
  | 'filters'
  | 'columns'
  | 'row'
  | 'library'
  | 'upload'
  | 'export'
  | 'views'
  | 'help'

export interface DatasetSheetMeta {
  id: string
  fileName: string
  sheetName: string
  fingerprint: string
  direction: TradeDirection
  chapter: TradeChapter
  rows: number
  dateMin: string | null
  dateMax: string | null
  importedAt: string
  sourceType: 'snapshot' | 'upload'
  warnings: string[]
}

/**
 * Canonical normalized trade record shared across Export (Ch 29/30) and Import workbooks.
 * Raw fields are preserved alongside normalized kg weight and material classification.
 */
export interface CanonicalTradeRow {
  id: number
  sheetId: string
  sourceRow: number
  direction: TradeDirection
  chapter: TradeChapter
  date: string // YYYY-MM-DD or ''
  month: string // YYYY-MM or ''
  year: number | null
  billNo: string
  hsCode: string
  hs4: string
  productDesc: string
  materialClass: MaterialClass
  exporterName: string
  exporterCanonical: string
  exporterAddress: string
  importerName: string
  importerCanonical: string
  importerAddress: string
  isBuyerWithheld: boolean
  indianParty: string // Exporter on EXPORT, Importer on IMPORT
  foreignParty: string // Importer on EXPORT, Exporter on IMPORT
  partnerCountry: string // Foreign Country on EXPORT, Origin Country on IMPORT
  region: string
  indianState: string // Extracted from Indian party address, or 'State unknown'
  indianPort: string
  foreignPort: string
  mode: string
  quantity: number | null
  unit: string
  qtyKg: number | null // Normalized kg for KGS/GMS/MT; null for NOS/PCS/UNT/MGS
  invoiceCurrency: string
  unitRateFc: number | null
  totalValueFc: number | null
  unitRateUsd: number | null
  totalValueUsd: number | null
  unitRateInr: number | null
  totalValueInr: number | null
  exchangeRateUsd: number | null
  drawback: number | null
  chaName: string
  invoiceNo: string
}

export interface FilterCondition {
  id: string
  field: keyof CanonicalTradeRow
  op: 'contains' | 'equals' | 'not_equals' | 'gt' | 'gte' | 'lt' | 'lte' | 'is_blank' | 'not_blank'
  value: string
}

export interface QueryState {
  activeSheetIds: string[]
  q: string
  searchMode: SearchMode
  searchScope: 'all' | 'productDesc' | 'indianParty' | 'foreignParty' | 'partnerCountry' | 'hsCode' | 'billNo'
  direction: 'ALL' | TradeDirection
  chapter: 'ALL' | TradeChapter
  materialClass: 'ALL' | MaterialClass
  dateStart: string
  dateEnd: string
  excludeDuplicates: boolean
  filters: FilterCondition[]
  filterLogic: 'AND' | 'OR'
  countryFilter: string | null
  buyerFilter: string | null
  supplierFilter: string | null
  stateFilter: string | null
  unitFilter: string | null
  hsFilter: string | null
  productFilter: string | null
}

export interface UnitQtyTotal {
  unit: string
  quantity: number
  rows: number
}

export interface RateSummary {
  unit: string
  validRows: number
  excludedRows: number
  outlierRows: number
  minInr: number | null
  maxInr: number | null
  weightedAvgInr: number | null
  minUsd: number | null
  maxUsd: number | null
  weightedAvgUsd: number | null
}

export interface ScopeSummaryStats {
  totalRows: number
  distinctBills: number
  distinctIndianParties: number
  distinctForeignParties: number
  distinctCountries: number
  withheldRows: number
  totalInr: string // Exact Decimal string
  totalUsd: string // Exact Decimal string
  totalKg: number
  apiKg: number
  intermediateKg: number
  quantitiesByUnit: UnitQtyTotal[]
  approximateMatch: boolean
  queryMs: number
}

export interface ProductBreakdownItem {
  product: string
  hsCode: string
  rows: number
  qtyKg: number
  totalInr: string
  totalUsd: string
  avgRateInr: number | null
  avgRateUsd: number | null
}

export interface DirectoryGroupRow {
  key: string
  label: string
  isWithheld?: boolean
  rows: number
  distinctBills: number
  counterpartyCount: number
  totalInr: string
  totalUsd: string
  totalKg: number
  quantitiesByUnit: UnitQtyTotal[]
  topProducts: ProductBreakdownItem[] // Product/material names ALWAYS visible!
  rateSummary: RateSummary | null
  addresses: string[]
  countries: string[]
}

export interface DirectoryResult {
  level: 'country' | 'buyer' | 'supplier'
  direction: 'ALL' | TradeDirection
  stats: ScopeSummaryStats
  groups: DirectoryGroupRow[]
  totalGroups: number
  periods: PeriodBucket[]
  availableUnits: string[]
  availableHsCodes: string[]
}

export interface NetworkEntityRow {
  key: string
  label: string
  role: 'indian' | 'foreign' | 'state'
  aliases: string[]
  matchReason?: 'exact' | 'alias' | 'address' | 'fuzzy'
  rows: number
  totalInr: string
  totalUsd: string
  totalKg: number
  quantitiesByUnit: UnitQtyTotal[]
  countries: string[]
  counterparties: string[]
  topProducts: ProductBreakdownItem[]
  addresses: string[]
}

export interface NetworkResult {
  mode: 'companies' | 'states'
  stats: ScopeSummaryStats
  entities: NetworkEntityRow[]
  totalEntities: number
}

export interface PeriodBucket {
  period: string
  label: string
  rows: number
  totalInr: string
  totalUsd: string
  totalKg: number
  avgRateInr: number | null
  avgRateUsd: number | null
  deltaPctInr?: number | null
  deltaPctKg?: number | null
}

export interface ExplorerPageResult {
  rows: CanonicalTradeRow[]
  totalRows: number
  offset: number
  limit: number
  stats: ScopeSummaryStats
}

export interface OverviewResult {
  stats: ScopeSummaryStats
  timeline: PeriodBucket[]
  topCountries: { name: string; totalInr: number; totalUsd: number; totalKg: number; rows: number }[]
  topIndianParties: { name: string; totalInr: number; totalUsd: number; totalKg: number; rows: number }[]
  topProducts: ProductBreakdownItem[]
  byMode: { name: string; totalInr: number; rows: number }[]
  byMaterialClass: { name: string; totalKg: number; rows: number }[]
}

export interface PivotSpec {
  groupBy: ('partnerCountry' | 'indianParty' | 'foreignParty' | 'productDesc' | 'hsCode' | 'indianState' | 'mode' | 'month' | 'year' | 'direction' | 'chapter' | 'materialClass')[]
  grain: TimeGrain
  sortBy: 'totalKg' | 'totalInr' | 'totalUsd' | 'rows'
  desc: boolean
  limit: number
}

export interface PivotRow {
  keys: string[]
  rows: number
  totalKg: number
  totalInr: string
  totalUsd: string
  avgRateInr: number | null
  avgRateUsd: number | null
  minRateUsd: number | null
  maxRateUsd: number | null
}

export interface PivotResult {
  spec: PivotSpec
  rows: PivotRow[]
  totalGroups: number
  stats: ScopeSummaryStats
}

export interface FieldHealth {
  field: string
  label: string
  filled: number
  blank: number
  distinct: number
  sample: string
}

export interface QualityResult {
  stats: ScopeSummaryStats
  duplicateRowCount: number
  duplicateInrImpact: string
  missingCurrencyRows: number
  withheldBuyerRows: number
  unknownStateRows: number
  sheetWarnings: { sheetId: string; fileName: string; warnings: string[] }[]
  fieldHealth: FieldHealth[]
}

export interface IngestSheetPreview {
  sheetName: string
  classification: 'raw_export' | 'raw_import' | 'working_summary' | 'scratchpad'
  recommended: boolean
  reason: string
  rowCount: number
  colCount: number
  detectedDirection: TradeDirection
  detectedChapter: TradeChapter
  headers: string[]
  isDuplicate: boolean
}

export interface SavedView {
  id: string
  name: string
  createdAt: string
  view: AppView
  query: QueryState
}
