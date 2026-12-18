import type { AppView, DrawerId } from "@/types/atlas";

export type FeatureTier = 0 | 1 | 2 | 3;

export const FEATURE_TIER_CODEWORD = "IAMHIM";

export function resolveDefaultFeatureTier(
  raw?: string | number | null,
): FeatureTier {
  if (raw === undefined || raw === null || String(raw).trim() === "") return 3;
  const n = Number(String(raw).trim());
  if (n === 0 || n === 1 || n === 2 || n === 3) return n;
  return 3;
}

const BUILD_ENV_TIER = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
).env?.VITE_ATLAS_DEFAULT_TIER;

export const DEFAULT_FEATURE_TIER: FeatureTier =
  resolveDefaultFeatureTier(BUILD_ENV_TIER);

export interface FeatureFlags {
  tier: FeatureTier;
  // V1 features (enabled for tier >= 1)
  upload: boolean;
  library: boolean;
  savedViews: boolean;
  commandPalette: boolean;
  themeToggle: boolean;
  // V2 features (enabled for tier >= 2)
  portfolio: boolean;
  competitors: boolean;
  overviewAdvanced: boolean;
  // V3 features (enabled for tier >= 3)
  reportStudio: boolean;
  auditTrail: boolean;
  reconciliation: boolean;
}

export interface FeatureTierMeta {
  tier: FeatureTier;
  badge: string;
  title: string;
  subtitle: string;
  highlights: string[];
}

export const FEATURE_TIERS: FeatureTierMeta[] = [
  {
    tier: 0,
    badge: "V0",
    title: "V0 — Original Baseline",
    subtitle: "Core read-only trade viewer with full sheet compatibility",
    highlights: [
      "Directory",
      "Explorer",
      "Overview",
      "Pivot",
      "Quality",
      "CSV Export",
    ],
  },
  {
    tier: 1,
    badge: "V1",
    title: "Up to V1 — Dynamic Workbench",
    subtitle: "Includes V0 + dynamic upload, sheet library, search & themes",
    highlights: [
      "200 MB Upload",
      "Sheet Library",
      "Saved Views",
      "⌘K Palette",
      "Light/Dark Theme",
    ],
  },
  {
    tier: 2,
    badge: "V2",
    title: "Up to V2 — Portfolio & Competitors",
    subtitle:
      "Includes V0–V1 + Sarv Biolabs portfolio, cross-sell & benchmarking",
    highlights: [
      "Portfolio Hub (34 APIs)",
      "Cross-Sell Matrix",
      "Competitor Sankey",
      "Indian FY & Log Scale",
    ],
  },
  {
    tier: 3,
    badge: "V3",
    title: "Up to V3 — Full Platform (Latest)",
    subtitle:
      "Includes V0–V2 + 1-click executive reports, audit trail & reconciliation",
    highlights: [
      "Word / PDF / Excel Reports",
      "SHA-256 Audit Trail",
      "Billing Reconciliation",
    ],
  },
];

export function isFeatureCodeword(raw: string): boolean {
  return raw.trim().toUpperCase() === FEATURE_TIER_CODEWORD;
}

export function normalizeFeatureTier(raw: unknown): FeatureTier {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (n === 0 || n === 1 || n === 2 || n === 3) return n;
  return DEFAULT_FEATURE_TIER;
}

export function getFeatureFlags(tier: FeatureTier): FeatureFlags {
  return {
    tier,
    upload: tier >= 1,
    library: tier >= 1,
    savedViews: tier >= 1,
    commandPalette: tier >= 1,
    themeToggle: tier >= 1,
    portfolio: tier >= 2,
    competitors: tier >= 2,
    overviewAdvanced: tier >= 2,
    reportStudio: tier >= 3,
    auditTrail: tier >= 3,
    reconciliation: tier >= 3,
  };
}

export function isViewAllowed(view: AppView, tier: FeatureTier): boolean {
  if (view === "portfolio" || view === "competitors") return tier >= 2;
  return true;
}

export function isDrawerAllowed(drawer: DrawerId, tier: FeatureTier): boolean {
  if (drawer === null) return true;
  if (drawer === "upload" || drawer === "library" || drawer === "views")
    return tier >= 1;
  if (drawer === "audit") return tier >= 3;
  return true;
}
