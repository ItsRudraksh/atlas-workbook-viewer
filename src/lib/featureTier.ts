import type {
  AppView,
  AuthUser,
  DrawerId,
  FeatureFlagConfig,
  FeatureTierId,
} from '@/types/atlas'

export type FeatureTier = 0 | 1 | 2 | 3 | 4

export const DEFAULT_FEATURE_TIER: FeatureTier = 4

export const DEFAULT_FEATURE_FLAG_CONFIG: FeatureFlagConfig = {
  maxTier: 'v4',
  allowUploads: true,
  allowExports: true,
  allowPortfolio: true,
  allowCompetitors: true,
  allowPivot: true,
  allowAudit: true,
  allowReconcile: true,
}

export function tierIdToNumber(tierId?: string | number | null): FeatureTier {
  if (typeof tierId === 'number') {
    if (tierId === 0 || tierId === 1 || tierId === 2 || tierId === 3 || tierId === 4) {
      return tierId
    }
    return DEFAULT_FEATURE_TIER
  }
  if (!tierId) return DEFAULT_FEATURE_TIER
  const clean = String(tierId).trim().toLowerCase().replace(/^v/, '')
  const n = Number(clean)
  if (n === 0 || n === 1 || n === 2 || n === 3 || n === 4) return n
  return DEFAULT_FEATURE_TIER
}

export function numberToTierId(tier: FeatureTier): FeatureTierId {
  return `v${tier}` as FeatureTierId
}

export function normalizeFeatureTier(raw: unknown): FeatureTier {
  if (typeof raw === 'number' || typeof raw === 'string') {
    return tierIdToNumber(raw)
  }
  return DEFAULT_FEATURE_TIER
}

export interface FeatureFlags {
  tier: FeatureTier
  // V1 features (enabled for tier >= 1)
  upload: boolean
  library: boolean
  savedViews: boolean
  commandPalette: boolean
  themeToggle: boolean
  // V2 features (enabled for tier >= 2)
  portfolio: boolean
  competitors: boolean
  overviewAdvanced: boolean
  // V3 features (enabled for tier >= 3)
  reportStudio: boolean
  auditTrail: boolean
  reconciliation: boolean
  // V4 features (enabled for tier >= 4)
  pivot: boolean
  exports: boolean
  multiUser: boolean
}

export interface FeatureTierMeta {
  tier: FeatureTier
  tierId: FeatureTierId
  badge: string
  title: string
  subtitle: string
  highlights: string[]
}

export const FEATURE_TIERS: FeatureTierMeta[] = [
  {
    tier: 0,
    tierId: 'v0',
    badge: 'V0',
    title: 'V0 — Core Baseline',
    subtitle: 'Read-only trade viewer with directory, explorer, overview, and quality views',
    highlights: ['Directory', 'Explorer', 'Overview', 'Quality', 'CSV Export'],
  },
  {
    tier: 1,
    tierId: 'v1',
    badge: 'V1',
    title: 'V1 — Dynamic Workbench',
    subtitle: 'Includes V0 + shared workbook uploads, dataset library, saved views & themes',
    highlights: ['250 MB Upload', 'Shared Library', 'Saved Views', '⌘K Palette', 'Light/Dark Theme'],
  },
  {
    tier: 2,
    tierId: 'v2',
    badge: 'V2',
    title: 'V2 — Portfolio & Competitors',
    subtitle: 'Includes V0–V1 + Sarv Biolabs portfolio hub, cross-sell & competitor benchmarking',
    highlights: ['Portfolio Hub (34 APIs)', 'Cross-Sell Matrix', 'Competitor Sankey', 'Indian FY'],
  },
  {
    tier: 3,
    tierId: 'v3',
    badge: 'V3',
    title: 'V3 — Executive Reporting & Audit',
    subtitle: 'Includes V0–V2 + 1-click executive reports, audit trail & billing reconciliation',
    highlights: ['Word / PDF / Excel Reports', 'SHA-256 Audit Trail', 'Billing Reconciliation'],
  },
  {
    tier: 4,
    tierId: 'v4',
    badge: 'V4',
    title: 'V4 — Full-Stack VPS Edition (Latest)',
    subtitle: 'Includes V0–V3 + server-side DuckDB analytics, RBAC access control & team workbooks',
    highlights: ['Server DuckDB Engine', 'Shared Team Workbooks', 'RBAC & Feature Gates'],
  },
]

export function hasPermission(user: AuthUser | null | undefined, permission: string): boolean {
  if (!user) return false
  if (user.role === 'SUPER_ADMIN') return true
  return Array.isArray(user.permissions) && user.permissions.includes(permission)
}

