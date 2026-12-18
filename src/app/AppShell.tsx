import * as React from 'react'
import {
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  Database,
  Download,
  HelpCircle,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  MoreHorizontal,
  Search,
  ShieldCheck,
  Sun,
  Swords,
  Table2,
  Upload,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useCrossTabSync } from '@/hooks/useCrossTabSync'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { cn } from '@/lib/format'
import type { AppView, ThemePreference } from '@/types/atlas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Toaster } from '@/components/ui/sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { CommandPalette } from '@/components/ui/CommandPalette'
import { DrawerHost } from '@/app/DrawerHost'
import { UnlockGate } from '@/features/unlock/UnlockGate'
import { DirectoryView } from '@/features/directory/DirectoryView'
import { PortfolioView } from '@/features/portfolio/PortfolioView'
import { CompetitorsView } from '@/features/competitors/CompetitorsView'
import { ExplorerView } from '@/features/explorer/ExplorerView'
import { OverviewView } from '@/features/overview/OverviewView'
import { PivotView } from '@/features/pivot/PivotView'
import { QualityView } from '@/features/quality/QualityView'

const NAV_ITEMS: { id: AppView; label: string; shortLabel: string; icon: typeof Building2 }[] = [
  { id: 'directory', label: 'Directory', shortLabel: 'Dir', icon: Building2 },
  { id: 'portfolio', label: 'Portfolio', shortLabel: 'Portfolio', icon: Briefcase },
  { id: 'competitors', label: 'Competitors', shortLabel: 'Compete', icon: Swords },
  { id: 'explorer', label: 'Explorer', shortLabel: 'Explorer', icon: Table2 },
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: BarChart3 },
  { id: 'pivot', label: 'Pivot', shortLabel: 'Pivot', icon: LayoutGrid },
  { id: 'quality', label: 'Quality', shortLabel: 'Quality', icon: ShieldCheck },
]

