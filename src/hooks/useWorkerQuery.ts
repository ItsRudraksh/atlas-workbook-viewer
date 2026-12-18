import { useCallback, useEffect, useState } from 'react'
import { useAtlasStore } from '@/store'
import { queryRpc } from '@/workers/rpc'
import type {
  CanonicalTradeRow,
  CompetitorBenchmarkResult,
  DirectoryResult,
  ExplorerPageResult,
  NetworkResult,
  OverviewResult,
  PivotResult,
  PortfolioResult,
  QualityResult,
  TimeGrain,
} from '@/types/atlas'

export interface WorkerQueryState<T> {
  data: T | null
  loading: boolean
  error: string | null
  refetch: () => void
  refresh: () => void
}

function useAsyncWorkerCall<T>(
  enabled: boolean,
  deps: unknown[],
  fn: (signal: AbortSignal) => Promise<T>,
): WorkerQueryState<T> {
  const status = useAtlasStore((s) => s.status)
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  const refetch = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    if (status !== 'ready' || !enabled) {
      if (status !== 'ready') setData(null)
      setLoading(false)
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setError(null)

    fn(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })

    return () => {
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, enabled, nonce, ...deps])

  return { data, loading, error, refetch, refresh: refetch }
}

export function useDirectoryQuery(
  level?: 'country' | 'buyer' | 'supplier',
  enabled = true,
): WorkerQueryState<DirectoryResult> {
  const query = useAtlasStore((s) => s.query)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, level, sheetsLen],
    (signal) => queryRpc.queryDirectory(query, level, signal),
  )
}

export function useNetworkQuery(
  mode?: 'companies' | 'states',
  enabled = true,
): WorkerQueryState<NetworkResult> {
  const query = useAtlasStore((s) => s.query)
  const directoryMode = useAtlasStore((s) => s.directoryMode)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  const effectiveMode: 'companies' | 'states' =
    mode ?? (directoryMode === 'states' ? 'states' : 'companies')
  const isEnabled = enabled && (mode !== undefined || directoryMode !== 'trade')

  return useAsyncWorkerCall(
    isEnabled,
    [query, effectiveMode, sheetsLen],
    (signal) => queryRpc.queryNetwork(query, effectiveMode, signal),
  )
}

export function useExplorerQuery(
  pageSize = 100,
  enabled = true,
): WorkerQueryState<ExplorerPageResult> {
  const query = useAtlasStore((s) => s.query)
  const explorerPage = useAtlasStore((s) => s.explorerPage)
  const explorerSort = useAtlasStore((s) => s.explorerSort)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, explorerPage, pageSize, explorerSort.field, explorerSort.desc, sheetsLen],
    (signal) =>
      queryRpc.queryExplorer(
        query,
        explorerPage * pageSize,
        pageSize,
        explorerSort.field,
        explorerSort.desc,
        signal,
      ),
  )
}

export function useOverviewQuery(
  grainOrEnabled?: TimeGrain | boolean,
  enabledArg = true,
): WorkerQueryState<OverviewResult> {
  const query = useAtlasStore((s) => s.query)
  const overviewGrain = useAtlasStore((s) => s.overviewGrain)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  const effectiveGrain: TimeGrain =
    typeof grainOrEnabled === 'string' ? grainOrEnabled : overviewGrain
  const isEnabled =
    typeof grainOrEnabled === 'boolean' ? grainOrEnabled : enabledArg

  return useAsyncWorkerCall(
    isEnabled,
    [query, effectiveGrain, sheetsLen],
    (signal) => queryRpc.queryOverview(query, effectiveGrain, signal),
  )
}

export function usePortfolioQuery(
  enabled = true,
): WorkerQueryState<PortfolioResult> {
  const query = useAtlasStore((s) => s.query)
  const portfolioCatalog = useAtlasStore((s) => s.portfolioCatalog)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, portfolioCatalog, sheetsLen],
    (signal) => queryRpc.queryPortfolio(query, portfolioCatalog, signal),
  )
}

export function useCompetitorsQuery(
  enabled = true,
): WorkerQueryState<CompetitorBenchmarkResult> {
  const query = useAtlasStore((s) => s.query)
  const selectedCompetitors = useAtlasStore((s) => s.selectedCompetitors)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, selectedCompetitors, sheetsLen],
    (signal) => queryRpc.queryCompetitors(query, selectedCompetitors, signal),
  )
}

export function usePivotQuery(enabled = true): WorkerQueryState<PivotResult> {
  const query = useAtlasStore((s) => s.query)
  const pivotSpec = useAtlasStore((s) => s.pivotSpec)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, pivotSpec, sheetsLen],
    (signal) => queryRpc.queryPivot(query, pivotSpec, signal),
  )
}

export function useQualityQuery(enabled = true): WorkerQueryState<QualityResult> {
  const query = useAtlasStore((s) => s.query)
  const sheetsLen = useAtlasStore((s) => s.sheets.length)

  return useAsyncWorkerCall(
    enabled,
    [query, sheetsLen],
    (signal) => queryRpc.queryQuality(query, signal),
  )
}

export function useRowDetail(rowId: number | null): WorkerQueryState<CanonicalTradeRow | null> {
  const activeSheetIds = useAtlasStore((s) => s.activeSheetIds)
  const fallbackWb = activeSheetIds[0]
  return useAsyncWorkerCall(
    rowId !== null,
    [rowId, fallbackWb],
    (signal) => (rowId !== null ? queryRpc.getRow(rowId, signal, fallbackWb) : Promise.resolve(null)),
  )
}
