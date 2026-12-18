export type TradeDirection = 'EXPORT' | 'IMPORT'
export type TradeChapter = '29' | '30' | 'OTHER'
export type MaterialClass = 'API' | 'INTERMEDIATE' | 'IMPURITY_STD' | 'SAMPLE_FOC' | 'UNKNOWN'

export type SearchMode = 'smart' | 'all' | 'any' | 'phrase' | 'exact' | 'fuzzy' | 'regex'
export type TimeGrain = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'fy'
export type AppView = 'directory' | 'portfolio' | 'competitors' | 'explorer' | 'overview' | 'pivot' | 'quality'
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
  | 'audit'
  | 'help'
  | 'access'
  | 'features'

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

// ============================================================================
// Atlas V2 Types — Sarv Biolabs Portfolio Hub, Cross-Sell & Competitor Intel
// ============================================================================

export type PortfolioCategory =
  | 'Oncology APIs'
  | 'Antifungal & Immunomodulatory APIs'
  | 'Hyoscine & Derivatives'
  | 'Phyto & Specialty APIs'
  | 'Intermediate Portfolio'

export interface PortfolioProduct {
  id: string
  name: string
  category: PortfolioCategory
  grade: string
  aliases: string[]
  hsPrefixes?: string[]
  isPipeline?: boolean
}

export interface PortfolioProductMetrics {
  product: PortfolioProduct
  totalRows: number
  marketQtyKg: number
  marketInr: string
  marketUsd: string
  sarvRows: number
  sarvQtyKg: number
  sarvInr: string
  sarvUsd: string
  sarvSharePct: number | null
  avgRateInr: number | null
  avgRateUsd: number | null
  outlierRows: number
  distinctBuyers: number
  distinctExporters: number
  distinctCountries: number
  topCountries: { name: string; qtyKg: number; totalInr: string }[]
  topExporters: { name: string; qtyKg: number; totalInr: string; isSarv: boolean }[]
}

export interface CrossSellOpportunity {
  buyer: string
  country: string
  totalQtyKg: number
  totalInr: string
  totalUsd: string
  boughtProducts: { productId: string; productName: string; category: PortfolioCategory; qtyKg: number; fromSarv: boolean }[]
  missingProducts: { productId: string; productName: string; category: PortfolioCategory }[]
  buysFromSarv: boolean
  opportunityScore: number
}

export interface PortfolioResult {
  stats: ScopeSummaryStats
  products: PortfolioProductMetrics[]
  crossSell: CrossSellOpportunity[]
  categoryTotals: {
    category: PortfolioCategory
    marketQtyKg: number
    sarvQtyKg: number
    marketInr: string
    activeProducts: number
    totalProducts: number
  }[]
}

export interface CompetitorMetrics {
  id: string
  canonicalName: string
  isSarv: boolean
  rows: number
  distinctBills: number
  totalQtyKg: number
  totalInr: string
  totalUsd: string
  avgRateInr: number | null
  avgRateUsd: number | null
  minRateUsd: number | null
  maxRateUsd: number | null
  outlierRows: number
  countries: string[]
  buyers: string[]
  topProducts: ProductBreakdownItem[]
  monthlyTrend: { period: string; qtyKg: number; totalInr: number }[]
}

export interface CompetitorFlowLink {
  source: string
  target: string
  value: number // qtyKg
  totalInr: number
}

export interface CompetitorBenchmarkResult {
  stats: ScopeSummaryStats
  competitors: CompetitorMetrics[]
  countryGaps: {
    country: string
    sarvQtyKg: number
    competitorQtyKg: number
    topCompetitor: string
    topProduct: string
  }[]
  flowNodes: { name: string; depth: number }[]
  flowLinks: CompetitorFlowLink[]
}

// ============================================================================
// Atlas V3 Types — 1-Click Executive Reports, Audit Trail & Reconciliation
// ============================================================================

export type ExecutiveReportFormat = 'docx' | 'pdf' | 'xlsx'

export interface AuditTrailEntry {
  id: string
  timestamp: string
  action: 'query' | 'report_docx' | 'report_pdf' | 'report_xlsx' | 'export_csv' | 'reconcile' | 'upload'
  label: string
  activeSheetIds: string[]
  activeSheetNames: string[]
  matchedRows: number
  excludedDuplicates: boolean
  outlierRowsTrimmed: number
  totalKg: number
  totalInr: string
  totalUsd: string
  queryHash: string // SHA-256 fingerprint of query + active sheets
  querySnapshot: QueryState
}

export interface InternalBillingRow {
  invoiceNo: string
  date: string
  productDesc: string
  buyerName: string
  country: string
  qtyKg: number | null
  valueInr: number | null
  valueUsd: number | null
}

export type ReconciliationStatus = 'matched' | 'qty_variance' | 'value_variance' | 'billing_only' | 'customs_only'

