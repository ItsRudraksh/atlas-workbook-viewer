import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { AuditTrailEntry, ExecutiveReportFormat } from '@/types/atlas'
import { atlasApi } from '@/lib/atlasApi'
import { buildWordReport } from '@/lib/reports/wordReport'
import { buildPdfReport } from '@/lib/reports/pdfReport'
import { buildExcelReport } from '@/lib/reports/excelReport'
import { computeQueryHash } from '@/store/slices/auditSlice'
import { queryRpc } from '@/workers/rpc'

function triggerBlobDownload(blob: Blob, filename: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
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
  exportServerXlsx: (customTitle?: string) => Promise<void>
  generateExecutiveReport: (
    format: ExecutiveReportFormat,
    customTitle?: string,
  ) => Promise<AuditTrailEntry>
}

export const createExportSlice: StateCreator<AtlasStore, [], [], ExportSlice> = (set, get) => ({
  exporting: false,

  exportCsv: async (kind = 'filtered') => {
    set({ exporting: true })
    try {
      const blob = await atlasApi.exportCsvBlob({ kind, query: get().query })
      triggerBlobDownload(blob, `atlas-trade-${kind}-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },

  exportDirectoryCsv: async (level) => {
    set({ exporting: true })
    try {
      const blob = await atlasApi.exportCsvBlob({ kind: 'directory', query: get().query, level })
      triggerBlobDownload(blob, `atlas-directory-${level ?? 'auto'}-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },

  exportPivotCsv: async () => {
    set({ exporting: true })
    try {
      const blob = await atlasApi.exportCsvBlob({
        kind: 'pivot',
        query: get().query,
        spec: get().pivotSpec,
      })
      triggerBlobDownload(blob, `atlas-pivot-${dateStamp()}.csv`)
    } finally {
      set({ exporting: false })
    }
  },

  exportServerXlsx: async (customTitle?: string) => {
    set({ exporting: true })
    try {
      const blob = await atlasApi.exportXlsxBlob({
        query: get().query,
        title: customTitle?.trim() || undefined,
      })
      triggerBlobDownload(blob, `Atlas-Export-${dateStamp()}.xlsx`)
    } finally {
      set({ exporting: false })
    }
  },

  generateExecutiveReport: async (format: ExecutiveReportFormat, customTitle?: string) => {
    set({ exporting: true })
    try {
      const query = get().query
      const activeIdSet = new Set(query.activeSheetIds)
      const activeSheets = get().sheets.filter((s) => activeIdSet.has(s.id))

      const [directory, overview, quality, explorerPage, queryHash] = await Promise.all([
        queryRpc.queryDirectory(query),
        queryRpc.queryOverview(query, 'month'),
        queryRpc.queryQuality(query),
        queryRpc.queryExplorer(query, 0, 10_000, 'date', true),
        computeQueryHash(query, query.activeSheetIds),
      ])

      const title =
        customTitle?.trim() ||
        (query.q.trim()
          ? `Executive Trade Intelligence Report — ${query.q.trim()}`
          : 'Atlas Executive Trade Intelligence Summary')

      const directionLabel = query.direction === 'ALL' ? 'Export & Import' : query.direction
      const subtitle = `${directionLabel} Analysis • ${overview.stats.totalRows.toLocaleString('en-IN')} Shipments • ${activeSheets.length} Active Workbook(s)`

      let blob: Blob
      let action: AuditTrailEntry['action']

      if (format === 'docx') {
        blob = await buildWordReport({
          title,
          subtitle,
          queryHash,
          activeSheets,
          directory,
          overview,
          quality,
        })
        action = 'report_docx'
      } else if (format === 'pdf') {
        blob = await buildPdfReport({
          title,
          subtitle,
          queryHash,
          activeSheets,
          directory,
          overview,
          quality,
        })
        action = 'report_pdf'
      } else {
        blob = await buildExcelReport({
          title,
          queryHash,
          activeSheets,
          directory,
          overview,
          quality,
          sampleRows: explorerPage.rows,
        })
        action = 'report_xlsx'
      }

      triggerBlobDownload(blob, `Atlas-Report-${dateStamp()}.${format}`)

      const outlierRowsTrimmed = directory.groups.reduce(
        (acc, g) => acc + (g.rateSummary?.outlierRows ?? 0),
        0,
      )

      const auditEntry = await get().recordAuditEntry({
        action,
        label: `${title} (.${format})`,
        activeSheetIds: [...query.activeSheetIds],
        activeSheetNames: activeSheets.map((s) => `${s.fileName} (${s.sheetName})`),
        matchedRows: overview.stats.totalRows,
        excludedDuplicates: query.excludeDuplicates,
        outlierRowsTrimmed,
        totalKg: overview.stats.totalKg,
        totalInr: overview.stats.totalInr,
        totalUsd: overview.stats.totalUsd,
        querySnapshot: query,
      })

      return auditEntry
    } finally {
      set({ exporting: false })
    }
  },
})
