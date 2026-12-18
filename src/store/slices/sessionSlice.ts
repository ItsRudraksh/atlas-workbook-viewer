import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import { decodeAccessCode, deriveKeys, zeroizeBytes } from '@/lib/security'
import {
  loadEncryptedAuditTrail,
  loadEncryptedPortfolioCatalog,
  loadEncryptedUploadSheets,
  loadEncryptedViews,
} from '@/lib/opfs'
import { SARV_PORTFOLIO_CATALOG } from '@/lib/portfolio'
import { ingestRpc, queryRpc } from '@/workers/rpc'

export type SessionStatus = 'locked' | 'unlocking' | 'ready' | 'error'

// Kept strictly in module memory (never serialized to localStorage or Zustand devtools)
let runtimeViewsKey: CryptoKey | null = null
let runtimeUploadsKey: CryptoKey | null = null

export function getRuntimeViewsKey(): CryptoKey | null {
  return runtimeViewsKey
}

export function getRuntimeUploadsKey(): CryptoKey | null {
  return runtimeUploadsKey
}

export function clearRuntimeKeys(): void {
  runtimeViewsKey = null
  runtimeUploadsKey = null
}

function broadcastSessionEvent(type: 'LOCKED' | 'UNLOCKED') {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel('atlas-session-v1')
      ch.postMessage({ type, at: Date.now() })
      ch.close()
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts
    }
  }
}

export interface SessionSlice {
  status: SessionStatus
  error: string | null
  idleMinutes: number
  lastActivityAt: number
  unlock: (code: string) => Promise<void>
  lock: (reason?: string, broadcast?: boolean) => Promise<void>
  touchActivity: () => void
}

export const createSessionSlice: StateCreator<AtlasStore, [], [], SessionSlice> = (set, get) => ({
  status: 'locked',
  error: null,
  idleMinutes: 30,
  lastActivityAt: Date.now(),

  unlock: async (code: string) => {
    set({ status: 'unlocking', error: null })
    let masterBytes: Uint8Array | null = null
    try {
      // Validate code locally first before fetching snapshot
      masterBytes = decodeAccessCode(code)
      const derived = await deriveKeys(masterBytes)
      zeroizeBytes(masterBytes)
      masterBytes = null

      const res = await fetch('/snapshot.bin', { cache: 'no-store' })
      if (!res.ok) {
        throw new Error(`Failed to fetch encrypted snapshot (HTTP ${res.status})`)
      }
      const buffer = await res.arrayBuffer()

      const initResult = await queryRpc.initSnapshot(buffer, code)

      runtimeViewsKey = derived.viewsKey
      runtimeUploadsKey = derived.uploadsKey

      // Hydrate locally persisted encrypted uploads, saved views, portfolio catalog & audit trail
      let allSheets = initResult.sheets
      try {
        const persistedUploads = await loadEncryptedUploadSheets(derived.uploadsKey)
        if (persistedUploads.length > 0) {
          const appended = await queryRpc.appendSheets(persistedUploads)
          allSheets = appended.sheets
        }
      } catch {
        // Non-fatal if OPFS/IDB unavailable
      }

      let savedViews = get().savedViews
      try {
        savedViews = await loadEncryptedViews(derived.viewsKey)
      } catch {
        savedViews = []
      }

      let portfolioCatalog = [...SARV_PORTFOLIO_CATALOG]
      try {
        const persistedCatalog = await loadEncryptedPortfolioCatalog(derived.viewsKey)
        if (persistedCatalog && persistedCatalog.length > 0) {
          portfolioCatalog = persistedCatalog
        }
      } catch {
        portfolioCatalog = [...SARV_PORTFOLIO_CATALOG]
      }

      let auditTrail = get().auditTrail
      try {
        auditTrail = await loadEncryptedAuditTrail(derived.viewsKey)
      } catch {
        auditTrail = []
      }

      const activeIds = allSheets.map((s) => s.id)
      set({
        status: 'ready',
        error: null,
        lastActivityAt: Date.now(),
        sheets: allSheets,
        activeSheetIds: activeIds,
        savedViews,
        portfolioCatalog,
        auditTrail,
        query: {
          ...get().query,
          activeSheetIds: activeIds,
        },
      })

      broadcastSessionEvent('UNLOCKED')
    } catch (err) {
      if (masterBytes) zeroizeBytes(masterBytes)
      clearRuntimeKeys()
      const message = err instanceof Error ? err.message : 'Failed to unlock Atlas workspace'
      set({ status: 'error', error: message })
      throw err
    }
  },

  lock: async (reason?: string, broadcast = true) => {
    clearRuntimeKeys()
    await queryRpc.lock()
    ingestRpc.terminate()
    set({
      status: 'locked',
      error: reason ?? null,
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

  touchActivity: () => {
    set({ lastActivityAt: Date.now() })
  },
})
