import type {
  CanonicalTradeRow,
  CompetitorBenchmarkResult,
  DirectoryResult,
  ExplorerPageResult,
  NetworkResult,
  OverviewResult,
  PivotResult,
  PivotSpec,
  PortfolioProduct,
  PortfolioResult,
  QualityResult,
  QueryState,
  TimeGrain,
} from '@/types/atlas'
import { atlasApi } from '@/lib/atlasApi'

interface RowLocator {
  workbookId: string
  rowIdx: number
}

const MAX_ROW_CACHE = 5000
const rowLocatorCache = new Map<number, RowLocator>()

function rememberRows(rows: CanonicalTradeRow[]): void {
  if (rowLocatorCache.size > MAX_ROW_CACHE) {
    rowLocatorCache.clear()
  }
  for (const r of rows) {
    if (typeof r.id === 'number') {
      rowLocatorCache.set(r.id, {
        workbookId: r.sheetId || 'default',
        rowIdx: typeof r.sourceRow === 'number' && r.sourceRow > 0 ? r.sourceRow : r.id,
      })
    }
  }
}

export function clearRowLocatorCache(): void {
  rowLocatorCache.clear()
}

export const queryRpc = {
  queryDirectory(
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    signal?: AbortSignal,
  ): Promise<DirectoryResult> {
    return atlasApi.queryDirectory(query, level, signal)
  },

  queryNetwork(
    query: QueryState,
    mode: 'companies' | 'states',
    signal?: AbortSignal,
  ): Promise<NetworkResult> {
    return atlasApi.queryNetwork(query, mode, signal)
  },

  async queryExplorer(
    query: QueryState,
    offset: number,
    limit: number,
    sortField: keyof CanonicalTradeRow,
    sortDesc: boolean,
    signal?: AbortSignal,
  ): Promise<ExplorerPageResult> {
    const res = await atlasApi.queryExplorer(query, offset, limit, sortField, sortDesc, signal)
    if (res?.rows) rememberRows(res.rows)
    return res
  },

  queryOverview(
    query: QueryState,
    grain: TimeGrain = 'month',
    signal?: AbortSignal,
  ): Promise<OverviewResult> {
    return atlasApi.queryOverview(query, grain, signal)
  },

  queryPivot(
    query: QueryState,
    spec: PivotSpec,
    signal?: AbortSignal,
  ): Promise<PivotResult> {
    return atlasApi.queryPivot(query, spec, signal)
  },

  queryQuality(query: QueryState, signal?: AbortSignal): Promise<QualityResult> {
    return atlasApi.queryQuality(query, signal)
  },

  queryPortfolio(
    query: QueryState,
    catalog: PortfolioProduct[],
    signal?: AbortSignal,
  ): Promise<PortfolioResult> {
    return atlasApi.queryPortfolio(query, catalog, signal)
  },

  queryCompetitors(
    query: QueryState,
    competitorNames?: string[],
    signal?: AbortSignal,
  ): Promise<CompetitorBenchmarkResult> {
    return atlasApi.queryCompetitors(query, competitorNames, signal)
  },

  async getRow(
    rowId: number,
    signal?: AbortSignal,
    fallbackWorkbookId?: string,
  ): Promise<CanonicalTradeRow | null> {
    const cached = rowLocatorCache.get(rowId)
    const workbookId = cached?.workbookId || fallbackWorkbookId || 'default'
    const rowIdx = cached?.rowIdx ?? rowId
    return atlasApi.getRowDetail(workbookId, rowIdx, signal)
  },

  async exportCsv(
    kind: 'filtered' | 'all' | 'directory' | 'pivot',
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    spec?: PivotSpec,
  ): Promise<Uint8Array> {
    const blob = await atlasApi.exportCsvBlob({ kind, query, level, spec })
    const ab = await blob.arrayBuffer()
    return new Uint8Array(ab)
  },

  async lock(): Promise<void> {
    clearRowLocatorCache()
  },
}
