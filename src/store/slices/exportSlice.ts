import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import { queryRpc } from '@/workers/rpc'

function triggerCsvDownload(bytes: Uint8Array, filename: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

export interface ExportSlice {
  exporting: boolean
  exportCsv: (kind?: 'filtered' | 'all') => Promise<void>
  exportDirectoryCsv: (level?: 'country' | 'buyer' | 'supplier') => Promise<void>
  exportPivotCsv: () => Promise<void>
}

export const createExportSlice: StateCreator<AtlasStore, [], [], ExportSlice> = (set, get) => ({
  exporting: false,

  exportCsv: async (kind = 'filtered') => {
    set({ exporting: true })
    try {
      const bytes = await queryRpc.exportCsv(kind, get().query)
      triggerCsvDownload(bytes, `atlas-trade-${kind}-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },

  exportDirectoryCsv: async (level) => {
    set({ exporting: true })
    try {
      const bytes = await queryRpc.exportCsv('directory', get().query, level)
      triggerCsvDownload(bytes, `atlas-directory-${level ?? 'auto'}-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },

  exportPivotCsv: async () => {
    set({ exporting: true })
    try {
      const bytes = await queryRpc.exportCsv('pivot', get().query, undefined, get().pivotSpec)
      triggerCsvDownload(bytes, `atlas-pivot-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },
})
