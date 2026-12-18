import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { SavedView } from '@/types/atlas'
import { saveEncryptedViews } from '@/lib/opfs'
import { getRuntimeViewsKey } from '@/store/slices/sessionSlice'

export interface ViewsSlice {
  savedViews: SavedView[]
  saveCurrentView: (name: string) => Promise<SavedView>
  applySavedView: (id: string) => void
  deleteSavedView: (id: string) => Promise<void>
}

export const createViewsSlice: StateCreator<AtlasStore, [], [], ViewsSlice> = (set, get) => ({
  savedViews: [],

  saveCurrentView: async (name: string) => {
    const trimmed = name.trim() || 'Untitled View'
    const newView: SavedView = {
      id: `view_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      createdAt: new Date().toISOString(),
      view: get().view,
      query: structuredClone(get().query),
    }

    const next = [newView, ...get().savedViews]
    set({ savedViews: next })

    const key = getRuntimeViewsKey()
    if (key) {
      try {
        await saveEncryptedViews(key, next)
      } catch {
        // Non-fatal
      }
    }
    return newView
  },

  applySavedView: (id: string) => {
    const found = get().savedViews.find((v) => v.id === id)
    if (!found) return
    const validIds = new Set(get().sheets.map((s) => s.id))
    const filteredActive = found.query.activeSheetIds.filter((sid) => validIds.has(sid))
    const activeSheetIds = filteredActive.length > 0 ? filteredActive : get().sheets.map((s) => s.id)

    set({
      view: found.view,
      activeSheetIds,
      explorerPage: 0,
      query: { ...structuredClone(found.query), activeSheetIds },
    })
  },

  deleteSavedView: async (id: string) => {
    const next = get().savedViews.filter((v) => v.id !== id)
    set({ savedViews: next })

    const key = getRuntimeViewsKey()
    if (key) {
      try {
        await saveEncryptedViews(key, next)
      } catch {
        // Non-fatal
      }
    }
  },
})
