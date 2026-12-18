import type { StateCreator } from 'zustand'
import type { AtlasStore } from '@/store'
import type { PortfolioProduct, TimeGrain } from '@/types/atlas'
import { DEFAULT_BENCHMARK_COMPETITORS, SARV_PORTFOLIO_CATALOG } from '@/lib/portfolio'
import {
  deleteEncryptedPortfolioCatalog,
  saveEncryptedPortfolioCatalog,
} from '@/lib/opfs'
import { getRuntimeViewsKey } from '@/store/slices/sessionSlice'

export interface PortfolioSlice {
  portfolioCatalog: PortfolioProduct[]
  updateProductAliases: (productId: string, aliases: string[]) => Promise<void>
  addPortfolioProduct: (product: PortfolioProduct) => Promise<void>
  resetPortfolioCatalog: () => Promise<void>
  selectedCompetitors: string[]
  setSelectedCompetitors: (names: string[]) => void
  overviewGrain: TimeGrain
  setOverviewGrain: (g: TimeGrain) => void
}

async function persistCatalog(catalog: PortfolioProduct[]): Promise<void> {
  const key = getRuntimeViewsKey()
  if (!key) return
  try {
    await saveEncryptedPortfolioCatalog(key, catalog)
  } catch {
    // Non-fatal if OPFS/IndexedDB is unavailable
  }
}

export const createPortfolioSlice: StateCreator<AtlasStore, [], [], PortfolioSlice> = (set, get) => ({
  portfolioCatalog: [...SARV_PORTFOLIO_CATALOG],

  updateProductAliases: async (productId: string, aliases: string[]) => {
    const cleaned = Array.from(
      new Set(
        aliases
          .map((a) => a.trim().toUpperCase())
          .filter((a) => a.length > 0),
      ),
    )
    const next = get().portfolioCatalog.map((p) =>
      p.id === productId ? { ...p, aliases: cleaned } : p,
    )
    set({ portfolioCatalog: next })
    await persistCatalog(next)
  },

  addPortfolioProduct: async (product: PortfolioProduct) => {
    const existingIdx = get().portfolioCatalog.findIndex((p) => p.id === product.id)
    const normalized: PortfolioProduct = {
      ...product,
      aliases: Array.from(
        new Set(
          product.aliases
            .map((a) => a.trim().toUpperCase())
            .filter((a) => a.length > 0),
        ),
      ),
    }
    const next =
      existingIdx >= 0
        ? get().portfolioCatalog.map((p, idx) => (idx === existingIdx ? normalized : p))
        : [...get().portfolioCatalog, normalized]
    set({ portfolioCatalog: next })
    await persistCatalog(next)
  },

  resetPortfolioCatalog: async () => {
    const fresh = [...SARV_PORTFOLIO_CATALOG]
    set({ portfolioCatalog: fresh })
    try {
      await deleteEncryptedPortfolioCatalog()
    } catch {
      // Non-fatal
    }
  },

  selectedCompetitors: [...DEFAULT_BENCHMARK_COMPETITORS],

  setSelectedCompetitors: (names: string[]) => {
    set({ selectedCompetitors: Array.from(new Set(names.filter(Boolean))) })
  },

  overviewGrain: 'month',

  setOverviewGrain: (g: TimeGrain) => {
    set({ overviewGrain: g })
  },
})
