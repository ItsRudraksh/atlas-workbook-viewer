import { create } from 'zustand'
import { createSessionSlice, type SessionSlice } from '@/store/slices/sessionSlice'
import { createDatasetSlice, type DatasetSlice } from '@/store/slices/datasetSlice'
import { createQuerySlice, type QuerySlice } from '@/store/slices/querySlice'
import { createUiSlice, type UiSlice } from '@/store/slices/uiSlice'
import { createViewsSlice, type ViewsSlice } from '@/store/slices/viewsSlice'
import { createExportSlice, type ExportSlice } from '@/store/slices/exportSlice'
import { createPortfolioSlice, type PortfolioSlice } from '@/store/slices/portfolioSlice'
import { createAuditSlice, type AuditSlice } from '@/store/slices/auditSlice'

export type AtlasStore = SessionSlice &
  DatasetSlice &
  QuerySlice &
  UiSlice &
  ViewsSlice &
  ExportSlice &
  PortfolioSlice &
  AuditSlice

export const useAtlasStore = create<AtlasStore>()((...a) => ({
  ...createSessionSlice(...a),
  ...createDatasetSlice(...a),
  ...createQuerySlice(...a),
  ...createUiSlice(...a),
  ...createViewsSlice(...a),
  ...createExportSlice(...a),
  ...createPortfolioSlice(...a),
  ...createAuditSlice(...a),
}))

export { DEFAULT_QUERY_STATE, DEFAULT_PIVOT_SPEC } from '@/store/slices/querySlice'
export { DEFAULT_VISIBLE_COLUMNS, type CurrencyDisplayMode } from '@/store/slices/uiSlice'
export type { SessionStatus } from '@/store/slices/sessionSlice'
export type { UploadProgress } from '@/store/slices/datasetSlice'
export type { PortfolioSlice } from '@/store/slices/portfolioSlice'
export type { AuditSlice } from '@/store/slices/auditSlice'
