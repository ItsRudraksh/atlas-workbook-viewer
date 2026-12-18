import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { DatasetSheetMeta, ServerWorkbook } from '@/types/atlas'
import { atlasApi } from '@/lib/atlasApi'

export interface UploadProgress {
  active: boolean
  stage: string
  pct: number
  message?: string
  fileName?: string
}

export function mapWorkbooksToSheets(workbooks: ServerWorkbook[]): DatasetSheetMeta[] {
  return workbooks.map((wb) => {
    const lowerName = `${wb.displayName} ${wb.originalFilename}`.toLowerCase()
    const direction = lowerName.includes('import') ? 'IMPORT' : 'EXPORT'
    const chapter = lowerName.includes('ch30') || lowerName.includes('30')
      ? '30'
      : lowerName.includes('ch29') || lowerName.includes('29')
        ? '29'
        : 'OTHER'

    const sheetLabel =
      wb.sheets && wb.sheets.length > 0
        ? wb.sheets.map((s) => s.name).join(', ')
        : `${wb.sheetCount || 1} sheet(s)`

    return {
      id: wb.id,
      fileName: wb.displayName || wb.originalFilename,
      sheetName: sheetLabel,
      fingerprint: wb.id,
      direction,
      chapter,
      rows: wb.rowCount,
      dateMin: null,
      dateMax: null,
      importedAt: wb.uploadedAt,
      sourceType: 'upload',
      warnings: [],
    }
  })
}

export interface DatasetSlice {
  workbooks: ServerWorkbook[]
  sheets: DatasetSheetMeta[]
  activeSheetIds: string[]
  uploadProgress: UploadProgress
  refreshWorkbooks: () => Promise<ServerWorkbook[]>
  setSheets: (sheets: DatasetSheetMeta[]) => void
  toggleWorkbook: (workbookId: string) => Promise<void>
  toggleSheet: (sheetId: string) => void
  setActiveSheetIds: (ids: string[]) => void
  deleteWorkbook: (workbookId: string) => Promise<void>
  removeSheet: (sheetId: string) => Promise<void>
  uploadServerWorkbook: (file: File) => Promise<ServerWorkbook>
}

export const createDatasetSlice: StateCreator<AtlasStore, [], [], DatasetSlice> = (set, get) => ({
  workbooks: [],
  sheets: [],
  activeSheetIds: [],
  uploadProgress: { active: false, stage: '', pct: 0 },

  refreshWorkbooks: async () => {
    const workbooks = await atlasApi.listWorkbooks()
    const sheets = mapWorkbooksToSheets(workbooks)
    const activeIds = workbooks.filter((wb) => wb.active).map((wb) => wb.id)
    set({
      workbooks,
      sheets,
      activeSheetIds: activeIds,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: activeIds },
    })
    return workbooks
  },

  setSheets: (sheets) => {
    const activeIds = sheets.map((s) => s.id)
    set({
      sheets,
      activeSheetIds: activeIds,
      query: { ...get().query, activeSheetIds: activeIds },
    })
  },

  toggleWorkbook: async (workbookId) => {
    const existing = get().workbooks.find((w) => w.id === workbookId)
    const nextActive = existing ? !existing.active : !get().activeSheetIds.includes(workbookId)
    const updated = await atlasApi.toggleWorkbook(workbookId, nextActive)
    const workbooks = get().workbooks.map((w) => (w.id === workbookId ? updated : w))
    const sheets = mapWorkbooksToSheets(workbooks)
    const activeIds = workbooks.filter((wb) => wb.active).map((wb) => wb.id)
    set({
      workbooks,
      sheets,
      activeSheetIds: activeIds,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: activeIds },
    })
  },

  toggleSheet: (sheetId) => {
    void get().toggleWorkbook(sheetId)
  },

  setActiveSheetIds: (ids) => {
    const idSet = new Set(ids)
    const workbooks = get().workbooks
    // Optimistically update active state and sync changed workbooks to backend
    const changed = workbooks.filter((wb) => wb.active !== idSet.has(wb.id))
    const nextWorkbooks = workbooks.map((wb) => ({ ...wb, active: idSet.has(wb.id) }))
    set({
      workbooks: nextWorkbooks,
      sheets: mapWorkbooksToSheets(nextWorkbooks),
      activeSheetIds: ids,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: ids },
    })
    for (const wb of changed) {
      void atlasApi.toggleWorkbook(wb.id, idSet.has(wb.id)).catch(() => {
        void get().refreshWorkbooks()
      })
    }
  },

  deleteWorkbook: async (workbookId) => {
    await atlasApi.deleteWorkbook(workbookId)
    const workbooks = get().workbooks.filter((w) => w.id !== workbookId)
    const sheets = mapWorkbooksToSheets(workbooks)
    const activeIds = workbooks.filter((wb) => wb.active).map((wb) => wb.id)
    set({
      workbooks,
      sheets,
      activeSheetIds: activeIds,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: activeIds },
    })
  },

  removeSheet: async (sheetId) => {
    await get().deleteWorkbook(sheetId)
  },

  uploadServerWorkbook: async (file) => {
    set({
      uploadProgress: {
        active: true,
        stage: 'Uploading',
        pct: 5,
        message: `Preparing ${file.name}…`,
        fileName: file.name,
      },
    })
    try {
      const uploaded = await atlasApi.uploadWorkbook(file, (ev) => {
        set({
          uploadProgress: {
            active: true,
            stage: ev.stage,
            pct: ev.percent,
            message: ev.message,
            fileName: file.name,
          },
        })
      })

      await get().refreshWorkbooks()
      set({
        uploadProgress: {
          active: false,
          stage: 'Complete',
          pct: 100,
          message: 'Shared across all team members.',
          fileName: file.name,
        },
      })
      return uploaded
    } catch (err) {
      set({ uploadProgress: { active: false, stage: '', pct: 0 } })
      throw err
    }
  },
})
