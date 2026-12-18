import * as React from 'react'
import { toast } from 'sonner'
import { Check, Layers, Loader2, Save, ShieldAlert } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { atlasApi } from '@/lib/atlasApi'
import { FEATURE_TIERS, isSuperAdmin } from '@/lib/featureTier'
import { cn } from '@/lib/format'
import type { FeatureFlagConfig, FeatureTierId } from '@/types/atlas'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'

const MODULE_SWITCHES: {
  key: keyof Pick<
    FeatureFlagConfig,
    | 'allowUploads'
    | 'allowExports'
    | 'allowPortfolio'
    | 'allowCompetitors'
    | 'allowPivot'
    | 'allowAudit'
    | 'allowReconcile'
  >
  label: string
  description: string
}[] = [
  {
    key: 'allowUploads',
    label: 'Workbook Uploads (250 MB)',
    description: 'Allow authorized users to stream .xlsx/.csv files to shared DuckDB storage.',
  },
  {
    key: 'allowExports',
    label: 'Exports & Report Studio',
    description: 'Enable CSV snapshots, server XLSX downloads, and executive Word/PDF briefs.',
  },
  {
    key: 'allowPortfolio',
    label: 'Portfolio Hub',
    description: 'Expose Sarv Biolabs 34-molecule catalog, market share, and cross-sell matrix.',
  },
  {
    key: 'allowCompetitors',
    label: 'Competitor Benchmarking',
    description: 'Enable head-to-head exporter comparisons, Sankey flows, and country gaps.',
  },
  {
    key: 'allowPivot',
    label: 'Multi-Dimension Pivot Builder',
    description: 'Enable dynamic group-by pivot aggregations and rate spread analytics.',
  },
  {
    key: 'allowAudit',
    label: 'Audit Trail & Lineage',
    description: 'Show SHA-256 query lineage and server-side audit activity log.',
  },
  {
    key: 'allowReconcile',
    label: 'Billing Reconciliation',
    description: 'Allow matching internal billing spreadsheets against customs shipments.',
  },
]

export function FeatureGatesDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const user = useAtlasStore((s) => s.user)
  const features = useAtlasStore((s) => s.features)
  const setFeatures = useAtlasStore((s) => s.setFeatures)

  const [draft, setDraft] = React.useState<FeatureFlagConfig>(features)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setDraft(features)
    }
  }, [open, features])

  // Rendered ONLY for SUPER_ADMIN
  if (!isSuperAdmin(user)) {
    return null
  }

  const handleSelectTier = (tierId: FeatureTierId) => {
    setDraft((prev) => ({ ...prev, maxTier: tierId }))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const updated = await atlasApi.updateFeatures(draft)
      setFeatures(updated)
      toast.success(`Platform feature gates saved (${updated.maxTier.toUpperCase()}).`)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save platform feature gates.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4 text-brand-text" />
            <span>Platform Feature Gates</span>
            <Badge className="bg-brand text-[10px] text-white">SUPER_ADMIN</Badge>
          </SheetTitle>
          <SheetDescription className="text-xs">
            Configure platform-wide release tier (V0–V4) and module switches for all Atlas users.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-5 p-4">
            {/* Release Tier Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Maximum Release Tier
                </h4>
                <Badge variant="secondary" className="bg-brand-soft text-[10px] text-brand-text">
                  Active: {draft.maxTier.toUpperCase()}
                </Badge>
              </div>

              <div className="space-y-2" role="radiogroup" aria-label="Platform release tier">
                {FEATURE_TIERS.map((item) => {
                  const selected = draft.maxTier === item.tierId
                  return (
                    <button
                      key={item.tierId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectTier(item.tierId)}
                      className={cn(
                        'flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left atlas-transition',
                        selected
                          ? 'border-brand bg-brand-soft/35 ring-1 ring-brand/25'
                          : 'border-border bg-surface hover:bg-surface-subtle/60',
                      )}
                    >
                      <div
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                          selected
                            ? 'border-brand bg-brand text-white'
                            : 'border-border-strong bg-surface',
                        )}
                      >
                        {selected && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="secondary"
                            className={cn(
                              'px-1.5 text-[10px] font-semibold',
                              selected
                                ? 'bg-brand text-white'
                                : 'bg-surface-subtle text-ink-secondary',
                            )}
                          >
                            {item.badge}
                          </Badge>
                          <span className="text-xs font-semibold text-ink">{item.title}</span>
                        </div>
                        <p className="text-[11px] leading-snug text-ink-muted">{item.subtitle}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <Separator />

            {/* Individual Module Switches */}
            <div className="space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Individual Module Switches
              </h4>
              <div className="space-y-2">
                {MODULE_SWITCHES.map((mod) => (
                  <label
                    key={mod.key}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 atlas-transition hover:bg-surface-subtle/50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink">{mod.label}</div>
                      <div className="text-[11px] text-ink-muted">{mod.description}</div>
                    </div>
                    <Switch
                      checked={Boolean(draft[mod.key])}
                      onCheckedChange={(checked) =>
                        setDraft((prev) => ({ ...prev, [mod.key]: Boolean(checked) }))
                      }
                      aria-label={mod.label}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-border/80 bg-surface-subtle/60 px-3 py-2 text-[11px] text-ink-muted">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
              <p>
                Changes apply globally across all connected Sarv Biolabs team sessions immediately
                upon saving.
              </p>
            </div>
          </div>
        </ScrollArea>

        <SheetFooter className="border-t border-border bg-muted/30 px-4 py-3">
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
              className="gap-1.5"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  Save Feature Gates
                </>
              )}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
