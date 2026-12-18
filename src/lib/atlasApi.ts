import type {
  AdminUserItem,
  AuditLogItem,
  AuthMeResponse,
  AuthRole,
  CanonicalTradeRow,
  CompetitorBenchmarkResult,
  DirectoryResult,
  ExplorerPageResult,
  FeatureFlagConfig,
  NetworkResult,
  OverviewResult,
  PivotResult,
  PivotSpec,
  PortfolioProduct,
  PortfolioResult,
  QualityResult,
  QueryState,
  RowDetailResponse,
  SavedView,
  ServerWorkbook,
  TimeGrain,
  WorkbookUploadProgressEvent,
} from '@/types/atlas'

export const API_BASE = '/api/v1'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function getCsrfToken(cookieString?: string): string | null {
  const source =
    cookieString ?? (typeof document !== 'undefined' ? document.cookie : '')
  if (!source) return null
  const parts = source.split(';')
  for (const raw of parts) {
    const idx = raw.indexOf('=')
    if (idx < 0) continue
    const key = raw.slice(0, idx).trim()
    if (key === 'XSRF-TOKEN') {
      const val = raw.slice(idx + 1).trim()
      try {
        return decodeURIComponent(val)
      } catch {
        return val
      }
    }
  }
  return null
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let message = `Request failed (HTTP ${res.status})`
  let code: string | undefined
  let details: unknown

  try {
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      const body = (await res.json()) as Record<string, unknown>
      if (typeof body.message === 'string' && body.message.trim()) {
        message = body.message
      } else if (typeof body.error === 'string' && body.error.trim()) {
        message = body.error
      } else if (typeof body.detail === 'string' && body.detail.trim()) {
        message = body.detail
      }
      if (typeof body.code === 'string') code = body.code
      details = body
    } else {
      const text = (await res.text()).trim()
      if (text) message = text.slice(0, 300)
    }
  } catch {
    // Fall back to default HTTP status message
  }

  return new ApiError(message, res.status, code, details)
}

interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  headers?: Record<string, string>
  responseType?: 'json' | 'blob' | 'void'
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    Accept: options.responseType === 'blob' ? '*/*' : 'application/json',
    ...options.headers,
  }

  let bodyInit: BodyInit | undefined
  if (options.body instanceof FormData) {
    bodyInit = options.body
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    bodyInit = JSON.stringify(options.body)
  }

  if (MUTATING_METHODS.has(method)) {
    const token = getCsrfToken()
    if (token) {
      headers['X-XSRF-TOKEN'] = token
    }
  }

  const url = path.startsWith('http') || path.startsWith('/api/')
    ? path
    : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`

  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: bodyInit,
    signal: options.signal,
  })

  if (!res.ok) {
    throw await parseErrorResponse(res)
  }

  if (options.responseType === 'void' || res.status === 204) {
    return undefined as T
  }

  if (options.responseType === 'blob') {
    return (await res.blob()) as T
  }

  const text = await res.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export interface CreateUserPayload {
  email: string
  username: string
  displayName: string
  password: string
  role: AuthRole
  permissions: string[]
}

export interface SaveViewPayload {
  name: string
  view: SavedView['view']
  query: QueryState
}

function isServerWorkbook(value: unknown): value is ServerWorkbook {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'originalFilename' in value
  )
}

function subscribeUploadJobEvents(
  jobId: string,
  onProgress?: (ev: WorkbookUploadProgressEvent) => void,
): Promise<ServerWorkbook> {
  return new Promise<ServerWorkbook>((resolve, reject) => {
    if (typeof EventSource === 'undefined') {
      reject(new ApiError('Server-Sent Events are not supported in this environment.', 0))
      return
    }

    const es = new EventSource(`${API_BASE}/workbooks/jobs/${encodeURIComponent(jobId)}/events`, {
      withCredentials: true,
    })

    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      es.close()
      fn()
    }

    es.addEventListener('progress', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as WorkbookUploadProgressEvent
        onProgress?.({
          stage: data.stage || 'Processing',
          percent: Number.isFinite(data.percent) ? data.percent : 0,
          message: data.message || '',
        })
      } catch {
        // Ignore malformed progress chunks
      }
    })

    es.addEventListener('complete', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as {
          workbook?: ServerWorkbook
        } & Partial<ServerWorkbook>
        const wb = data.workbook ?? (isServerWorkbook(data) ? data : null)
        if (wb) {
          onProgress?.({ stage: 'Complete', percent: 100, message: 'Workbook ready for all team members.' })
          finish(() => resolve(wb))
        } else {
          finish(() => reject(new ApiError('Upload completed without workbook metadata.', 500)))
        }
      } catch {
        finish(() => reject(new ApiError('Failed to parse upload completion payload.', 500)))
      }
    })

    es.addEventListener('error', (event) => {
      const msgEvent = event as MessageEvent<string>
      if (typeof msgEvent.data === 'string' && msgEvent.data.trim()) {
        try {
          const parsed = JSON.parse(msgEvent.data) as { message?: string }
          finish(() => reject(new ApiError(parsed.message || 'Workbook ingestion failed.', 500)))
          return
        } catch {
          finish(() => reject(new ApiError(msgEvent.data, 500)))
          return
        }
      }
      if (es.readyState === EventSource.CLOSED) {
        finish(() => reject(new ApiError('Connection to upload progress stream closed unexpectedly.', 0)))
      }
    })
  })
}

export const atlasApi = {
  // ---- Auth ----
  getAuthMe(signal?: AbortSignal) {
    return apiFetch<AuthMeResponse>('/auth/me', { method: 'GET', signal })
  },

  login(identifier: string, password: string) {
    return apiFetch<AuthMeResponse>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    })
  },

  logout() {
    return apiFetch<{ ok?: boolean } | void>('/auth/logout', {
      method: 'POST',
    })
  },

  changePassword(currentPassword: string, newPassword: string) {
    return apiFetch<{ ok: boolean }>('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    })
  },

  // ---- Admin Users ----
  listUsers(signal?: AbortSignal) {
    return apiFetch<AdminUserItem[]>('/admin/users', { method: 'GET', signal })
  },

  createUser(payload: CreateUserPayload) {
    return apiFetch<AdminUserItem>('/admin/users', {
      method: 'POST',
      body: payload,
    })
  },

  updateUserPermissions(id: string, permissions: string[]) {
    return apiFetch<AdminUserItem>(`/admin/users/${encodeURIComponent(id)}/permissions`, {
      method: 'PATCH',
      body: { permissions },
    })
  },

  updateUserStatus(id: string, active: boolean) {
    return apiFetch<AdminUserItem>(`/admin/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { active },
    })
  },

  resetUserPassword(id: string, newPassword: string) {
    return apiFetch<{ ok: boolean }>(`/admin/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: { newPassword },
    })
  },

  deleteUser(id: string) {
    return apiFetch<{ ok: boolean }>(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  // ---- Feature Flags ----
  getFeatures(signal?: AbortSignal) {
    return apiFetch<FeatureFlagConfig>('/features', { method: 'GET', signal })
  },

  updateFeatures(config: FeatureFlagConfig) {
    return apiFetch<FeatureFlagConfig>('/superadmin/features', {
      method: 'PUT',
      body: config,
    })
  },

  // ---- Shared Workbooks ----
  listWorkbooks(signal?: AbortSignal) {
    return apiFetch<ServerWorkbook[]>('/workbooks', { method: 'GET', signal })
  },

  async uploadWorkbook(
    file: File,
    onProgress?: (ev: WorkbookUploadProgressEvent) => void,
    signal?: AbortSignal,
  ): Promise<ServerWorkbook> {
    onProgress?.({
      stage: 'Uploading',
      percent: 10,
      message: `Streaming ${file.name} to Atlas server…`,
    })

    const formData = new FormData()
    formData.append('file', file)

    const res = await apiFetch<ServerWorkbook | { jobId: string }>('/workbooks/upload', {
      method: 'POST',
      body: formData,
      signal,
    })

    if (isServerWorkbook(res)) {
      onProgress?.({
        stage: 'Complete',
        percent: 100,
        message: 'Workbook ingested and shared with your team.',
      })
      return res
    }

    if (res && typeof res === 'object' && 'jobId' in res && typeof res.jobId === 'string') {
      onProgress?.({
        stage: 'Ingesting',
        percent: 25,
        message: 'Converting workbook to columnar Parquet on server…',
      })
      return subscribeUploadJobEvents(res.jobId, onProgress)
    }

    throw new ApiError('Unexpected upload response from Atlas server.', 500)
  },

  toggleWorkbook(id: string, active: boolean) {
    return apiFetch<ServerWorkbook>(`/workbooks/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
      body: { active },
    })
  },

  deleteWorkbook(id: string) {
    return apiFetch<{ ok: boolean }>(`/workbooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  // ---- Server-Side DuckDB Analytics Queries ----
  queryOverview(query: QueryState, grain: TimeGrain = 'month', signal?: AbortSignal) {
    return apiFetch<OverviewResult>('/query/overview', {
      method: 'POST',
      body: { query, grain },
      signal,
    })
  },

  queryDirectory(
    query: QueryState,
    level?: 'country' | 'buyer' | 'supplier',
    signal?: AbortSignal,
  ) {
    return apiFetch<DirectoryResult>('/query/directory', {
      method: 'POST',
      body: { query, level },
      signal,
    })
  },

  queryNetwork(query: QueryState, mode: 'companies' | 'states', signal?: AbortSignal) {
    return apiFetch<NetworkResult>('/query/network', {
      method: 'POST',
      body: { query, mode },
      signal,
    })
  },

  queryExplorer(
    query: QueryState,
    offset: number,
    limit: number,
    sortField: keyof CanonicalTradeRow,
    sortDesc: boolean,
    signal?: AbortSignal,
  ) {
    return apiFetch<ExplorerPageResult>('/query/explorer', {
      method: 'POST',
      body: { query, offset, limit, sortField, sortDesc },
      signal,
    })
  },

  queryPivot(query: QueryState, spec: PivotSpec, signal?: AbortSignal) {
    return apiFetch<PivotResult>('/query/pivot', {
      method: 'POST',
      body: { query, spec },
      signal,
    })
  },

  queryQuality(query: QueryState, signal?: AbortSignal) {
    return apiFetch<QualityResult>('/query/quality', {
      method: 'POST',
      body: { query },
      signal,
    })
  },

  queryPortfolio(query: QueryState, catalog: PortfolioProduct[], signal?: AbortSignal) {
    return apiFetch<PortfolioResult>('/query/portfolio', {
      method: 'POST',
      body: { query, catalog },
      signal,
    })
  },

  queryCompetitors(query: QueryState, competitorNames?: string[], signal?: AbortSignal) {
    return apiFetch<CompetitorBenchmarkResult>('/query/competitors', {
      method: 'POST',
      body: { query, competitorNames },
      signal,
    })
  },

  getRowDetail(workbookId: string, rowIdx: number, signal?: AbortSignal) {
    return apiFetch<RowDetailResponse>(
      `/query/row/${encodeURIComponent(workbookId)}/${encodeURIComponent(String(rowIdx))}`,
      { method: 'GET', signal },
    )
  },

  // ---- Exports ----
  exportCsvBlob(payload: {
    kind: 'filtered' | 'all' | 'directory' | 'pivot'
    query: QueryState
    level?: 'country' | 'buyer' | 'supplier'
    spec?: PivotSpec
  }) {
    return apiFetch<Blob>('/export/csv', {
      method: 'POST',
      body: payload,
      responseType: 'blob',
    })
  },

  exportXlsxBlob(payload: {
    query: QueryState
    title?: string
  }) {
    return apiFetch<Blob>('/export/xlsx', {
      method: 'POST',
      body: payload,
      responseType: 'blob',
    })
  },

  // ---- Portfolio Catalog ----
  getPortfolioCatalog(signal?: AbortSignal) {
    return apiFetch<PortfolioProduct[]>('/portfolio/catalog', { method: 'GET', signal })
  },

  savePortfolioCatalog(catalog: PortfolioProduct[]) {
    return apiFetch<PortfolioProduct[]>('/portfolio/catalog', {
      method: 'PUT',
      body: catalog,
    })
  },

  // ---- Saved Views ----
  listViews(signal?: AbortSignal) {
    return apiFetch<SavedView[]>('/views', { method: 'GET', signal })
  },

  createView(payload: SaveViewPayload) {
    return apiFetch<SavedView>('/views', {
      method: 'POST',
      body: payload,
    })
  },

  deleteView(id: string) {
    return apiFetch<{ ok: boolean }>(`/views/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  // ---- Audit Log ----
  listAudit(signal?: AbortSignal) {
    return apiFetch<AuditLogItem[]>('/audit', { method: 'GET', signal })
  },
}
