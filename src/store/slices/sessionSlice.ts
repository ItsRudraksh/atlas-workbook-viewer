import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type {
  AuditLogItem,
  AuditTrailEntry,
  AuthUser,
  FeatureFlagConfig,
  PortfolioProduct,
  SavedView,
  ServerWorkbook,
} from '@/types/atlas'
import { atlasApi } from '@/lib/atlasApi'
import {
  DEFAULT_FEATURE_FLAG_CONFIG,
  isDrawerAllowed,
  isViewAllowed,
  tierIdToNumber,
} from '@/lib/featureTier'
import { SARV_PORTFOLIO_CATALOG } from '@/lib/portfolio'
import { mapWorkbooksToSheets } from '@/store/slices/datasetSlice'
import { clearRowLocatorCache } from '@/workers/rpc'

export type SessionStatus = 'checking' | 'locked' | 'unlocking' | 'ready' | 'error'

function broadcastSessionEvent(type: 'LOCKED' | 'UNLOCKED') {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel('atlas-session-v4')
      ch.postMessage({ type, at: Date.now() })
      ch.close()
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts
    }
  }
}

function normalizeAuditItems(items: AuditLogItem[], fallbackQuery: AtlasStore['query']): AuditTrailEntry[] {
  return items.map((item) => ({
    id: item.id,
    timestamp: item.timestamp,
    action: (item.action as AuditTrailEntry['action']) || 'query',
    label: item.actorName ? `${item.label} · ${item.actorName}` : item.label,
    activeSheetIds: item.activeSheetIds ?? [],
    activeSheetNames: item.activeSheetNames ?? [],
    matchedRows: item.matchedRows ?? 0,
    excludedDuplicates: item.excludedDuplicates ?? false,
    outlierRowsTrimmed: item.outlierRowsTrimmed ?? 0,
    totalKg: item.totalKg ?? 0,
    totalInr: item.totalInr ?? '0',
    totalUsd: item.totalUsd ?? '0',
    queryHash: item.queryHash ?? '',
    querySnapshot: item.querySnapshot ?? fallbackQuery,
  }))
}

export interface SessionSlice {
  status: SessionStatus
  user: AuthUser | null
  features: FeatureFlagConfig
  error: string | null
  idleMinutes: number
  lastActivityAt: number
  bootstrapSession: () => Promise<void>
  login: (identifier: string, password: string) => Promise<void>
  logout: (reason?: string, broadcast?: boolean) => Promise<void>
  lock: (reason?: string, broadcast?: boolean) => Promise<void>
  setFeatures: (features: FeatureFlagConfig) => void
  touchActivity: () => void
}

async function hydrateAuthenticatedWorkspace(
  user: AuthUser,
  features: FeatureFlagConfig,
  set: (partial: Partial<AtlasStore>) => void,
  get: () => AtlasStore,
): Promise<void> {
  const [workbooksRes, viewsRes, catalogRes, auditRes] = await Promise.allSettled([
    atlasApi.listWorkbooks(),
    atlasApi.listViews(),
    atlasApi.getPortfolioCatalog(),
    atlasApi.listAudit(),
  ])

  const workbooks: ServerWorkbook[] =
    workbooksRes.status === 'fulfilled' && Array.isArray(workbooksRes.value)
      ? workbooksRes.value
      : []

  const sheets = mapWorkbooksToSheets(workbooks)
  const activeIds = workbooks.filter((wb) => wb.active).map((wb) => wb.id)

  const savedViews: SavedView[] =
    viewsRes.status === 'fulfilled' && Array.isArray(viewsRes.value)
      ? viewsRes.value
      : []

  const portfolioCatalog: PortfolioProduct[] =
    catalogRes.status === 'fulfilled' &&
    Array.isArray(catalogRes.value) &&
    catalogRes.value.length > 0
      ? catalogRes.value
      : [...SARV_PORTFOLIO_CATALOG]

  const currentQuery = get().query
  const auditTrail: AuditTrailEntry[] =
    auditRes.status === 'fulfilled' && Array.isArray(auditRes.value)
      ? normalizeAuditItems(auditRes.value, currentQuery)
      : []

  const mergedFeatures = features ?? DEFAULT_FEATURE_FLAG_CONFIG
  const tier = tierIdToNumber(mergedFeatures.maxTier)
  const currView = get().view
  const currDrawer = get().drawer

  set({
    status: 'ready',
    user,
    features: mergedFeatures,
    featureTier: tier,
    error: null,
    lastActivityAt: Date.now(),
    workbooks,
    sheets,
    activeSheetIds: activeIds,
    savedViews,
    portfolioCatalog,
    auditTrail,
    view: isViewAllowed(currView, mergedFeatures, user) ? currView : 'directory',
    drawer: isDrawerAllowed(currDrawer, mergedFeatures, user) ? currDrawer : null,
    query: {
      ...currentQuery,
      activeSheetIds: activeIds,
    },
  })
}

