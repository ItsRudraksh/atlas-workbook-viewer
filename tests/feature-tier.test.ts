import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FEATURE_FLAG_CONFIG,
  DEFAULT_FEATURE_TIER,
  FEATURE_TIERS,
  getFeatureFlags,
  hasPermission,
  isAdminRole,
  isDrawerAllowed,
  isModuleAllowed,
  isSuperAdmin,
  isTabAllowed,
  isViewAllowed,
  normalizeFeatureTier,
  tierIdToNumber,
} from '@/lib/featureTier'
import type { AuthUser, FeatureFlagConfig } from '@/types/atlas'

const SUPER_ADMIN: AuthUser = {
  id: 'u-1',
  email: 'rudraksh@sarvbiolabs.com',
  username: 'rudraksh',
  displayName: 'Rudraksh Kapoor',
  role: 'SUPER_ADMIN',
  hierarchyRank: 100,
  active: true,
  permissions: [],
}

const ADMIN: AuthUser = {
  id: 'u-2',
  email: 'gautam@sarvbiolabs.com',
  username: 'gautam',
  displayName: 'Gautam',
  role: 'ADMIN',
  hierarchyRank: 80,
  active: true,
  permissions: [
    'VIEW_WORKBENCH',
    'UPLOAD_WORKBOOK',
    'DELETE_ANY_WORKBOOK',
    'EXPORT_REPORTS',
    'VIEW_AUDIT_TRAIL',
    'RUN_RECONCILIATION',
  ],
}

const VIEWER: AuthUser = {
  id: 'u-3',
  email: 'viewer@sarvbiolabs.com',
  username: 'viewer',
  displayName: 'Read Only Viewer',
  role: 'VIEWER',
  hierarchyRank: 10,
  active: true,
  permissions: ['VIEW_WORKBENCH'],
}

describe('Atlas V4 Server-Driven Feature Flags & RBAC Gating', () => {
  it('defaults to V4 (latest) and defines all 5 cumulative tiers (V0–V4)', () => {
    expect(DEFAULT_FEATURE_TIER).toBe(4)
    expect(DEFAULT_FEATURE_FLAG_CONFIG.maxTier).toBe('v4')
    expect(FEATURE_TIERS.map((t) => t.tier)).toEqual([0, 1, 2, 3, 4])
  })

  it('normalizes tier IDs and numeric inputs safely to V4 default', () => {
    expect(tierIdToNumber('v0')).toBe(0)
    expect(tierIdToNumber('V2')).toBe(2)
    expect(tierIdToNumber('v4')).toBe(4)
    expect(normalizeFeatureTier(3)).toBe(3)
    expect(normalizeFeatureTier(99)).toBe(4)
    expect(normalizeFeatureTier('invalid')).toBe(4)
  })

  it('enables features cumulatively from V0 through V4', () => {
    const f0 = getFeatureFlags(0)
    expect(f0.upload).toBe(false)
    expect(f0.library).toBe(false)
    expect(f0.portfolio).toBe(false)
    expect(f0.reportStudio).toBe(false)
    expect(f0.auditTrail).toBe(false)
    expect(f0.reconciliation).toBe(false)
    expect(f0.multiUser).toBe(false)

    const f1 = getFeatureFlags(1)
    expect(f1.upload).toBe(true)
    expect(f1.library).toBe(true)
    expect(f1.savedViews).toBe(true)
    expect(f1.portfolio).toBe(false)

    const f2 = getFeatureFlags(2)
    expect(f2.portfolio).toBe(true)
    expect(f2.competitors).toBe(true)
    expect(f2.reportStudio).toBe(false)

    const f3 = getFeatureFlags(3)
    expect(f3.reportStudio).toBe(true)
    expect(f3.auditTrail).toBe(true)
    expect(f3.reconciliation).toBe(true)
    expect(f3.multiUser).toBe(false)

    const f4 = getFeatureFlags(4)
    expect(f4.multiUser).toBe(true)
    expect(f4.reportStudio).toBe(true)
  })

  it('respects server FeatureFlagConfig module switches and RBAC user permissions', () => {
    const restrictedConfig: FeatureFlagConfig = {
      ...DEFAULT_FEATURE_FLAG_CONFIG,
      allowPortfolio: false,
      allowPivot: false,
    }

    expect(isTabAllowed('portfolio', restrictedConfig, SUPER_ADMIN)).toBe(false)
    expect(isTabAllowed('pivot', restrictedConfig, SUPER_ADMIN)).toBe(false)
    expect(isTabAllowed('competitors', restrictedConfig, SUPER_ADMIN)).toBe(true)

    // VIEWER lacks UPLOAD_WORKBOOK, EXPORT_REPORTS, VIEW_AUDIT_TRAIL, RUN_RECONCILIATION
    expect(isModuleAllowed('uploads', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)
    expect(isModuleAllowed('exports', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)
    expect(isModuleAllowed('audit', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)
    expect(isModuleAllowed('reconcile', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)

    // SUPER_ADMIN bypasses granular permission checks
    expect(hasPermission(SUPER_ADMIN, 'UPLOAD_WORKBOOK')).toBe(true)
    expect(isModuleAllowed('uploads', DEFAULT_FEATURE_FLAG_CONFIG, SUPER_ADMIN)).toBe(true)
  })

  it('restricts Access Control to ADMIN/SUPER_ADMIN and Feature Gates strictly to SUPER_ADMIN', () => {
    expect(isSuperAdmin(SUPER_ADMIN)).toBe(true)
    expect(isSuperAdmin(ADMIN)).toBe(false)
    expect(isAdminRole(ADMIN)).toBe(true)
    expect(isAdminRole(VIEWER)).toBe(false)

    expect(isDrawerAllowed('access', DEFAULT_FEATURE_FLAG_CONFIG, SUPER_ADMIN)).toBe(true)
    expect(isDrawerAllowed('access', DEFAULT_FEATURE_FLAG_CONFIG, ADMIN)).toBe(true)
    expect(isDrawerAllowed('access', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)

    expect(isDrawerAllowed('features', DEFAULT_FEATURE_FLAG_CONFIG, SUPER_ADMIN)).toBe(true)
    expect(isDrawerAllowed('features', DEFAULT_FEATURE_FLAG_CONFIG, ADMIN)).toBe(false)
    expect(isDrawerAllowed('features', DEFAULT_FEATURE_FLAG_CONFIG, VIEWER)).toBe(false)

    expect(isViewAllowed('portfolio', 0)).toBe(false)
    expect(isViewAllowed('portfolio', 2)).toBe(true)
  })
})
