import * as Dialog from '@radix-ui/react-dialog'
import { Command } from 'cmdk'
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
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
  Table2,
  Upload,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import type { AppView, ThemePreference } from '@/types/atlas'

const QUICK_SEARCH_PRESETS = [
  'Sarv Biolabs',
  'Thiocolchicoside',
  'Micafungin',
  'Colchicine',
  'Hyoscine',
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
  const setCurrencyMode = useAtlasStore((s) => s.setCurrencyMode)
  const lock = useAtlasStore((s) => s.lock)

  const run = (fn: () => void) => {
    fn()
    setOpen(false)
  }

  const jumpView = (v: AppView) => run(() => setView(v))
  const setThemePref = (t: ThemePreference) => run(() => setTheme(t))

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface text-ink shadow-2xl outline-none">
          <Dialog.Title className="sr-only">Command Palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to views, apply filters, change preferences, or run quick searches.
          </Dialog.Description>
          <Command label="Atlas Command Palette" className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-border px-3.5">
              <Search className="h-4 w-4 shrink-0 text-ink-muted" />
              <Command.Input
                autoFocus
                placeholder="Jump to view, search molecule or company, switch theme..."
                className="h-11 w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
              />
              <kbd className="hidden rounded border border-border bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted sm:inline-block">
                ESC
              </kbd>
            </div>

            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="py-8 text-center text-xs text-ink-muted">
                No matching commands.
              </Command.Empty>

              <Command.Group
                heading="Views"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-muted"
              >
                <PaletteItem icon={<Building2 className="h-3.5 w-3.5" />} onSelect={() => jumpView('directory')}>
                  Directory — Trade, Companies &amp; States
                </PaletteItem>
                <PaletteItem icon={<Table2 className="h-3.5 w-3.5" />} onSelect={() => jumpView('explorer')}>
                  Explorer — Virtualized Shipment Grid
                </PaletteItem>
                <PaletteItem icon={<BarChart3 className="h-3.5 w-3.5" />} onSelect={() => jumpView('overview')}>
                  Overview — Executive Charts &amp; Trends
                </PaletteItem>
                <PaletteItem icon={<LayoutGrid className="h-3.5 w-3.5" />} onSelect={() => jumpView('pivot')}>
                  Pivot — Multi-Dimension Aggregator
                </PaletteItem>
                <PaletteItem icon={<ShieldCheck className="h-3.5 w-3.5" />} onSelect={() => jumpView('quality')}>
                  Quality — Duplicates &amp; Completeness Audit
                </PaletteItem>
              </Command.Group>

              <Command.Group
                heading="Quick Search Presets"
                className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-muted"
              >
                {QUICK_SEARCH_PRESETS.map((term) => (
                  <PaletteItem
                    key={term}
                    icon={<Search className="h-3.5 w-3.5" />}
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
                    Search &ldquo;{term}&rdquo;
                  </PaletteItem>
                ))}
              </Command.Group>

              <Command.Group
                heading="Direction & Currency"
                className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-muted"
              >
                <PaletteItem
                  icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                  onSelect={() => run(() => setQuery({ direction: 'ALL' }))}
                >
                  Direction: All Trade (Export + Import)
                </PaletteItem>
                <PaletteItem
                  icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                  onSelect={() => run(() => setQuery({ direction: 'EXPORT' }))}
                >
                  Direction: Exports Only
                </PaletteItem>
                <PaletteItem
                  icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                  onSelect={() => run(() => setQuery({ direction: 'IMPORT' }))}
                >
                  Direction: Imports Only
                </PaletteItem>
                <PaletteItem
                  icon={<Coins className="h-3.5 w-3.5" />}
                  onSelect={() =>
                    run(() => setCurrencyMode(currencyMode === 'INR' ? 'USD' : 'INR'))
                  }
                >
                  Toggle Currency Display (Current: {currencyMode})
                </PaletteItem>
              </Command.Group>

              <Command.Group
                heading="Actions & Drawers"
                className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-muted"
              >
                <PaletteItem icon={<Upload className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('upload'))}>
                  Upload Workbook (.xlsx / .csv)
                </PaletteItem>
                <PaletteItem icon={<FolderKanban className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('library'))}>
                  Manage Dataset Library
                </PaletteItem>
                <PaletteItem icon={<Filter className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('filters'))}>
                  Open Advanced Filters
                </PaletteItem>
                <PaletteItem icon={<Download className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('export'))}>
                  Export CSV Data
                </PaletteItem>
                <PaletteItem icon={<BookOpen className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('views'))}>
                  Saved Views
                </PaletteItem>
                <PaletteItem icon={<HelpCircle className="h-3.5 w-3.5" />} onSelect={() => run(() => setDrawer('help'))}>
                  Keyboard Shortcuts &amp; Search Guide
                </PaletteItem>
                <PaletteItem icon={<Filter className="h-3.5 w-3.5" />} onSelect={() => run(() => resetQuery())}>
                  Reset All Active Filters
                </PaletteItem>
              </Command.Group>

              <Command.Group
                heading="Appearance & Session"
                className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-muted"
              >
                <PaletteItem icon={<Sun className="h-3.5 w-3.5" />} onSelect={() => setThemePref('light')}>
                  Switch to Light Theme {theme === 'light' ? '(Active)' : ''}
                </PaletteItem>
                <PaletteItem icon={<Moon className="h-3.5 w-3.5" />} onSelect={() => setThemePref('dark')}>
                  Switch to Dark Theme {theme === 'dark' ? '(Active)' : ''}
                </PaletteItem>
                <PaletteItem icon={<Lock className="h-3.5 w-3.5" />} onSelect={() => run(() => lock('Locked via command palette'))}>
                  Lock Session Now
                </PaletteItem>
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function PaletteItem({
  icon,
  children,
  onSelect,
}: {
  icon: React.ReactNode
  children: React.ReactNode
  onSelect: () => void
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink-secondary aria-selected:bg-accent-soft aria-selected:text-accent"
    >
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="truncate">{children}</span>
    </Command.Item>
  )
}