export interface ReconciliationMatchRow {
  id: string
  invoiceNo: string
  status: ReconciliationStatus
  billingDate: string
  customsDate: string
  productDesc: string
  buyerName: string
  country: string
  billingQtyKg: number | null
  customsQtyKg: number | null
  qtyDiffKg: number | null
  billingInr: number | null
  customsInr: number | null
  valueDiffInr: number | null
  customsRowId: number | null
}

export interface ReconciliationResult {
  fileName: string
  reconciledAt: string
  totalBillingRows: number
  totalCustomsRows: number
  matchedCount: number
  qtyVarianceCount: number
  valueVarianceCount: number
  billingOnlyCount: number
  customsOnlyCount: number
  totalBillingKg: number
  totalCustomsKg: number
  totalBillingInr: string
  totalCustomsInr: string
  rows: ReconciliationMatchRow[]
}

// ============================================================================
// Atlas V4 Types — Full-Stack VPS Auth, RBAC, Feature Flags & Shared Workbooks
// ============================================================================

export type AuthRole = 'SUPER_ADMIN' | 'ADMIN' | 'SUB_ADMIN' | 'ANALYST' | 'VIEWER'

export type AtlasPermission =
  | 'VIEW_WORKBENCH'
  | 'UPLOAD_WORKBOOK'
  | 'DELETE_OWN_WORKBOOK'
  | 'DELETE_ANY_WORKBOOK'
  | 'EXPORT_REPORTS'
  | 'EDIT_PORTFOLIO_ALIASES'
  | 'VIEW_AUDIT_TRAIL'
  | 'RUN_RECONCILIATION'

export const ALL_ATLAS_PERMISSIONS: { id: AtlasPermission; label: string; description: string }[] = [
  { id: 'VIEW_WORKBENCH', label: 'View Workbench', description: 'Access analytics views and search trade records' },
  { id: 'UPLOAD_WORKBOOK', label: 'Upload Workbook', description: 'Upload shared .xlsx/.csv trade workbooks (up to 250 MB)' },
  { id: 'DELETE_OWN_WORKBOOK', label: 'Delete Own Workbook', description: 'Delete workbooks uploaded by this user' },
  { id: 'DELETE_ANY_WORKBOOK', label: 'Delete Any Workbook', description: 'Delete workbooks uploaded by any team member' },
  { id: 'EXPORT_REPORTS', label: 'Export Reports', description: 'Download CSV snapshots and Word/PDF/Excel executive briefs' },
  { id: 'EDIT_PORTFOLIO_ALIASES', label: 'Edit Portfolio Aliases', description: 'Modify Sarv Biolabs molecule catalog and search aliases' },
  { id: 'VIEW_AUDIT_TRAIL', label: 'View Audit Trail', description: 'Inspect SHA-256 lineage and server audit history' },
  { id: 'RUN_RECONCILIATION', label: 'Run Reconciliation', description: 'Reconcile internal billing files against customs records' },
]

export interface AuthUser {
  id: string
  email: string
  username: string
  displayName: string
  role: AuthRole
  hierarchyRank: number
  active: boolean
  permissions: string[]
  lastLoginAt?: string
}

export interface AdminUserItem extends AuthUser {
  canEdit: boolean
  createdAt: string
}

export type FeatureTierId = 'v0' | 'v1' | 'v2' | 'v3' | 'v4'

export interface FeatureFlagConfig {
  maxTier: FeatureTierId
  allowUploads: boolean
  allowExports: boolean
  allowPortfolio: boolean
  allowCompetitors: boolean
  allowPivot: boolean
  allowAudit: boolean
  allowReconcile: boolean
  updatedBy?: string
  updatedAt?: string
}

export interface AuthMeResponse {
  authenticated: boolean
  user: AuthUser | null
  features: FeatureFlagConfig
}

export interface ServerWorkbookSheet {
  name: string
  rowCount: number
}

export interface ServerWorkbook {
  id: string
  originalFilename: string
  displayName: string
  sizeBytes: number
  rowCount: number
  sheetCount: number
  sheets: ServerWorkbookSheet[]
  active: boolean
  uploadedByUserId: string
  uploadedByName: string
  uploadedAt: string
  canDelete: boolean
}

export interface WorkbookUploadProgressEvent {
  stage: string
  percent: number
  message: string
}

export interface AuditLogItem {
  id: string
  timestamp: string
  actorUserId?: string
  actorName?: string
  action: string
  label: string
  details?: string
  queryHash?: string
  matchedRows?: number
  activeSheetIds?: string[]
  activeSheetNames?: string[]
  excludedDuplicates?: boolean
  outlierRowsTrimmed?: number
  totalKg?: number
  totalInr?: string
  totalUsd?: string
  querySnapshot?: QueryState
}

export type RowDetailResponse = CanonicalTradeRow
