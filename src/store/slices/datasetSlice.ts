import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { DatasetSheetMeta, IngestSheetPreview } from '@/types/atlas'
import { deleteEncryptedUploadSheet, saveEncryptedUploadSheet } from '@/lib/opfs'
import { getRuntimeUploadsKey } from '@/store/slices/sessionSlice'
import { ingestRpc, queryRpc } from '@/workers/rpc'

export interface UploadProgress {
  active: boolean
  stage: string
  pct: number
  fileName?: string
}

export interface DatasetSlice {
  sheets: DatasetSheetMeta[]
  activeSheetIds: string[]
  uploadProgress: UploadProgress
  setSheets: (sheets: DatasetSheetMeta[]) => void
  toggleSheet: (sheetId: string) => void
  setActiveSheetIds: (ids: string[]) => void
  removeSheet: (sheetId: string) => Promise<void>
  previewWorkbook: (file: File) => Promise<IngestSheetPreview[]>
  commitWorkbook: (file: File, selectedSheetNames: string[]) => Promise<{
    added: number
    skipped: number
    addedCount: number
    totalRows: number
  }>
}

export const createDatasetSlice: StateCreator<AtlasStore, [], [], DatasetSlice> = (set, get) => ({
  sheets: [],
  activeSheetIds: [],
  uploadProgress: { active: false, stage: '', pct: 0 },

  setSheets: (sheets) => {
    const activeIds = sheets.map((s) => s.id)
    set({
      sheets,
      activeSheetIds: activeIds,
      query: { ...get().query, activeSheetIds: activeIds },
    })
  },

  toggleSheet: (sheetId) => {
    const curr = get().activeSheetIds
    const exists = curr.includes(sheetId)
    const next = exists ? curr.filter((id) => id !== sheetId) : [...curr, sheetId]
    set({
      activeSheetIds: next,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: next },
    })
  },

  setActiveSheetIds: (ids) => {
    set({
      activeSheetIds: ids,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: ids },
    })
  },

  removeSheet: async (sheetId) => {
    const res = await queryRpc.removeSheet(sheetId)
    await deleteEncryptedUploadSheet(sheetId)
    const nextActive = get().activeSheetIds.filter((id) => id !== sheetId)
    set({
      sheets: res.sheets,
      activeSheetIds: nextActive,
      explorerPage: 0,
      query: { ...get().query, activeSheetIds: nextActive },
    })
  },

  previewWorkbook: async (file) => {
    set({
      uploadProgress: { active: true, stage: 'Inspecting workbook sheets…', pct: 25, fileName: file.name },
    })
    try {
      const buffer = await file.arrayBuffer()
      const existingFingerprints = get().sheets.map((s) => s.fingerprint)
      const res = await ingestRpc.previewWorkbook(file.name, buffer, existingFingerprints)
      set({ uploadProgress: { active: false, stage: '', pct: 100, fileName: file.name } })
      return res.previews
    } catch (err) {
      set({ uploadProgress: { active: false, stage: '', pct: 0 } })
      throw err
    }
  },

  commitWorkbook: async (file, selectedSheetNames) => {
    set({
      uploadProgress: { active: true, stage: 'Parsing selected sheets…', pct: 35, fileName: file.name },
    })
    try {
      const buffer = await file.arrayBuffer()
      const parsed = await ingestRpc.parseWorkbook(file.name, buffer, selectedSheetNames)

      set({
        uploadProgress: { active: true, stage: 'Indexing trade records…', pct: 70, fileName: file.name },
      })
      const appended = await queryRpc.appendSheets(parsed.sheets)

      const uploadsKey = getRuntimeUploadsKey()
      if (uploadsKey && parsed.sheets.length > 0) {
        set({
          uploadProgress: { active: true, stage: 'Encrypting local backup…', pct: 90, fileName: file.name },
        })
        for (const s of parsed.sheets) {
          try {
            await saveEncryptedUploadSheet(uploadsKey, s.meta, s.rows)
          } catch {
            // Non-fatal if browser storage quota exceeded
          }
        }
      }

      const addedIds = parsed.sheets.map((s) => s.meta.id)
      const mergedActive = Array.from(new Set([...get().activeSheetIds, ...addedIds]))

      set({
        sheets: appended.sheets,
        activeSheetIds: mergedActive,
        explorerPage: 0,
        query: { ...get().query, activeSheetIds: mergedActive },
        uploadProgress: { active: false, stage: '', pct: 100, fileName: file.name },
      })

      const skipped = Math.max(0, parsed.sheets.length - appended.addedCount)
      return {
        added: appended.addedCount,
        skipped,
        addedCount: appended.addedCount,
        totalRows: appended.totalRows,
      }
    } catch (err) {
      set({ uploadProgress: { active: false, stage: '', pct: 0 } })
      throw err
    }
  },
})
