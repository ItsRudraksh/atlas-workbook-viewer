import * as React from 'react'
import {
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  ChevronDown,
  Database,
  FileText,
  HelpCircle,
  History,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Swords,
  Table2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useCrossTabSync } from '@/hooks/useCrossTabSync'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { cn } from '@/lib/format'
import {
  DEFAULT_FEATURE_TIER,
  getFeatureFlags,
  isAdminRole,
  isSuperAdmin,
  isTabAllowed,
} from '@/lib/featureTier'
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
import { LoginGate } from '@/components/auth/LoginGate'
import { ChangePasswordDialog } from '@/components/auth/ChangePasswordDialog'
import { roleBadgeClass } from '@/components/admin/AccessControlDrawer'
import { DirectoryView } from '@/features/directory/DirectoryView'
import { PortfolioView } from '@/features/portfolio/PortfolioView'
import { CompetitorsView } from '@/features/competitors/CompetitorsView'
import { ExplorerView } from '@/features/explorer/ExplorerView'
import { OverviewView } from '@/features/overview/OverviewView'
import { PivotView } from '@/features/pivot/PivotView'
import { QualityView } from '@/features/quality/QualityView'

const NAV_ITEMS: { id: AppView; label: string; mobileLabel: string; icon: typeof Building2 }[] = [
  { id: 'directory', label: 'Directory', mobileLabel: 'Dir', icon: Building2 },
  { id: 'portfolio', label: 'Portfolio', mobileLabel: 'Port', icon: Briefcase },
  { id: 'competitors', label: 'Competitors', mobileLabel: 'Comp', icon: Swords },
  { id: 'explorer', label: 'Explorer', mobileLabel: 'Data', icon: Table2 },
  { id: 'overview', label: 'Overview', mobileLabel: 'Over', icon: BarChart3 },
  { id: 'pivot', label: 'Pivot', mobileLabel: 'Piv', icon: LayoutGrid },
  { id: 'quality', label: 'Quality', mobileLabel: 'Qual', icon: ShieldCheck },
]

