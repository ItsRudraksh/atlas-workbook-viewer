import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Coins,
  Download,
  Filter,
  FolderKanban,
  HelpCircle,
  LayoutGrid,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Swords,
  Table2,
  Upload,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import type { AppView, ThemePreference } from '@/types/atlas'
import { getFeatureFlags, isAdminRole, isSuperAdmin } from '@/lib/featureTier'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'

const QUICK_SEARCH_PRESETS = [
  'Sarv Biolabs',
  'Thiocolchicoside',
  'Micafungin',
  'Colchicine',
  'Hyoscine',
  'Paclitaxel',
]

export function CommandPalette() {
  const open = useAtlasStore((s) => s.commandPaletteOpen)
  const setOpen = useAtlasStore((s) => s.setCommandPaletteOpen)
  const setView = useAtlasStore((s) => s.setView)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const resetQuery = useAtlasStore((s) => s.resetQuery)
  const setTheme = useAtlasStore((s) => s.setTheme)
  const theme = useAtlasStore((s) => s.theme)
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)
  const canManageUsers = isAdminRole(user)
  const canManageFeatures = isSuperAdmin(user)
  const setCurrencyMode = useAtlasStore((s) => s.setCurrencyMode)
  const lock = useAtlasStore((s) => s.lock)

  const run = (fn: () => void) => {
    fn()
    setOpen(false)
  }

  const jumpView = (v: AppView) => run(() => setView(v))
  const setThemePref = (t: ThemePreference) => run(() => setTheme(t))

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Atlas Command Palette"
      description="Jump to views, apply filters, change preferences, or run quick searches."
      className="sm:max-w-xl"
    >
      <Command label="Atlas Command Palette">
        <CommandInput placeholder="Jump to view, search molecule or company, switch theme..." />
        <CommandList className="max-h-[60vh]">
          <CommandEmpty>No matching commands.</CommandEmpty>

          <CommandGroup heading="Views">
            <CommandItem onSelect={() => jumpView('directory')}>
              <Building2 className="h-3.5 w-3.5" />
              <span>Directory — Trade, Companies &amp; States</span>
            </CommandItem>
            {flags.portfolio && (
              <CommandItem onSelect={() => jumpView('portfolio')}>
                <Briefcase className="h-3.5 w-3.5" />
                <span>Portfolio Hub — 34-Product Catalog &amp; Cross-Sell Matrix</span>
              </CommandItem>
            )}
            {flags.competitors && (
              <CommandItem onSelect={() => jumpView('competitors')}>
                <Swords className="h-3.5 w-3.5" />
                <span>Competitors — Head-to-Head Benchmarking &amp; Country Gaps</span>
              </CommandItem>
            )}
            <CommandItem onSelect={() => jumpView('explorer')}>
              <Table2 className="h-3.5 w-3.5" />
              <span>Explorer — Virtualized Shipment Grid</span>
            </CommandItem>
            <CommandItem onSelect={() => jumpView('overview')}>
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Overview — Executive Charts &amp; Trends</span>
            </CommandItem>
            {flags.pivot && (
              <CommandItem onSelect={() => jumpView('pivot')}>
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Pivot — Multi-Dimension Aggregator</span>
              </CommandItem>
            )}
            <CommandItem onSelect={() => jumpView('quality')}>
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Quality — Duplicates &amp; Completeness Audit</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Quick Search Presets">
            {QUICK_SEARCH_PRESETS.map((term) => (
              <CommandItem
                key={term}
                onSelect={() =>
                  run(() => {
                    setQuery({
                      q: term,
                      countryFilter: null,
                      buyerFilter: null,
                      supplierFilter: null,
                    })
                    setView('directory')
                  })
                }
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search &ldquo;{term}&rdquo;</span>
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Direction & Currency">
            <CommandItem onSelect={() => run(() => setQuery({ direction: 'ALL' }))}>
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Direction: All Trade (Export + Import)</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => setQuery({ direction: 'EXPORT' }))}>
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Direction: Exports Only</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => setQuery({ direction: 'IMPORT' }))}>
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Direction: Imports Only</span>
            </CommandItem>
            <CommandItem
              onSelect={() =>
                run(() => setCurrencyMode(currencyMode === 'INR' ? 'USD' : 'INR'))
              }
            >
              <Coins className="h-3.5 w-3.5" />
              <span>Toggle Currency Display (Current: {currencyMode})</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Actions & Drawers">
            {flags.upload && (
              <CommandItem onSelect={() => run(() => setDrawer('upload'))}>
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Workbook (.xlsx / .csv)</span>
              </CommandItem>
            )}
            <CommandItem onSelect={() => run(() => setDrawer('library'))}>
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Manage Dataset Library</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => setDrawer('filters'))}>
              <Filter className="h-3.5 w-3.5" />
              <span>Open Advanced Filters</span>
            </CommandItem>
            {flags.exports && (
              <CommandItem onSelect={() => run(() => setDrawer('export'))}>
                <Download className="h-3.5 w-3.5" />
                <span>{flags.reportStudio ? 'Executive Report Studio & CSV' : 'Export CSV Data'}</span>
              </CommandItem>
            )}
            {canManageUsers && (
              <CommandItem onSelect={() => run(() => setDrawer('access'))}>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Access Control &amp; Team Roles</span>
              </CommandItem>
            )}
            {canManageFeatures && (
              <CommandItem onSelect={() => run(() => setDrawer('features'))}>
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Platform Feature Gates (SUPER_ADMIN)</span>
              </CommandItem>
            )}
            <CommandItem onSelect={() => run(() => setDrawer('views'))}>
              <BookOpen className="h-3.5 w-3.5" />
              <span>Saved Views</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => setDrawer('help'))}>
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Keyboard Shortcuts &amp; Search Guide</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => resetQuery())}>
              <Filter className="h-3.5 w-3.5" />
              <span>Reset All Active Filters</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Appearance & Session">
            <CommandItem onSelect={() => setThemePref('light')}>
              <Sun className="h-3.5 w-3.5" />
              <span>Switch to Light Theme {theme === 'light' ? '(Active)' : ''}</span>
            </CommandItem>
            <CommandItem onSelect={() => setThemePref('dark')}>
              <Moon className="h-3.5 w-3.5" />
              <span>Switch to Dark Theme {theme === 'dark' ? '(Active)' : ''}</span>
            </CommandItem>
            <CommandItem onSelect={() => run(() => lock('Locked via command palette'))}>
              <Lock className="h-3.5 w-3.5" />
              <span>Sign Out Now</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
