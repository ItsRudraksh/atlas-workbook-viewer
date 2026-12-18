import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BENCHMARK_COMPETITORS,
  PORTFOLIO_CATEGORIES,
  SARV_PORTFOLIO_CATALOG,
  getCompetitorGroup,
  isSarvParty,
  matchPortfolioProduct,
} from '@/lib/portfolio'
import { formatTimeBucket } from '@/workers/query.worker'

describe('Sarv Biolabs Portfolio Catalog & Matchers', () => {
  it('contains all 34 portfolio products across 5 categories including Rezafungin pipeline', () => {
    expect(SARV_PORTFOLIO_CATALOG.length).toBe(34)
    expect(PORTFOLIO_CATEGORIES.length).toBe(5)

    const rezafungin = SARV_PORTFOLIO_CATALOG.find((p) => p.name === 'Rezafungin')
    expect(rezafungin).toBeDefined()
    expect(rezafungin?.isPipeline).toBe(true)

    expect(DEFAULT_BENCHMARK_COMPETITORS).toContain('SARV BIOLABS PRIVATE LIMITED')
    expect(DEFAULT_BENCHMARK_COMPETITORS).toContain('INDIA GLYCOLS LIMITED (ENATURE)')
    expect(DEFAULT_BENCHMARK_COMPETITORS).toContain('SUMAR BIOTECH LLP')
    expect(DEFAULT_BENCHMARK_COMPETITORS).toContain('HETERO GROUP')
    expect(DEFAULT_BENCHMARK_COMPETITORS).toContain('MSN GROUP')
  })

  it('matches most specific aliases first (Thiocolchicoside Crystallized vs Thiocolchicoside)', () => {
    const crystallized = matchPortfolioProduct(
      'THIOCOLCHICOSIDE CRYSTALLIZED FROM ETHANOL EP GRADE',
      SARV_PORTFOLIO_CATALOG,
    )
    expect(crystallized?.name).toBe('Thiocolchicoside Crystallized from Ethanol')

    const hydrate = matchPortfolioProduct(
      'THIOCOLCHICOSIDE HYDRATE EP BATCH 123',
      SARV_PORTFOLIO_CATALOG,
    )
    expect(hydrate?.name).toBe('TCS Hydrate')

    const plain = matchPortfolioProduct(
      'THIOCOLCHICOSIDE IP/FP API BULK DRUG',
      SARV_PORTFOLIO_CATALOG,
    )
    expect(plain?.name).toBe('Thiocolchicoside')
  })

  it('matches Tetrahydrocurcumin before Curcumin', () => {
    const thc = matchPortfolioProduct('TETRAHYDROCURCUMIN 95% API', SARV_PORTFOLIO_CATALOG)
    expect(thc?.name).toBe('Tetrahydrocurcumin')

    const thcSpaced = matchPortfolioProduct('TETRA HYDRO CURCUMIN EXTRACT', SARV_PORTFOLIO_CATALOG)
    expect(thcSpaced?.name).toBe('Tetrahydrocurcumin')

    const curc = matchPortfolioProduct('CURCUMIN 95% EXTRACT POWDER', SARV_PORTFOLIO_CATALOG)
    expect(curc?.name).toBe('Curcumin')
  })

  it('matches Hyoscine derivatives and Intermediates with proper specificity', () => {
    expect(
      matchPortfolioProduct('HYOSCINE BUTYL BROMIDE EP', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('Hyoscine Butyl Bromide')
    expect(
      matchPortfolioProduct('SCOPOLAMINE BUTYLBROMIDE BP', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('Hyoscine Butyl Bromide')
    expect(
      matchPortfolioProduct('HYOSCINE HYDROBROMIDE IP', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('Hyoscine Hydrobromide')
    expect(
      matchPortfolioProduct('SCOPOLAMINE HYDROBROMIDE USP', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('Scopolamine Hydrobromide')

    expect(
      matchPortfolioProduct('7-TROC PACLITAXEL INTERMEDIATE', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('7-TROC Paclitaxel')
    expect(
      matchPortfolioProduct('PACLITAXEL USP API', SARV_PORTFOLIO_CATALOG)?.name,
    ).toBe('Paclitaxel')
  })

  it('identifies Sarv Biolabs parties accurately', () => {
    expect(isSarvParty('SARV BIOLABS PRIVATE LIMITED')).toBe(true)
    expect(isSarvParty('SARV BIOLABS PVT LTD')).toBe(true)
    expect(isSarvParty('INDIA GLYCOLS LIMITED (ENATURE)')).toBe(false)
    expect(isSarvParty('')).toBe(false)
  })

  it('rolls up Hetero, MSN, and Omnigen corporate groups via getCompetitorGroup', () => {
    expect(getCompetitorGroup('HETERO LABS LIMITED')).toBe('HETERO GROUP')
    expect(getCompetitorGroup('HETERO DRUGS LIMITED')).toBe('HETERO GROUP')
    expect(getCompetitorGroup('HETERO CHEMICALS PRIVATE LIMITED')).toBe('HETERO GROUP')
    expect(getCompetitorGroup('HETERO HEALTHCARE LTD')).toBe('HETERO GROUP')

    expect(getCompetitorGroup('MSN PHARMACHEM PRIVATE LIMITED')).toBe('MSN GROUP')
    expect(getCompetitorGroup('MSN LABORATORIES PRIVATE LIMITED')).toBe('MSN GROUP')
    expect(getCompetitorGroup('MSN LIFE SCIENCES PRIVATE LIMITED')).toBe('MSN GROUP')
    expect(getCompetitorGroup('MSN ORGANICS PRIVATE LIMITED')).toBe('MSN GROUP')

    expect(getCompetitorGroup('OMNIGEN BIOTECH LLP')).toBe('OMNIGEN')
    expect(getCompetitorGroup('SUMAR BIOTECH LLP')).toBe('SUMAR BIOTECH LLP')
  })
})

describe('Indian Financial Year & Time Bucketing', () => {
  it('buckets dates before April into prior FY and April+ into current FY', () => {
    expect(formatTimeBucket('2026-02-15', 'fy')).toEqual({ key: 'FY25-26', label: 'FY25-26' })
    expect(formatTimeBucket('2026-03-31', 'fy')).toEqual({ key: 'FY25-26', label: 'FY25-26' })
    expect(formatTimeBucket('2026-04-01', 'fy')).toEqual({ key: 'FY26-27', label: 'FY26-27' })
    expect(formatTimeBucket('2026-04-05', 'fy')).toEqual({ key: 'FY26-27', label: 'FY26-27' })
    expect(formatTimeBucket('2025-11-10', 'fy')).toEqual({ key: 'FY25-26', label: 'FY25-26' })
  })

  it('supports day, week, month, quarter, and year grains', () => {
    expect(formatTimeBucket('2026-02-15', 'day').key).toBe('2026-02-15')
    expect(formatTimeBucket('2026-02-15', 'month')).toEqual({ key: '2026-02', label: 'Feb 2026' })
    expect(formatTimeBucket('2026-02-15', 'quarter')).toEqual({ key: '2026-Q1', label: 'Q1 2026' })
    expect(formatTimeBucket('2026-02-15', 'year')).toEqual({ key: '2026', label: '2026' })
    expect(formatTimeBucket('2026-02-15', 'week').key).toMatch(/^2026-W\d{2}$/)
  })
})