export function isAdminRole(user: AuthUser | null | undefined): boolean {
  return user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN'
}

export function isSuperAdmin(user: AuthUser | null | undefined): boolean {
  return user?.role === 'SUPER_ADMIN'
}

export function getFeatureFlags(
  tierOrConfig: FeatureTier | FeatureFlagConfig,
  user?: AuthUser | null,
): FeatureFlags {
  const isConfig = typeof tierOrConfig === 'object' && tierOrConfig !== null
  const tier: FeatureTier = isConfig
    ? tierIdToNumber(tierOrConfig.maxTier)
    : normalizeFeatureTier(tierOrConfig)

  const cfg: FeatureFlagConfig = isConfig
    ? tierOrConfig
    : {
        maxTier: numberToTierId(tier),
        allowUploads: tier >= 1,
        allowExports: true,
        allowPortfolio: tier >= 2,
        allowCompetitors: tier >= 2,
        allowPivot: true,
        allowAudit: tier >= 3,
        allowReconcile: tier >= 3,
      }

  const canUploadPerm = user ? hasPermission(user, 'UPLOAD_WORKBOOK') : true
  const canExportPerm = user ? hasPermission(user, 'EXPORT_REPORTS') : true
  const canAuditPerm = user ? hasPermission(user, 'VIEW_AUDIT_TRAIL') : true
  const canReconcilePerm = user ? hasPermission(user, 'RUN_RECONCILIATION') : true

  return {
    tier,
    upload: tier >= 1 && cfg.allowUploads && canUploadPerm,
    library: tier >= 1,
    savedViews: tier >= 1,
    commandPalette: tier >= 1,
    themeToggle: tier >= 1,
    portfolio: tier >= 2 && cfg.allowPortfolio,
    competitors: tier >= 2 && cfg.allowCompetitors,
    overviewAdvanced: tier >= 2,
    reportStudio: tier >= 3 && cfg.allowExports && canExportPerm,
    auditTrail: tier >= 3 && cfg.allowAudit && canAuditPerm,
    reconciliation: tier >= 3 && cfg.allowReconcile && canReconcilePerm,
    pivot: cfg.allowPivot,
    exports: cfg.allowExports && canExportPerm,
    multiUser: tier >= 4,
  }
}

export type FeatureModuleKey =
  | 'uploads'
  | 'exports'
  | 'portfolio'
  | 'competitors'
  | 'pivot'
  | 'audit'
  | 'reconcile'
  | 'views'
  | 'library'

export function isModuleAllowed(
  module: FeatureModuleKey,
  features: FeatureFlagConfig,
  user?: AuthUser | null,
): boolean {
  const flags = getFeatureFlags(features, user)
  switch (module) {
    case 'uploads':
      return flags.upload
    case 'exports':
      return flags.exports
    case 'portfolio':
      return flags.portfolio
    case 'competitors':
      return flags.competitors
    case 'pivot':
      return flags.pivot
    case 'audit':
      return flags.auditTrail
    case 'reconcile':
      return flags.reconciliation
    case 'views':
      return flags.savedViews
    case 'library':
      return flags.library
    default:
      return true
  }
}

export function isTabAllowed(
  view: AppView,
  features: FeatureFlagConfig,
  user?: AuthUser | null,
): boolean {
  const flags = getFeatureFlags(features, user)
  if (view === 'portfolio') return flags.portfolio
  if (view === 'competitors') return flags.competitors
  if (view === 'pivot') return flags.pivot
  return true
}

export function isViewAllowed(
  view: AppView,
  tierOrConfig: FeatureTier | FeatureFlagConfig,
  user?: AuthUser | null,
): boolean {
  const flags = getFeatureFlags(tierOrConfig, user)
  if (view === 'portfolio') return flags.portfolio
  if (view === 'competitors') return flags.competitors
  if (view === 'pivot') return flags.pivot
  return true
}

export function isDrawerAllowed(
  drawer: DrawerId,
  tierOrConfig: FeatureTier | FeatureFlagConfig,
  user?: AuthUser | null,
): boolean {
  if (drawer === null) return true
  const flags = getFeatureFlags(tierOrConfig, user)
  if (drawer === 'upload') return flags.upload
  if (drawer === 'library') return flags.library
  if (drawer === 'views') return flags.savedViews
  if (drawer === 'export') return flags.exports
  if (drawer === 'audit') return flags.auditTrail
  if (drawer === 'access') return isAdminRole(user)
  if (drawer === 'features') return isSuperAdmin(user)
  return true
}
