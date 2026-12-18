import type {
  CanonicalTradeRow,
  CompetitorBenchmarkResult,
  DatasetSheetMeta,
  DirectoryResult,
  ExplorerPageResult,
  IngestSheetPreview,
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

interface PendingCall {
  resolve: (val: unknown) => void
  reject: (err: Error) => void
}

class WorkerRpcClient {
  private worker: Worker | null = null
  private pending = new Map<number, PendingCall>()
  private nextId = 1
  private factory: () => Worker

  constructor(factory: () => Worker) {
    this.factory = factory
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = this.factory()
      this.worker.addEventListener('message', (ev: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
        const msg = ev.data
        if (!msg || typeof msg.id !== 'number') return
        const entry = this.pending.get(msg.id)
        if (!entry) return
        this.pending.delete(msg.id)
        if (msg.ok) {
          entry.resolve(msg.result)
        } else {
          entry.reject(new Error(msg.error || 'Worker RPC failed'))
        }
      })
      this.worker.addEventListener('error', (err) => {
        const error = new Error(err.message || 'Worker crashed')
        for (const [, p] of this.pending) p.reject(error)
        this.pending.clear()
      })
    }
    return this.worker
  }

  call<T>(type: string, payload?: unknown, transfer?: Transferable[], signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Request aborted', 'AbortError'))
    }
    const w = this.ensureWorker()
    const id = this.nextId++

    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        this.pending.delete(id)
        reject(new DOMException('Request aborted', 'AbortError'))
      }

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true })
      }

      this.pending.set(id, {
        resolve: (val) => {
          if (signal) signal.removeEventListener('abort', onAbort)
          resolve(val as T)
        },
        reject: (err) => {
          if (signal) signal.removeEventListener('abort', onAbort)
          reject(err)
        },
      })

      if (transfer && transfer.length > 0) {
        w.postMessage({ id, type, payload }, transfer)
      } else {
        w.postMessage({ id, type, payload })
      }
    })
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    const err = new Error('Worker terminated')
    for (const [, p] of this.pending) p.reject(err)
    this.pending.clear()
  }
}

const queryClient = new WorkerRpcClient(
  () => new Worker(new URL('./query.worker.ts', import.meta.url), { type: 'module' }),
)

const ingestClient = new WorkerRpcClient(
  () => new Worker(new URL('./ingest.worker.ts', import.meta.url), { type: 'module' }),
)

export const queryRpc = {
  initSnapshot(buffer: ArrayBuffer, code: string) {
    return queryClient.call<{ sheets: DatasetSheetMeta[]; totalRows: number; loadMs: number }>(
      'INIT_SNAPSHOT',
      { buffer, code },
      [buffer],
    )
  },

  appendSheets(sheets: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[]) {
    return queryClient.call<{ sheets: DatasetSheetMeta[]; addedCount: number; totalRows: number }>(
      'APPEND_SHEETS',
      { sheets },
    )
  },

  removeSheet(sheetId: string) {
    return queryClient.call<{ sheets: DatasetSheetMeta[]; totalRows: number }>(
      'REMOVE_SHEET',
      { sheetId },
    )
  },

  queryDirectory(
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    signal?: AbortSignal,
  ) {
    return queryClient.call<DirectoryResult>('QUERY_DIRECTORY', { query, level }, undefined, signal)
  },

  queryNetwork(query: QueryState, mode: 'companies' | 'states', signal?: AbortSignal) {
    return queryClient.call<NetworkResult>('QUERY_NETWORK', { query, mode }, undefined, signal)
  },

  queryExplorer(
    query: QueryState,
    offset: number,
    limit: number,
    sortField: keyof CanonicalTradeRow,
    sortDesc: boolean,
    signal?: AbortSignal,
  ) {
    return queryClient.call<ExplorerPageResult>(
      'QUERY_EXPLORER',
      { query, offset, limit, sortField, sortDesc },
      undefined,
      signal,
    )
  },

  queryOverview(query: QueryState, grain: TimeGrain = 'month', signal?: AbortSignal) {
    return queryClient.call<OverviewResult>('QUERY_OVERVIEW', { query, grain }, undefined, signal)
  },

  queryPivot(query: QueryState, spec: PivotSpec, signal?: AbortSignal) {
    return queryClient.call<PivotResult>('QUERY_PIVOT', { query, spec }, undefined, signal)
  },

  queryQuality(query: QueryState, signal?: AbortSignal) {
    return queryClient.call<QualityResult>('QUERY_QUALITY', { query }, undefined, signal)
  },

  queryPortfolio(
    query: QueryState,
    catalog: PortfolioProduct[],
    signal?: AbortSignal,
  ) {
    return queryClient.call<PortfolioResult>(
      'QUERY_PORTFOLIO',
      { query, catalog },
      undefined,
      signal,
    )
  },

  queryCompetitors(
    query: QueryState,
    competitorNames?: string[],
    signal?: AbortSignal,
  ) {
    return queryClient.call<CompetitorBenchmarkResult>(
      'QUERY_COMPETITORS',
      { query, competitorNames },
      undefined,
      signal,
    )
  },

  getRow(rowId: number, signal?: AbortSignal) {
    return queryClient.call<CanonicalTradeRow | null>('GET_ROW', { rowId }, undefined, signal)
  },

  exportCsv(
    kind: 'filtered' | 'all' | 'directory' | 'pivot',
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    spec?: PivotSpec,
  ) {
    return queryClient.call<Uint8Array>('EXPORT_CSV', { kind, query, level, spec })
  },

  async lock() {
    try {
      await queryClient.call<{ locked: boolean }>('LOCK')
    } catch {
      // Ignore if worker not initialized
    } finally {
      queryClient.terminate()
    }
  },
}

export const ingestRpc = {
  previewWorkbook(fileName: string, buffer: ArrayBuffer, existingFingerprints: string[] = []) {
    return ingestClient.call<{
      previews: IngestSheetPreview[]
      warnings: string[]
      fileHash: string
    }>('PREVIEW_WORKBOOK', { fileName, buffer, existingFingerprints })
  },

  parseWorkbook(fileName: string, buffer: ArrayBuffer, selectedSheetNames: string[]) {
    return ingestClient.call<{
      sheets: { meta: DatasetSheetMeta; rows: CanonicalTradeRow[] }[]
    }>('PARSE_WORKBOOK', { fileName, buffer, selectedSheetNames })
  },

  terminate() {
    ingestClient.terminate()
  },
}