export const createSessionSlice: StateCreator<AtlasStore, [], [], SessionSlice> = (set, get) => ({
  status: 'checking',
  user: null,
  features: { ...DEFAULT_FEATURE_FLAG_CONFIG },
  error: null,
  idleMinutes: 60,
  lastActivityAt: Date.now(),

  bootstrapSession: async () => {
    set({ status: 'checking', error: null })
    try {
      const me = await atlasApi.getAuthMe()
      const features = me.features ?? { ...DEFAULT_FEATURE_FLAG_CONFIG }
      if (me.authenticated && me.user) {
        await hydrateAuthenticatedWorkspace(me.user, features, set, get)
      } else {
        set({
          status: 'locked',
          user: null,
          features,
          featureTier: tierIdToNumber(features.maxTier),
          error: null,
        })
      }
    } catch {
      set({
        status: 'locked',
        user: null,
        error: null,
      })
    }
  },

  login: async (identifier: string, password: string) => {
    set({ status: 'unlocking', error: null })
    try {
      const res = await atlasApi.login(identifier.trim(), password)
      if (!res.authenticated || !res.user) {
        throw new Error('Authentication failed. Please check your credentials.')
      }
      const features = res.features ?? { ...DEFAULT_FEATURE_FLAG_CONFIG }
      await hydrateAuthenticatedWorkspace(res.user, features, set, get)
      broadcastSessionEvent('UNLOCKED')
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign in to Atlas Platform.'
      set({ status: 'error', user: null, error: message })
      throw err
    }
  },

  logout: async (reason?: string, broadcast = true) => {
    clearRowLocatorCache()
    try {
      await atlasApi.logout()
    } catch {
      // Proceed with local session teardown even if server session already expired
    }
    set({
      status: 'locked',
      user: null,
      error: reason ?? null,
      workbooks: [],
      sheets: [],
      activeSheetIds: [],
      savedViews: [],
      auditTrail: [],
      reconciliationResult: null,
      reconciling: false,
      portfolioCatalog: [...SARV_PORTFOLIO_CATALOG],
      selectedRowId: null,
      drawer: null,
      commandPaletteOpen: false,
      query: {
        ...get().query,
        activeSheetIds: [],
      },
    })
    if (broadcast) {
      broadcastSessionEvent('LOCKED')
    }
  },

  lock: async (reason?: string, broadcast = true) => {
    await get().logout(reason, broadcast)
  },

  setFeatures: (features: FeatureFlagConfig) => {
    const tier = tierIdToNumber(features.maxTier)
    const user = get().user
    const currView = get().view
    const currDrawer = get().drawer
    set({
      features,
      featureTier: tier,
      view: isViewAllowed(currView, features, user) ? currView : 'directory',
      drawer: isDrawerAllowed(currDrawer, features, user) ? currDrawer : null,
      commandPaletteOpen: tier >= 1 ? get().commandPaletteOpen : false,
    })
  },

  touchActivity: () => {
    set({ lastActivityAt: Date.now() })
  },
})