export function AppShell() {
  useCrossTabSync()
  useKeyboardShortcuts()

  const status = useAtlasStore((s) => s.status)
  const view = useAtlasStore((s) => s.view)
  const setView = useAtlasStore((s) => s.setView)
  const theme = useAtlasStore((s) => s.theme)
  const setTheme = useAtlasStore((s) => s.setTheme)
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const setCurrencyMode = useAtlasStore((s) => s.setCurrencyMode)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const setCommandPaletteOpen = useAtlasStore((s) => s.setCommandPaletteOpen)
  const sheets = useAtlasStore((s) => s.sheets)
  const activeSheetIds = useAtlasStore((s) => s.activeSheetIds)
  const lock = useAtlasStore((s) => s.lock)
  const touchActivity = useAtlasStore((s) => s.touchActivity)

  // Keep session activity fresh on user interaction
  React.useEffect(() => {
    if (status !== 'ready') return
    const onInteract = () => touchActivity()
    window.addEventListener('pointerdown', onInteract, { passive: true })
    window.addEventListener('keydown', onInteract, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onInteract)
      window.removeEventListener('keydown', onInteract)
    }
  }, [status, touchActivity])

  const cycleTheme = () => {
    const order: ThemePreference[] = ['light', 'dark', 'system']
    const next = order[(order.indexOf(theme) + 1) % order.length]
    setTheme(next)
  }

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor

  if (status !== 'ready') {
    return (
      <>
        <UnlockGate />
        <Toaster position="bottom-right" richColors closeButton />
      </>
    )
  }

  return (
    <div className="flex min-h-dvh w-full flex-col bg-bg text-ink">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-13 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
          {/* Left: Brand + Desktop Navigation */}
          <div className="flex min-w-0 items-center gap-2 lg:gap-4">
            <button
              type="button"
              onClick={() => setView('directory')}
              className="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1 text-left cursor-pointer"
            >
              <img src="/mark.svg" alt="Atlas" className="h-6 w-6" />
              <span className="text-sm font-semibold tracking-tight text-ink">Atlas</span>
            </button>

            <nav aria-label="Primary views" className="hidden items-center gap-0.5 md:flex">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = view === id
                return (
                  <Button
                    key={id}
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => setView(id)}
                    className={cn(
                      'h-8 gap-1.5 px-2.5 text-xs font-medium atlas-transition',
                      active
                        ? 'bg-accent-soft text-accent hover:bg-accent-soft/80'
                        : 'text-ink-secondary hover:text-ink',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </Button>
                )
              })}
            </nav>
          </div>

          {/* Right: Command Trigger, Currency, Upload, Library, Export, Views, Theme, Lock */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5 text-ink-muted" />
              <span className="hidden text-ink-muted xl:inline">Jump...</span>
              <kbd className="rounded border border-border bg-surface-subtle px-1 py-0.2 text-[10px] font-medium text-ink-muted">
                ⌘K
              </kbd>
            </Button>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open command palette"
              className="sm:hidden"
            >
              <Search className="h-4 w-4" />
            </Button>

            {/* Currency Toggle */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrencyMode(currencyMode === 'INR' ? 'USD' : 'INR')}
                    aria-label="Switch display currency"
                    className="h-8 px-2 text-[11px] font-semibold tracking-wide tabular-nums"
                  />
                }
              >
                {currencyMode}
              </TooltipTrigger>
              <TooltipContent>Switch display currency (INR / USD)</TooltipContent>
            </Tooltip>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setDrawer('upload')}
              className="hidden xl:inline-flex"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload
            </Button>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDrawer('library')}
                    aria-label="Manage active dataset sheets"
                  />
                }
              >
                <Database className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Library</span>
                <Badge
                  variant="secondary"
                  className="bg-accent-soft px-1.5 text-[10px] text-accent tabular-nums"
                >
                  {activeSheetIds.length}/{sheets.length}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>Manage active dataset sheets</TooltipContent>
            </Tooltip>

            {/* Desktop utility icons */}
            <div className="hidden items-center gap-0.5 lg:flex">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDrawer('views')}
                      aria-label="Saved views"
                    />
                  }
                >
                  <Bookmark className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent>Saved Views</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDrawer('export')}
                      aria-label="Export CSV"
                    />
                  }
                >
                  <Download className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent>Export CSV</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDrawer('help')}
                      aria-label="Keyboard shortcuts and help"
                    />
                  }
                >
                  <HelpCircle className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent>Shortcuts &amp; Search Guide</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={cycleTheme}
                      aria-label={`Theme: ${theme}`}
                    />
                  }
                >
                  <ThemeIcon className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent>Theme: {theme} (click to cycle)</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => lock('Locked manually')}
                      aria-label="Lock session"
                    />
                  }
                >
                  <Lock className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent>Lock session</TooltipContent>
              </Tooltip>
            </div>

            {/* Compact Actions & Theme Dropdown Menu on smaller screens */}
            <div className="lg:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="ghost" size="icon-sm" aria-label="More actions and theme" />
                  }
                >
                  <MoreHorizontal className="h-4 w-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setDrawer('upload')}>
                      <Upload className="h-3.5 w-3.5" />
                      Upload Workbook
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDrawer('views')}>
                      <Bookmark className="h-3.5 w-3.5" />
                      Saved Views
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDrawer('export')}>
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDrawer('help')}>
                      <HelpCircle className="h-3.5 w-3.5" />
                      Shortcuts &amp; Guide
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Theme ({theme})</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setTheme('light')}>
                      <Sun className="h-3.5 w-3.5" />
                      Light
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setTheme('dark')}>
                      <Moon className="h-3.5 w-3.5" />
                      Dark
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setTheme('system')}>
                      <Monitor className="h-3.5 w-3.5" />
                      System
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => lock('Locked manually')}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Lock Session
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </header>

      {/* Active Filter Pill Bar */}
      <ActiveFilterBar />

      {/* Main View Content */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 pb-20 sm:px-4 md:pb-6 lg:px-6">
        {view === 'directory' && <DirectoryView />}
        {view === 'portfolio' && <PortfolioView />}
        {view === 'competitors' && <CompetitorsView />}
        {view === 'explorer' && <ExplorerView />}
        {view === 'overview' && <OverviewView />}
        {view === 'pivot' && <PivotView />}
        {view === 'quality' && <QualityView />}
      </main>

      {/* Mobile Scrollable Compact Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-0.5 overflow-x-auto border-t border-border bg-surface/95 px-1.5 py-1.5 backdrop-blur-xs md:hidden"
      >
        {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
          const active = view === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={cn(
                'flex min-w-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1.5 py-1 text-[10px] font-medium atlas-transition cursor-pointer',
                active ? 'bg-accent-soft/70 text-accent' : 'text-ink-muted hover:text-ink',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{shortLabel}</span>
            </button>
          )
        })}
      </nav>

      {/* Overlays */}
      <DrawerHost />
      <CommandPalette />
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  )
}

