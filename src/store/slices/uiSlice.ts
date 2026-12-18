import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type {
  AppView,
  CanonicalTradeRow,
  DirectoryMode,
  DrawerId,
  ThemePreference,
} from '@/types/atlas'

export type CurrencyDisplayMode = 'INR' | 'USD'

const LS_THEME_KEY = 'atlas_ui_theme'
const LS_CURRENCY_KEY = 'atlas_ui_currency'

export const DEFAULT_VISIBLE_COLUMNS: (keyof CanonicalTradeRow)[] = [
  'date',
  'direction',
  'productDesc',
  'hsCode',
  'indianParty',
  'foreignParty',
  'partnerCountry',
  'qtyKg',
  'unit',
  'totalValueInr',
  'totalValueUsd',
  'unitRateUsd',
  'indianState',
]

function readStoredTheme(): ThemePreference {
  if (typeof localStorage === 'undefined') return 'system'
  const val = localStorage.getItem(LS_THEME_KEY)
  if (val === 'light' || val === 'dark' || val === 'system') return val
  return 'system'
}

function readStoredCurrency(): CurrencyDisplayMode {
  if (typeof localStorage === 'undefined') return 'INR'
  const val = localStorage.getItem(LS_CURRENCY_KEY)
  if (val === 'INR' || val === 'USD') return val
  return 'INR'
}

export interface UiSlice {
  view: AppView
  directoryMode: DirectoryMode
  theme: ThemePreference
  drawer: DrawerId
  selectedRowId: number | null
  commandPaletteOpen: boolean
  visibleColumns: (keyof CanonicalTradeRow)[]
  currencyMode: CurrencyDisplayMode
  setView: (view: AppView) => void
  setDirectoryMode: (mode: DirectoryMode) => void
  setTheme: (theme: ThemePreference) => void
  setDrawer: (drawer: DrawerId) => void
  setSelectedRowId: (id: number | null) => void
  setCommandPaletteOpen: (open: boolean) => void
  toggleColumn: (col: keyof CanonicalTradeRow) => void
  resetColumns: () => void
  setCurrencyMode: (mode: CurrencyDisplayMode) => void
}

export const createUiSlice: StateCreator<AtlasStore, [], [], UiSlice> = (set, get) => ({
  view: 'directory',
  directoryMode: 'trade',
  theme: readStoredTheme(),
  drawer: null,
  selectedRowId: null,
  commandPaletteOpen: false,
  visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
  currencyMode: readStoredCurrency(),

  setView: (view) => set({ view }),

  setDirectoryMode: (directoryMode) => set({ directoryMode }),

  setTheme: (theme) => {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_THEME_KEY, theme)
      } catch {
        // Ignore storage quota errors
      }
    }
    set({ theme })
  },

  setDrawer: (drawer) => set({ drawer }),

  setSelectedRowId: (selectedRowId) => {
    set({
      selectedRowId,
      drawer: selectedRowId !== null ? 'row' : get().drawer === 'row' ? null : get().drawer,
    })
  },

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  toggleColumn: (col) => {
    const curr = get().visibleColumns
    const exists = curr.includes(col)
    if (exists && curr.length <= 2) return
    const next = exists ? curr.filter((c) => c !== col) : [...curr, col]
    set({ visibleColumns: next })
  },

  resetColumns: () => set({ visibleColumns: [...DEFAULT_VISIBLE_COLUMNS] }),

  setCurrencyMode: (currencyMode) => {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_CURRENCY_KEY, currencyMode)
      } catch {
        // Ignore
      }
    }
    set({ currencyMode })
  },
})
