import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { SavedView } from '@/types/atlas'
import { atlasApi } from '@/lib/atlasApi'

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
    const payload = {
      name: trimmed,
      view: get().view,
      query: structuredClone(get().query),
    }

    const created = await atlasApi.createView(payload)
    const next = [created, ...get().savedViews.filter((v) => v.id !== created.id)]
    set({ savedViews: next })
    return created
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
    await atlasApi.deleteView(id)
    const next = get().savedViews.filter((v) => v.id !== id)
    set({ savedViews: next })
  },
})
