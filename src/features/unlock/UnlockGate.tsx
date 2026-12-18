import * as React from 'react'
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAtlasStore } from '@/store'
import {
  DEFAULT_FEATURE_TIER,
  FEATURE_TIERS,
  isFeatureCodeword,
  type FeatureTier,
} from '@/lib/featureTier'
import { cn } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { BorderBeam } from '@/components/ui/border-beam'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function UnlockGate() {
  // F-01: Strictly uncontrolled input ref so the access code is never stored in React state.
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [showCode, setShowCode] = React.useState(false)
  const [tierDialogOpen, setTierDialogOpen] = React.useState(false)

  const status = useAtlasStore((s) => s.status)
  const error = useAtlasStore((s) => s.error)
  const unlock = useAtlasStore((s) => s.unlock)
  const theme = useAtlasStore((s) => s.theme)
  const setTheme = useAtlasStore((s) => s.setTheme)
  const featureTier = useAtlasStore((s) => s.featureTier)
  const setFeatureTier = useAtlasStore((s) => s.setFeatureTier)

  const [pendingTier, setPendingTier] = React.useState<FeatureTier>(featureTier)

  const isUnlocking = status === 'unlocking'

  React.useEffect(() => {
    inputRef.current?.focus()
  }, [])

  React.useEffect(() => {
    setPendingTier(featureTier)
  }, [featureTier])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const raw = inputRef.current?.value ?? ''
    if (!raw.trim() || isUnlocking) return

    // Codeword opens the cumulative V0-V3 feature-tier selector without attempting decryption
    if (isFeatureCodeword(raw)) {
      if (inputRef.current) inputRef.current.value = ''
      setPendingTier(featureTier)
      setTierDialogOpen(true)
      return
    }

    await unlock(raw)
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const applyFeatureTier = () => {
    setFeatureTier(pendingTier)
    setTierDialogOpen(false)
    const meta = FEATURE_TIERS.find((t) => t.tier === pendingTier)
    toast.success(`Feature level set to ${meta?.title ?? `V${pendingTier}`}`)
    setTimeout(() => inputRef.current?.focus(), 60)
  }

  const cycleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-bg px-4 py-10 text-ink">
      {featureTier >= 1 && (
        <div className="absolute right-4 top-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={cycleTheme}
            aria-label="Toggle theme"
            title="Toggle light or dark theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      )}

      <Card className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface py-6 shadow-sm ring-0 sm:py-8">
        <BorderBeam
          size={140}
          duration={8}
          colorFrom="var(--brand)"
          colorTo="var(--status-success)"
          borderWidth={1.5}
        />

        <CardHeader className="px-6 sm:px-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-subtle">
                <img src="/mark.svg" alt="Atlas" className="h-6 w-6" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold tracking-tight text-ink">
                  Atlas Platform
                </CardTitle>
                <CardDescription className="text-xs text-ink-muted">
                  Pharmaceutical Trade Intelligence Workbench
                </CardDescription>
              </div>
            </div>
            {featureTier < DEFAULT_FEATURE_TIER && (
              <button
                type="button"
                onClick={() => {
                  setPendingTier(featureTier)
                  setTierDialogOpen(true)
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text atlas-transition hover:bg-brand-soft/80"
                title="Change enabled feature level"
              >
                <Layers className="h-3 w-3 shrink-0" />
                <span>Up to V{featureTier}</span>
              </button>
            )}
          </div>
        </CardHeader>

        <CardContent className="px-6 sm:px-8">
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div className="space-y-1.5">
              <label
                htmlFor="atlas-access-code"
                className="block text-xs font-medium text-ink-secondary"
              >
                Workspace Access Code
              </label>
              <div className="relative">
                <Input
                  ref={inputRef}
                  id="atlas-access-code"
                  name="atlas-access-code"
                  type={showCode ? 'text' : 'password'}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={isUnlocking}
                  placeholder="Enter access code to decrypt"
                  className="h-10 pr-10 text-sm"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  tabIndex={-1}
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={showCode ? 'Hide access code' : 'Show access code'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                >
                  {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={isUnlocking}
              className="w-full"
            >
              {isUnlocking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Decrypting dataset locally...
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Unlock Workbench
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-border/80 bg-surface-subtle/60 px-3 py-2.5 text-[11px] leading-4 text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
            <p>
              Zero-knowledge local decryption. Trade snapshots and uploaded workbooks are decrypted
              inside an isolated browser worker and never leave your device.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Cumulative Feature-Level Selector Dialog */}
      <Dialog open={tierDialogOpen} onOpenChange={setTierDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-brand-text" />
              <span>Feature Release Level</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Choose which Atlas release tier to expose in the workspace. Selections are cumulative
              (selecting V2 enables V0 through V2) while keeping all synced sheets and 200 MB data
              compatibility active underneath.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-1" role="radiogroup" aria-label="Feature release tier">
            {FEATURE_TIERS.map((item) => {
              const selected = pendingTier === item.tier
              return (
                <button
                  key={item.tier}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPendingTier(item.tier)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left atlas-transition',
                    selected
                      ? 'border-brand bg-brand-soft/40 ring-1 ring-brand/30'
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
                          selected ? 'bg-brand text-white' : 'bg-surface-subtle text-ink-secondary',
                        )}
                      >
                        {item.badge}
                      </Badge>
                      <span className="text-xs font-semibold text-ink">{item.title}</span>
                      {item.tier === DEFAULT_FEATURE_TIER && (
                        <Badge
                          variant="outline"
                          className="border-brand/30 px-1.5 text-[10px] text-brand-text"
                        >
                          Default
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-ink-muted">{item.subtitle}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {item.highlights.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-border/80 bg-surface-subtle/70 px-1.5 py-0.5 text-[10px] text-ink-secondary"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPendingTier(DEFAULT_FEATURE_TIER)}
              disabled={pendingTier === DEFAULT_FEATURE_TIER}
            >
              Reset to Latest (V3)
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setTierDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="button" variant="default" size="sm" onClick={applyFeatureTier}>
                Apply V{pendingTier}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