export function AppShell() {
  useCrossTabSync()
  useKeyboardShortcuts()

  const status = useAtlasStore((s) => s.status)
  const user = useAtlasStore((s) => s.user)
  const features = useAtlasStore((s) => s.features)
  const bootstrapSession = useAtlasStore((s) => s.bootstrapSession)
  const logout = useAtlasStore((s) => s.logout)
  const view = useAtlasStore((s) => s.view)
  const setView = useAtlasStore((s) => s.setView)
  const theme = useAtlasStore((s) => s.theme)
  const setTheme = useAtlasStore((s) => s.setTheme)
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const setCurrencyMode = useAtlasStore((s) => s.setCurrencyMode)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const setCommandPaletteOpen = useAtlasStore((s) => s.setCommandPaletteOpen)
  const changePasswordOpen = useAtlasStore((s) => s.changePasswordOpen)
  const setChangePasswordOpen = useAtlasStore((s) => s.setChangePasswordOpen)
  const sheets = useAtlasStore((s) => s.sheets)
  const activeSheetIds = useAtlasStore((s) => s.activeSheetIds)
  const auditTrail = useAtlasStore((s) => s.auditTrail)
  const featureTier = useAtlasStore((s) => s.featureTier)
  const touchActivity = useAtlasStore((s) => s.touchActivity)

  // Check active server session on mount
  React.useEffect(() => {
    void bootstrapSession()
  }, [bootstrapSession])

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
  const auditCount = auditTrail?.length ?? 0
  const flags = getFeatureFlags(features, user)
  const canManageUsers = isAdminRole(user)
  const canManageFeatures = isSuperAdmin(user)

  const visibleNavItems = React.useMemo(
    () => NAV_ITEMS.filter((item) => isTabAllowed(item.id, features, user)),
    [features, user],
  )

  if (status !== 'ready') {
    return (
      <>
        <LoginGate />
        <Toaster position="bottom-right" richColors closeButton />
      </>
    )
  }

  const mobileGridClass =
    visibleNavItems.length <= 4
      ? 'grid-cols-4'
      : visibleNavItems.length === 5
        ? 'grid-cols-5'
        : visibleNavItems.length === 6
          ? 'grid-cols-6'
          : 'grid-cols-7'

  return (
    <div className="flex min-h-dvh w-full flex-col bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-12 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-4 xl:h-14 xl:px-5">
          {/* Left: Brand + Inline XL Navigation */}
          <div className="flex min-w-0 shrink-0 items-center gap-2.5 2xl:gap-4">
            <button
              type="button"
              onClick={() => setView('directory')}
              className="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1 text-left atlas-press cursor-pointer"
            >
              <img src="/mark.svg" alt="Atlas" className="h-6 w-6 shrink-0" />
              <span className="text-sm font-semibold tracking-tight text-ink">Atlas</span>
              {featureTier < DEFAULT_FEATURE_TIER && (
                <Badge
                  variant="secondary"
                  className="bg-brand-soft px-1.5 py-0 text-[10px] font-semibold text-brand-text"
                >
                  V{featureTier}
                </Badge>
              )}
            </button>

            <nav aria-label="Primary views" className="hidden items-center gap-0.5 xl:flex">
              {visibleNavItems.map(({ id, label, icon: Icon }) => {
                const active = view === id
                return (
                  <Button
                    key={id}
                    variant={active ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => setView(id)}
                    className={cn(
                      'h-8 shrink-0 gap-1.5 px-2 text-[13px] font-medium atlas-transition atlas-press 2xl:px-2.5',
                      active
                        ? 'bg-brand-soft text-brand-text hover:bg-brand-soft/80'
                        : 'text-ink-secondary hover:text-ink',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{label}</span>
                  </Button>
                )
              })}
            </nav>
          </div>

          {/* Right: Utility Cluster */}
          <div className="flex shrink-0 items-center gap-1">
            {/* Command Palette trigger (V1+) */}
            {flags.commandPalette && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCommandPaletteOpen(true)}
                  aria-label="Open command palette"
                  className="hidden h-8 shrink-0 gap-1.5 px-2 sm:inline-flex atlas-press"
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                  <span className="hidden text-xs text-ink-muted 2xl:inline">Jump...</span>
                  <kbd className="rounded border border-border bg-surface-subtle px-1 py-0.2 text-[10px] font-medium text-ink-muted">
                    ⌘K
                  </kbd>
                </Button>

                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setCommandPaletteOpen(true)}
                  aria-label="Open command palette"
                  className="shrink-0 sm:hidden atlas-press"
                >
                  <Search className="h-4 w-4 shrink-0" />
                </Button>
              </>
            )}

            {/* Currency Toggle */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrencyMode(currencyMode === 'INR' ? 'USD' : 'INR')}
                    aria-label="Switch display currency"
                    className="h-8 shrink-0 px-2 text-[11px] font-semibold tracking-wide tabular-nums atlas-press"
                  />
                }
              >
                {currencyMode}
              </TooltipTrigger>
              <TooltipContent>Switch display currency (INR / USD)</TooltipContent>
            </Tooltip>

            {/* Upload (permission + feature gated, md+) */}
            {flags.upload && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDrawer('upload')}
                className="hidden h-8 shrink-0 gap-1.5 px-2.5 text-xs md:inline-flex atlas-press"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span>Upload</span>
              </Button>
            )}

            {/* Shared Library (V1+) */}
            {flags.library && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDrawer('library')}
                      aria-label="Manage shared workbooks"
                      className="h-8 shrink-0 gap-1.5 px-2 text-xs atlas-press"
                    />
                  }
                >
                  <Database className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Library</span>
                  <Badge
                    variant="secondary"
                    className="bg-brand-soft px-1.5 text-[10px] font-semibold text-brand-text tabular-nums"
                  >
                    {activeSheetIds.length}/{sheets.length}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>Manage active shared workbooks</TooltipContent>
              </Tooltip>
            )}

            {/* Reports / Export (permission + feature gated, md+) */}
            {flags.exports && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDrawer('export')}
                      aria-label="Open Executive Report Studio and CSV exports"
                      className="hidden h-8 shrink-0 gap-1.5 px-2.5 text-xs md:inline-flex atlas-press"
                    />
                  }
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>{flags.reportStudio ? 'Reports' : 'Export'}</span>
                </TooltipTrigger>
                <TooltipContent>
                  {flags.reportStudio
                    ? 'Executive Report Studio (DOCX, PDF, XLSX, CSV)'
                    : 'Export CSV Snapshots'}
                </TooltipContent>
              </Tooltip>
            )}

            {/* Audit Trail (permission + feature gated, md+) */}
            {flags.auditTrail && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDrawer('audit')}
                      aria-label="Open Click-Through Audit Trail"
                      className="hidden h-8 shrink-0 gap-1.5 px-2.5 text-xs md:inline-flex atlas-press"
                    />
                  }
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span>Audit</span>
                  {auditCount > 0 && (
                    <Badge
                      variant="secondary"
                      className="bg-brand-soft px-1.5 text-[10px] font-semibold text-brand-text tabular-nums"
                    >
                      {auditCount}
                    </Badge>
                  )}
                </TooltipTrigger>
                <TooltipContent>Click-Through Audit Trail &amp; SHA-256 Lineage</TooltipContent>
              </Tooltip>
            )}

            {/* Desktop xl+ Theme & Workspace Overflow */}
            <div className="hidden shrink-0 items-center gap-0.5 xl:flex">
              {flags.themeToggle && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={cycleTheme}
                        aria-label={`Theme: ${theme}`}
                        className="atlas-press"
                      />
                    }
                  >
                    <ThemeIcon className="h-4 w-4 shrink-0" />
                  </TooltipTrigger>
                  <TooltipContent>Theme: {theme} (click to cycle)</TooltipContent>
                </Tooltip>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Saved views and shortcuts"
                      className="atlas-press"
                    />
                  }
                >
                  <MoreHorizontal className="h-4 w-4 shrink-0" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Workspace</DropdownMenuLabel>
                    {flags.savedViews && (
                      <DropdownMenuItem onClick={() => setDrawer('views')}>
                        <Bookmark className="h-3.5 w-3.5 shrink-0" />
                        Saved Views
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => setDrawer('help')}>
                      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                      Shortcuts &amp; Guide
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Logged-in User Account Dropdown (always visible) */}
            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label="Account menu"
                      className="h-8 shrink-0 gap-1.5 px-2 text-xs atlas-press"
                    />
                  }
                >
                  <UserIcon className="h-3.5 w-3.5 shrink-0 text-brand-text" />
                  <span className="hidden max-w-[120px] truncate font-medium sm:inline">
                    {user.displayName}
                  </span>
                  <Badge
                    variant="secondary"
                    className={cn(
                      'hidden px-1.5 py-0 text-[9px] font-semibold lg:inline-flex',
                      roleBadgeClass(user.role),
                    )}
                  >
                    {user.role.replace('_', ' ')}
                  </Badge>
                  <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="space-y-0.5">
                      <div className="truncate text-xs font-semibold text-ink">
                        {user.displayName}
                      </div>
                      <div className="truncate text-[11px] font-normal text-ink-muted">
                        {user.email}
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator />

                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setChangePasswordOpen(true)}>
                      <KeyRound className="h-3.5 w-3.5 shrink-0" />
                      Change Password
                    </DropdownMenuItem>

                    {canManageUsers && (
                      <DropdownMenuItem onClick={() => setDrawer('access')}>
                        <Shield className="h-3.5 w-3.5 shrink-0" />
                        Access Control
                      </DropdownMenuItem>
                    )}

                    {canManageFeatures && (
                      <DropdownMenuItem onClick={() => setDrawer('features')}>
                        <Layers className="h-3.5 w-3.5 shrink-0" />
                        Feature Gates
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>

                  {/* Compact mobile/tablet actions inside account menu on <xl */}
                  <div className="xl:hidden">
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      {flags.upload && (
                        <DropdownMenuItem
                          onClick={() => setDrawer('upload')}
                          className="md:hidden"
                        >
                          <Upload className="h-3.5 w-3.5 shrink-0" />
                          Upload Workbook
                        </DropdownMenuItem>
                      )}
                      {flags.exports && (
                        <DropdownMenuItem
                          onClick={() => setDrawer('export')}
                          className="md:hidden"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          {flags.reportStudio ? 'Reports & CSV Export' : 'Export CSV'}
                        </DropdownMenuItem>
                      )}
                      {flags.auditTrail && (
                        <DropdownMenuItem
                          onClick={() => setDrawer('audit')}
                          className="md:hidden"
                        >
                          <History className="h-3.5 w-3.5 shrink-0" />
                          Audit Trail
                        </DropdownMenuItem>
                      )}
                      {flags.savedViews && (
                        <DropdownMenuItem onClick={() => setDrawer('views')}>
                          <Bookmark className="h-3.5 w-3.5 shrink-0" />
                          Saved Views
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => setDrawer('help')}>
                        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                        Shortcuts &amp; Guide
                      </DropdownMenuItem>
                      {flags.themeToggle && (
                        <DropdownMenuItem onClick={cycleTheme}>
                          <ThemeIcon className="h-3.5 w-3.5 shrink-0" />
                          Theme: {theme}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuGroup>
                  </div>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => void logout('Signed out')}
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" />
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {/* Row 2 for md..xl (768px - 1279px) */}
        <div className="hidden border-t border-border bg-surface-subtle/40 md:block xl:hidden">
          <nav
            aria-label="Primary views"
            className="mx-auto flex h-10 max-w-[1600px] items-center justify-between gap-1 px-4"
          >
            {visibleNavItems.map(({ id, label, icon: Icon }) => {
              const active = view === id
              return (
                <Button
                  key={id}
                  variant={active ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setView(id)}
                  className={cn(
                    'h-7.5 flex-1 gap-1.5 px-2 text-xs font-medium atlas-transition atlas-press',
                    active
                      ? 'bg-brand-soft text-brand-text hover:bg-brand-soft/80'
                      : 'text-ink-secondary hover:text-ink',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </Button>
              )
            })}
          </nav>
        </div>
      </header>

      {/* Active Filter Pill Bar */}
      <ActiveFilterBar />

      {/* Main View Content */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 pb-20 sm:px-4 md:pb-6 lg:px-6">
        {view === 'directory' && <DirectoryView />}
        {view === 'portfolio' && flags.portfolio && <PortfolioView />}
        {view === 'competitors' && flags.competitors && <CompetitorsView />}
        {view === 'explorer' && <ExplorerView />}
        {view === 'overview' && <OverviewView />}
        {view === 'pivot' && flags.pivot && <PivotView />}
        {view === 'quality' && <QualityView />}
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 grid w-full border-t border-border bg-surface/95 px-0.5 py-1 backdrop-blur-xs md:hidden',
          mobileGridClass,
        )}
      >
        {visibleNavItems.map(({ id, mobileLabel, label, icon: Icon }) => {
          const active = view === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-[10px] leading-tight font-medium atlas-transition atlas-press cursor-pointer',
                active ? 'bg-brand-soft text-brand-text' : 'text-ink-muted hover:text-ink',
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="max-w-full truncate">{mobileLabel}</span>
            </button>
          )
        })}
      </nav>

      {/* Overlays */}
      <DrawerHost />
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      {flags.commandPalette && <CommandPalette />}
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
            className="max-w-[260px] gap-1 rounded-md border border-brand/25 bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-text"
          >
            <span className="truncate">{pill.label}</span>
            <button
              type="button"
              onClick={pill.onClear}
              aria-label={`Remove filter ${pill.label}`}
              className="shrink-0 rounded p-0.5 hover:bg-brand/15 cursor-pointer"
            >
              <X className="h-3 w-3 shrink-0" />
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
