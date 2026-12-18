import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type {
  AuditTrailEntry,
  QueryState,
  ReconciliationResult,
} from '@/types/atlas'
import {
  deleteEncryptedAuditTrail,
  saveEncryptedAuditTrail,
} from '@/lib/opfs'
import {
  parseBillingFile,
  reconcileBillingWithCustoms,
} from '@/lib/reconcile'
import { getRuntimeViewsKey } from '@/store/slices/sessionSlice'
import { queryRpc } from '@/workers/rpc'

const MAX_AUDIT_ENTRIES = 200
const TEXT_ENCODER = new TextEncoder()

/**
 * Computes a deterministic SHA-256 hex digest over the active sheet IDs and query state.
 */
export async function computeQueryHash(
  query: QueryState,
  activeSheetIds: string[],
): Promise<string> {
  const payload = JSON.stringify({
    activeSheetIds: [...activeSheetIds].sort(),
    query,
  })
  const bytes = TEXT_ENCODER.encode(payload)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return hex
}

export interface AuditSlice {
  auditTrail: AuditTrailEntry[]
  recordAuditEntry: (
    entry: Omit<AuditTrailEntry, 'id' | 'timestamp' | 'queryHash'>,
  ) => Promise<AuditTrailEntry>
  clearAuditTrail: () => Promise<void>
  restoreFromAudit: (entryId: string) => void
  reconciliationResult: ReconciliationResult | null
  reconciling: boolean
  runReconciliation: (file: File) => Promise<ReconciliationResult>
  clearReconciliation: () => void
}

export const createAuditSlice: StateCreator<AtlasStore, [], [], AuditSlice> = (set, get) => ({
  auditTrail: [],
  reconciliationResult: null,
  reconciling: false,

  recordAuditEntry: async (entry) => {
    const querySnapshot = structuredClone(entry.querySnapshot)
    const queryHash = await computeQueryHash(querySnapshot, entry.activeSheetIds)

    const fullEntry: AuditTrailEntry = {
      ...entry,
      querySnapshot,
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      queryHash,
    }

    const next = [fullEntry, ...get().auditTrail].slice(0, MAX_AUDIT_ENTRIES)
    set({ auditTrail: next })

    const key = getRuntimeViewsKey()
    if (key) {
      try {
        await saveEncryptedAuditTrail(key, next)
      } catch {
        // Non-fatal if OPFS/IDB is unavailable
      }
    }

    return fullEntry
  },

  clearAuditTrail: async () => {
    set({ auditTrail: [] })
    try {
      await deleteEncryptedAuditTrail()
    } catch {
      // Non-fatal
    }
  },

  restoreFromAudit: (entryId: string) => {
    const found = get().auditTrail.find((e) => e.id === entryId)
    if (!found) return

    const validIds = new Set(get().sheets.map((s) => s.id))
    const filteredActive = found.querySnapshot.activeSheetIds.filter((sid) => validIds.has(sid))
    const activeSheetIds =
      filteredActive.length > 0 ? filteredActive : get().sheets.map((s) => s.id)

    set({
      view: 'explorer',
      drawer: null,
      explorerPage: 0,
      activeSheetIds,
      query: {
        ...structuredClone(found.querySnapshot),
        activeSheetIds,
      },
    })
  },

  runReconciliation: async (file: File) => {
    set({ reconciling: true })
    try {
      const billingRows = await parseBillingFile(file)
      const query = get().query
      const explorerPage = await queryRpc.queryExplorer(query, 0, 50_000, 'date', true)
      const result = reconcileBillingWithCustoms(file.name, billingRows, explorerPage.rows)

      set({ reconciliationResult: result })

      const activeIdSet = new Set(query.activeSheetIds)
      const activeSheets = get().sheets.filter((s) => activeIdSet.has(s.id))

      await get().recordAuditEntry({
        action: 'reconcile',
        label: `Reconciled ${file.name} (${result.matchedCount}/${result.totalBillingRows} matched)`,
        activeSheetIds: [...query.activeSheetIds],
        activeSheetNames: activeSheets.map((s) => `${s.fileName} (${s.sheetName})`),
        matchedRows: explorerPage.totalRows,
        excludedDuplicates: query.excludeDuplicates,
        outlierRowsTrimmed: 0,
        totalKg: result.totalCustomsKg,
        totalInr: result.totalCustomsInr,
        totalUsd: explorerPage.stats.totalUsd,
        querySnapshot: query,
      })

      return result
    } finally {
      set({ reconciling: false })
    }
  },

  clearReconciliation: () => {
    set({ reconciliationResult: null })
  },
})