function ActiveFilterBar() {
  const query = useAtlasStore((s) => s.query)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const removeFilter = useAtlasStore((s) => s.removeFilter)
  const resetQuery = useAtlasStore((s) => s.resetQuery)

  const pills: { key: string; label: string; onClear: () => void }[] = []

  if (query.countryFilter) {
    pills.push({
      key: 'country',
      label: `Country: ${query.countryFilter}`,
      onClear: () => setQuery({ countryFilter: null, buyerFilter: null, supplierFilter: null }),
    })
  }
  if (query.buyerFilter) {
    pills.push({
      key: 'buyer',
      label: `Foreign Party: ${query.buyerFilter}`,
      onClear: () => setQuery({ buyerFilter: null }),
    })
  }
  if (query.supplierFilter) {
    pills.push({
      key: 'supplier',
      label: `Indian Party: ${query.supplierFilter}`,
      onClear: () => setQuery({ supplierFilter: null }),
    })
  }
  if (query.stateFilter) {
    pills.push({
      key: 'state',
      label: `State: ${query.stateFilter}`,
      onClear: () => setQuery({ stateFilter: null }),
    })
  }
  if (query.unitFilter) {
    pills.push({
      key: 'unit',
      label: `Unit: ${query.unitFilter}`,
      onClear: () => setQuery({ unitFilter: null }),
    })
  }
  if (query.hsFilter) {
    pills.push({
      key: 'hs',
      label: `HS: ${query.hsFilter}`,
      onClear: () => setQuery({ hsFilter: null }),
    })
  }
  if (query.productFilter) {
    pills.push({
      key: 'product',
      label: `Product: ${query.productFilter}`,
      onClear: () => setQuery({ productFilter: null }),
    })
  }
  if (query.dateStart || query.dateEnd) {
    pills.push({
      key: 'dates',
      label: `Dates: ${query.dateStart || '…'} → ${query.dateEnd || '…'}`,
      onClear: () => setQuery({ dateStart: '', dateEnd: '' }),
    })
  }
  if (query.excludeDuplicates) {
    pills.push({
      key: 'dedup',
      label: 'Duplicates excluded',
      onClear: () => setQuery({ excludeDuplicates: false }),
    })
  }
  for (const f of query.filters) {
    pills.push({
      key: f.id,
      label: `${f.field} ${f.op}${f.value ? ` "${f.value}"` : ''}`,
      onClear: () => removeFilter(f.id),
    })
  }

  if (pills.length === 0) return null

  return (
    <div className="border-b border-border bg-surface-subtle/60">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-1.5 px-3 py-2 sm:px-4 lg:px-6">
        <span className="mr-1 text-[11px] font-medium text-ink-muted">Active filters:</span>
        {pills.map((pill) => (
          <Badge
            key={pill.key}
            variant="secondary"
            className="max-w-[260px] gap-1 rounded-md border border-accent/25 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent"
          >
            <span className="truncate">{pill.label}</span>
            <button
              type="button"
              onClick={pill.onClear}
              aria-label={`Remove filter ${pill.label}`}
              className="shrink-0 rounded p-0.5 hover:bg-accent/15 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        <Button
          variant="ghost"
          size="xs"
          onClick={resetQuery}
          className="ml-1 h-6 text-[11px] text-ink-muted hover:text-ink"
        >
          Reset all
        </Button>
      </div>
    </div>
  )
}
