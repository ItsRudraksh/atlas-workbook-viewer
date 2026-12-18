import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FEATURE_TIER,
  FEATURE_TIERS,
  getFeatureFlags,
  isDrawerAllowed,
  isFeatureCodeword,
  isViewAllowed,
  normalizeFeatureTier,
} from '@/lib/featureTier'

describe('Atlas V3.5 Cumulative Feature-Tier Selector (IAMHIM)', () => {
  it('defaults to V3 (latest) and defines all 4 cumulative tiers', () => {
    expect(DEFAULT_FEATURE_TIER).toBe(3)
    expect(FEATURE_TIERS.map((t) => t.tier)).toEqual([0, 1, 2, 3])
  })

  it('matches the IAMHIM codeword cleanly (trimmed, case-insensitive) and rejects normal keys', () => {
    expect(isFeatureCodeword('IAMHIM')).toBe(true)
    expect(isFeatureCodeword('  iamhim  ')).toBe(true)
    expect(isFeatureCodeword('IamHim')).toBe(true)
    expect(isFeatureCodeword('some-base64url-access-code')).toBe(false)
    expect(isFeatureCodeword('')).toBe(false)
  })

  it('normalizes invalid or out-of-range tier inputs back to V3', () => {
    expect(normalizeFeatureTier(0)).toBe(0)
    expect(normalizeFeatureTier('2')).toBe(2)
    expect(normalizeFeatureTier(99)).toBe(3)
    expect(normalizeFeatureTier('bad')).toBe(3)
  })

  it('enables features strictly cumulatively from V0 through V3', () => {
    const f0 = getFeatureFlags(0)
    expect(f0.upload).toBe(false)
    expect(f0.library).toBe(false)
    expect(f0.portfolio).toBe(false)
    expect(f0.reportStudio).toBe(false)
    expect(f0.auditTrail).toBe(false)
    expect(f0.reconciliation).toBe(false)

    const f1 = getFeatureFlags(1)
    expect(f1.upload).toBe(true)
    expect(f1.library).toBe(true)
    expect(f1.savedViews).toBe(true)
    expect(f1.commandPalette).toBe(true)
    expect(f1.themeToggle).toBe(true)
    expect(f1.portfolio).toBe(false)
    expect(f1.competitors).toBe(false)
    expect(f1.overviewAdvanced).toBe(false)
    expect(f1.reportStudio).toBe(false)

    const f2 = getFeatureFlags(2)
    expect(f2.upload).toBe(true)
    expect(f2.portfolio).toBe(true)
    expect(f2.competitors).toBe(true)
    expect(f2.overviewAdvanced).toBe(true)
    expect(f2.reportStudio).toBe(false)
    expect(f2.auditTrail).toBe(false)
    expect(f2.reconciliation).toBe(false)

    const f3 = getFeatureFlags(3)
    expect(f3.upload).toBe(true)
    expect(f3.portfolio).toBe(true)
    expect(f3.reportStudio).toBe(true)
    expect(f3.auditTrail).toBe(true)
    expect(f3.reconciliation).toBe(true)
  })

  it('guards views and drawers accurately per tier', () => {
    expect(isViewAllowed('directory', 0)).toBe(true)
    expect(isViewAllowed('explorer', 0)).toBe(true)
    expect(isViewAllowed('portfolio', 0)).toBe(false)
    expect(isViewAllowed('competitors', 1)).toBe(false)
    expect(isViewAllowed('portfolio', 2)).toBe(true)
    expect(isViewAllowed('competitors', 2)).toBe(true)

    expect(isDrawerAllowed('export', 0)).toBe(true)
    expect(isDrawerAllowed('upload', 0)).toBe(false)
    expect(isDrawerAllowed('library', 0)).toBe(false)
    expect(isDrawerAllowed('upload', 1)).toBe(true)
    expect(isDrawerAllowed('audit', 2)).toBe(false)
    expect(isDrawerAllowed('audit', 3)).toBe(true)
  })
})
