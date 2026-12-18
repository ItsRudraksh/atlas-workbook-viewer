import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type {
  CanonicalTradeRow,
  FilterCondition,
  PivotSpec,
  QueryState,
} from '@/types/atlas'

export const DEFAULT_QUERY_STATE: QueryState = {
  activeSheetIds: [],
  q: '',
  searchMode: 'smart',
  searchScope: 'all',
  direction: 'ALL',
  chapter: 'ALL',
  materialClass: 'ALL',
  dateStart: '',
  dateEnd: '',
  excludeDuplicates: false,
  filters: [],
  filterLogic: 'AND',
  countryFilter: null,
  buyerFilter: null,
  supplierFilter: null,
  stateFilter: null,
  unitFilter: null,
  hsFilter: null,
  productFilter: null,
}

export const DEFAULT_PIVOT_SPEC: PivotSpec = {
  groupBy: ['partnerCountry', 'productDesc'],
  grain: 'month',
  sortBy: 'totalInr',
  desc: true,
  limit: 200,
}

export interface ExplorerSort {
  field: keyof CanonicalTradeRow
  desc: boolean
}

export interface QuerySlice {
  query: QueryState
  pivotSpec: PivotSpec
  explorerSort: ExplorerSort
  explorerPage: number
  setQuery: (patch: Partial<QueryState>) => void
  resetQuery: () => void
  addFilter: (filter: Omit<FilterCondition, 'id'> | FilterCondition) => void
  removeFilter: (id: string) => void
  updateFilter: (id: string, patch: Partial<FilterCondition>) => void
  clearFilters: () => void
  setPivotSpec: (patch: Partial<PivotSpec>) => void
  setExplorerSort: (field: keyof CanonicalTradeRow, desc?: boolean) => void
  setExplorerPage: (page: number) => void
}

export const createQuerySlice: StateCreator<AtlasStore, [], [], QuerySlice> = (set, get) => ({
  query: { ...DEFAULT_QUERY_STATE },
  pivotSpec: { ...DEFAULT_PIVOT_SPEC },
  explorerSort: { field: 'date', desc: true },
  explorerPage: 0,

  setQuery: (patch) => {
    set({
      query: { ...get().query, ...patch },
      explorerPage: 0,
    })
  },

  resetQuery: () => {
    const activeSheetIds = get().activeSheetIds
    set({
      query: { ...DEFAULT_QUERY_STATE, activeSheetIds },
      explorerPage: 0,
    })
  },

  addFilter: (filter) => {
    const id = 'id' in filter && filter.id ? filter.id : `flt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const next: FilterCondition = { ...filter, id }
    set({
      query: { ...get().query, filters: [...get().query.filters, next] },
      explorerPage: 0,
    })
  },

  removeFilter: (id) => {
    set({
      query: { ...get().query, filters: get().query.filters.filter((f) => f.id !== id) },
      explorerPage: 0,
    })
  },

  updateFilter: (id, patch) => {
    set({
      query: {
        ...get().query,
        filters: get().query.filters.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      },
      explorerPage: 0,
    })
  },

  clearFilters: () => {
    set({
      query: {
        ...get().query,
        filters: [],
        countryFilter: null,
        buyerFilter: null,
        supplierFilter: null,
        stateFilter: null,
        unitFilter: null,
        hsFilter: null,
        productFilter: null,
      },
      explorerPage: 0,
    })
  },

  setPivotSpec: (patch) => {
    set({ pivotSpec: { ...get().pivotSpec, ...patch } })
  },

  setExplorerSort: (field, desc) => {
    const current = get().explorerSort
    const nextDesc = desc !== undefined ? desc : current.field === field ? !current.desc : true
    set({
      explorerSort: { field, desc: nextDesc },
      explorerPage: 0,
    })
  },

  setExplorerPage: (page) => {
    set({ explorerPage: Math.max(0, page) })
  },
})
