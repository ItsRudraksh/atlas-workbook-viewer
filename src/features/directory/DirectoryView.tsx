import * as React from 'react'
import {
  ArrowRight,
  Building2,
  ChevronRight,
  ExternalLink,
  Filter,
  Globe2,
  MapPin,
  Package,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useDirectoryQuery, useNetworkQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type {
  DirectoryGroupRow,
  DirectoryMode,
  MaterialClass,
  NetworkEntityRow,
  SearchMode,
  TradeChapter,
  TradeDirection,
} from '@/types/atlas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { EmptyState } from '@/components/ui/EmptyState'

type CurrencyMode = 'INR' | 'USD' | 'BOTH'

const SEARCH_MODES: { value: SearchMode; label: string }[] = [
  { value: 'smart', label: 'Smart' },
  { value: 'all', label: 'All words' },
  { value: 'any', label: 'Any word' },
  { value: 'phrase', label: 'Phrase' },
  { value: 'exact', label: 'Exact' },
  { value: 'fuzzy', label: 'Fuzzy' },
  { value: 'regex', label: 'Regex' },
]

const DIRECTION_OPTIONS: { value: 'ALL' | TradeDirection; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'EXPORT', label: 'Export' },
  { value: 'IMPORT', label: 'Import' },
]

const CHAPTER_OPTIONS: { value: 'ALL' | TradeChapter; label: string }[] = [
  { value: 'ALL', label: 'All Ch.' },
  { value: '29', label: 'Ch. 29' },
  { value: '30', label: 'Ch. 30' },
]

const MATERIAL_OPTIONS: { value: 'ALL' | MaterialClass; label: string }[] = [
  { value: 'ALL', label: 'All Classes' },
  { value: 'API', label: 'API' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'IMPURITY_STD', label: 'Impurity / Std' },
]

export function DirectoryView() {
  const query = useAtlasStore((s) => s.query)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const resetQuery = useAtlasStore((s) => s.resetQuery)
  const directoryMode = useAtlasStore((s) => s.directoryMode)
  const setDirectoryMode = useAtlasStore((s) => s.setDirectoryMode)
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const setView = useAtlasStore((s) => s.setView)
  const setDrawer = useAtlasStore((s) => s.setDrawer)

  const fmt = useFormatters()

  const dirQuery = useDirectoryQuery()
  const netQuery = useNetworkQuery()

  const activeStats = directoryMode === 'trade' ? dirQuery.data?.stats : netQuery.data?.stats
  const loading = directoryMode === 'trade' ? dirQuery.loading : netQuery.loading
  const error = directoryMode === 'trade' ? dirQuery.error : netQuery.error

  const handleDrillGroup = (group: DirectoryGroupRow) => {
    const level = dirQuery.data?.level ?? 'country'
    if (level === 'country') {
      setQuery({ countryFilter: group.label, buyerFilter: null, supplierFilter: null })
    } else if (level === 'buyer') {
      setQuery({ buyerFilter: group.label, supplierFilter: null })
    } else {
      setQuery({ supplierFilter: group.label })
      setView('explorer')
    }
  }

  const handleOpenGroupInExplorer = (group: DirectoryGroupRow, e: React.MouseEvent) => {
    e.stopPropagation()
    const level = dirQuery.data?.level ?? 'country'
    if (level === 'country') {
      setQuery({ countryFilter: group.label })
    } else if (level === 'buyer') {
      setQuery({ buyerFilter: group.label })
    } else {
      setQuery({ supplierFilter: group.label })
    }
    setView('explorer')
  }

  const handleOpenEntityInExplorer = (entity: NetworkEntityRow) => {
    if (entity.role === 'state') {
      setQuery({ stateFilter: entity.label })
      setDirectoryMode('trade')
    } else if (entity.role === 'indian') {
      setQuery({ supplierFilter: entity.label })
      setView('explorer')
    } else {
      setQuery({ buyerFilter: entity.label })
      setView('explorer')
    }
  }

  const hasQuickFilters =
    Boolean(query.q.trim()) ||
    query.direction !== 'ALL' ||
    query.chapter !== 'ALL' ||
    query.materialClass !== 'ALL' ||
    Boolean(query.countryFilter) ||
    Boolean(query.buyerFilter) ||
    Boolean(query.supplierFilter) ||
    Boolean(query.stateFilter)

  const searchModeLabel =
    SEARCH_MODES.find((m) => m.value === query.searchMode)?.label ?? query.searchMode
  const materialLabel =
    MATERIAL_OPTIONS.find((m) => m.value === query.materialClass)?.label ?? query.materialClass

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4">
      {/* Mode switcher + Search & Controls Bar */}
      <div className="rounded-xl border border-border bg-surface p-2.5 sm:p-4">
        <div className="flex flex-col gap-2.5">
          {/* Top row: Directory Mode + Search Input */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <Tabs
              value={directoryMode}
              onValueChange={(v) => setDirectoryMode(v as DirectoryMode)}
              className="w-full shrink-0 sm:w-auto"
            >
              <TabsList className="w-full sm:w-auto">
                <TabsTrigger value="trade" className="gap-1.5 text-xs">
                  <Globe2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Trade</span>
                </TabsTrigger>
                <TabsTrigger value="companies" className="gap-1.5 text-xs">
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Companies</span>
                </TabsTrigger>
                <TabsTrigger value="states" className="gap-1.5 text-xs">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>States</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {/* Smart Search Bar */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <div className="relative flex min-w-0 flex-1 items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 shrink-0 text-ink-muted" />
                <Input
                  type="search"
                  value={query.q}
                  onChange={(e) => setQuery({ q: e.target.value })}
                  placeholder="Search molecule, party, HS, country..."
                  aria-label="Search trade records"
                  className="h-9 pl-9 pr-8 text-sm"
                />
                {query.q && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setQuery({ q: '' })}
                    aria-label="Clear search"
                    className="absolute right-1.5 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5 shrink-0" />
                  </Button>
                )}
              </div>

              <Select
                value={query.searchMode}
                onValueChange={(val) => {
                  if (val) setQuery({ searchMode: val as SearchMode })
                }}
              >
                <SelectTrigger className="h-9 w-24 shrink-0 text-xs sm:w-28" aria-label="Search mode">
                  <SelectValue>{searchModeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SEARCH_MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Second row: Direction, Chapter, Material Class, Advanced Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5">
              {DIRECTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setQuery({ direction: opt.value })}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium atlas-transition atlas-press cursor-pointer',
                    query.direction === opt.value
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5">
              {CHAPTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setQuery({ chapter: opt.value })}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium atlas-transition atlas-press cursor-pointer',
                    query.chapter === opt.value
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <Select
              value={query.materialClass}
              onValueChange={(val) => {
                if (val) setQuery({ materialClass: val as 'ALL' | MaterialClass })
              }}
            >
              <SelectTrigger size="sm" className="w-32 text-xs sm:w-36" aria-label="Material class filter">
                <SelectValue>{materialLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {MATERIAL_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="ml-auto flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDrawer('filters')}
                className="atlas-press"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span>Filters</span>
                {query.filters.length > 0 && (
                  <Badge
                    variant="secondary"
                    className="ml-0.5 bg-brand-soft px-1 text-[10px] font-semibold text-brand-text tabular-nums"
                  >
                    {query.filters.length}
                  </Badge>
                )}
              </Button>
              {hasQuickFilters && (
                <Button variant="ghost" size="sm" onClick={resetQuery} className="atlas-press">
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>Clear</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Strip — Quantity in kg FIRST, compact formatting with exact tooltips, zero truncation */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
        <KpiTile
          label="Total Quantity"
          value={activeStats ? fmt.formatQtyKgCompact(activeStats.totalKg) : '—'}
          exactTitle={activeStats ? fmt.formatQtyKg(activeStats.totalKg) : undefined}
          sub={
            activeStats && activeStats.apiKg > 0
              ? `API ${fmt.formatQtyKgCompact(activeStats.apiKg)}`
              : undefined
          }
          highlight
          loading={loading && !activeStats}
        />
        <KpiTile
          label={currencyMode === 'USD' ? 'Total Value (USD)' : 'Total Value (INR)'}
          value={
            activeStats
              ? currencyMode === 'USD'
                ? fmt.formatUsd(activeStats.totalUsd, true)
                : fmt.formatInr(activeStats.totalInr, true)
              : '—'
          }
          exactTitle={
            activeStats
              ? currencyMode === 'USD'
                ? fmt.formatUsd(activeStats.totalUsd)
                : fmt.formatInr(activeStats.totalInr)
              : undefined
          }
          sub={
            activeStats
              ? currencyMode === 'USD'
                ? fmt.formatInr(activeStats.totalInr, true)
                : fmt.formatUsd(activeStats.totalUsd, true)
              : undefined
          }
          loading={loading && !activeStats}
        />
        <KpiTile
          label="Shipments"
          value={activeStats ? fmt.formatInt(activeStats.totalRows) : '—'}
          sub={activeStats ? `${activeStats.queryMs.toFixed(0)} ms` : undefined}
          loading={loading && !activeStats}
        />
        <KpiTile
          label="Distinct Bills"
          value={activeStats ? fmt.formatInt(activeStats.distinctBills) : '—'}
          loading={loading && !activeStats}
        />
        <KpiTile
          label="Indian Parties"
          value={activeStats ? fmt.formatInt(activeStats.distinctIndianParties) : '—'}
          loading={loading && !activeStats}
        />
        <KpiTile
          label="Foreign Parties"
          value={activeStats ? fmt.formatInt(activeStats.distinctForeignParties) : '—'}
          sub={
            activeStats && activeStats.withheldRows > 0
              ? `${fmt.formatInt(activeStats.withheldRows)} withheld`
              : undefined
          }
          loading={loading && !activeStats}
        />
        <KpiTile
          label="Countries"
          value={activeStats ? fmt.formatInt(activeStats.distinctCountries) : '—'}
          loading={loading && !activeStats}
        />
      </div>

      {/* Trade Drilldown Breadcrumbs */}
      {directoryMode === 'trade' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs">
          <nav aria-label="Trade drilldown breadcrumbs" className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setQuery({ countryFilter: null, buyerFilter: null, supplierFilter: null })
              }
              className={cn(
                'rounded px-1.5 py-0.5 font-medium atlas-transition atlas-press cursor-pointer',
                !query.countryFilter
                  ? 'bg-brand-soft text-brand-text'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
              )}
            >
              All Countries
            </button>
            {query.countryFilter && (
              <>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <button
                  type="button"
                  onClick={() => setQuery({ buyerFilter: null, supplierFilter: null })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-medium atlas-transition atlas-press cursor-pointer',
                    !query.buyerFilter
                      ? 'bg-brand-soft text-brand-text'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
                  )}
                >
                  <CountryFlag country={query.countryFilter} />
                  <span>{query.countryFilter}</span>
                </button>
              </>
            )}
            {query.buyerFilter && (
              <>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <button
                  type="button"
                  onClick={() => setQuery({ supplierFilter: null })}
                  className={cn(
                    'rounded px-1.5 py-0.5 font-medium atlas-transition atlas-press cursor-pointer',
                    !query.supplierFilter
                      ? 'bg-brand-soft text-brand-text'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
                  )}
                >
                  {query.buyerFilter}
                </button>
              </>
            )}
            {query.supplierFilter && (
              <>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span className="rounded bg-brand-soft px-1.5 py-0.5 font-medium text-brand-text">
                  {query.supplierFilter}
                </span>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 text-ink-muted">
            {dirQuery.data?.stats.approximateMatch && (
              <Badge variant="secondary" className="bg-warning-soft text-warning">
                <Sparkles className="h-3 w-3 shrink-0" />
                Fuzzy / Approx match
              </Badge>
            )}
            <span className="tabular-nums">
              {dirQuery.data
                ? `${fmt.formatInt(dirQuery.data.totalGroups)} ${fmt.pluralize(dirQuery.data.totalGroups, 'group')}`
                : ''}
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          Query failed: {error}
        </div>
      )}

      {directoryMode === 'trade' ? (
        <TradeGroupsList
          groups={dirQuery.data?.groups ?? []}
          level={dirQuery.data?.level ?? 'country'}
          loading={loading}
          currencyMode={currencyMode}
          onDrill={handleDrillGroup}
          onOpenExplorer={handleOpenGroupInExplorer}
        />
      ) : (
        <NetworkEntitiesList
          mode={directoryMode === 'companies' ? 'companies' : 'states'}
          entities={netQuery.data?.entities ?? []}
          loading={loading}
          currencyMode={currencyMode}
          onSelectEntity={handleOpenEntityInExplorer}
        />
      )}
    </div>
  )
}

function KpiTile({
  label,
  value,
  exactTitle,
  sub,
  highlight = false,
  loading = false,
}: {
  label: string
  value: string
  exactTitle?: string
  sub?: string
  highlight?: boolean
  loading?: boolean
}) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border bg-surface px-3 py-2.5',
        highlight ? 'border-brand/35 bg-brand-soft/30' : 'border-border',
      )}
    >
      <div className="truncate text-[11px] font-medium text-ink-muted">{label}</div>
      {loading ? (
        <Skeleton className="mt-1.5 h-5 w-20" />
      ) : (
        <div
          title={exactTitle ?? value}
          className="mt-0.5 text-base font-semibold tracking-tight text-ink tabular-nums sm:text-lg"
        >
          {value}
        </div>
      )}
      {sub && !loading && (
        <div className="mt-0.5 truncate text-[11px] text-ink-muted tabular-nums">{sub}</div>
      )}
    </div>
  )
}

function TradeGroupsList({
  groups,
  level,
  loading,
  currencyMode,
  onDrill,
  onOpenExplorer,
}: {
  groups: DirectoryGroupRow[]
  level: 'country' | 'buyer' | 'supplier'
  loading: boolean
  currencyMode: CurrencyMode
  onDrill: (g: DirectoryGroupRow) => void
  onOpenExplorer: (g: DirectoryGroupRow, e: React.MouseEvent) => void
}) {
  const fmt = useFormatters()

  if (loading && groups.length === 0) {
    return (
      <div className="space-y-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    )
  }

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<Filter className="h-5 w-5" />}
        title="No matching trade groups"
        description="Try broadening your search terms, switching search mode to Fuzzy, or clearing active filters."
      />
    )
  }

  return (
    <div className="space-y-2.5">
      {groups.map((group) => {
        const primaryValue =
          currencyMode === 'USD'
            ? fmt.formatUsd(group.totalUsd, true)
            : fmt.formatInr(group.totalInr, true)
        const secondaryValue =
          currencyMode === 'USD'
            ? fmt.formatInr(group.totalInr, true)
            : fmt.formatUsd(group.totalUsd, true)
        const exactPrimaryTitle =
          currencyMode === 'USD' ? fmt.formatUsd(group.totalUsd) : fmt.formatInr(group.totalInr)

        const rateText = formatRateRange(group, currencyMode, fmt)

        return (
          <div
            key={group.key}
            role="button"
            tabIndex={0}
            onClick={() => onDrill(group)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onDrill(group)
              }
            }}
            className="group cursor-pointer rounded-xl border border-border bg-surface p-3 atlas-transition hover:border-border-strong hover:bg-surface-subtle/35 sm:p-4"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {level === 'country' && <CountryFlag country={group.label} />}
                  <h3 className="truncate text-sm font-semibold text-ink atlas-transition group-hover:text-brand-text">
                    {group.label}
                  </h3>
                  {group.isWithheld && (
                    <Badge variant="secondary" className="bg-warning-soft text-warning">
                      Withheld
                    </Badge>
                  )}
                  <Badge variant="secondary" className="tabular-nums">
                    {fmt.formatInt(group.rows)} {fmt.pluralize(group.rows, 'shipment')}
                  </Badge>
                  <Badge variant="outline" className="tabular-nums">
                    {fmt.formatInt(group.distinctBills)} {fmt.pluralize(group.distinctBills, 'bill')}
                  </Badge>
                  {group.counterpartyCount > 0 && (
                    <span className="text-[11px] text-ink-muted tabular-nums">
                      {fmt.formatInt(group.counterpartyCount)}{' '}
                      {level === 'country'
                        ? fmt.pluralize(group.counterpartyCount, 'party', 'parties')
                        : fmt.pluralize(group.counterpartyCount, 'counterparty', 'counterparties')}
                    </span>
                  )}
                </div>

                {group.topProducts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    {group.topProducts.slice(0, 4).map((prod, idx) => (
                      <span
                        key={`${group.key}-prod-${idx}`}
                        title={`${prod.product} (HS ${prod.hsCode || '—'}) • ${fmt.formatQtyKg(prod.qtyKg)}`}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border/80 bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-secondary"
                      >
                        <span className="max-w-[200px] truncate font-medium text-ink sm:max-w-[280px]">
                          {prod.product}
                        </span>
                        <span className="shrink-0 text-ink-muted tabular-nums">
                          {fmt.formatQtyKgCompact(prod.qtyKg)}
                        </span>
                      </span>
                    ))}
                    {group.topProducts.length > 4 && (
                      <span className="text-[11px] text-ink-muted">
                        +{group.topProducts.length - 4} more
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                  {group.quantitiesByUnit.length > 0 && (
                    <span className="tabular-nums">
                      Units:{' '}
                      {group.quantitiesByUnit
                        .slice(0, 3)
                        .map((u) => `${fmt.formatQty(u.quantity, u.unit)}`)
                        .join(' · ')}
                    </span>
                  )}
                  {rateText && (
                    <span className="tabular-nums">
                      Rate: <strong className="font-medium text-ink-secondary">{rateText}</strong>
                      {group.rateSummary && group.rateSummary.outlierRows > 0 && (
                        <span className="ml-1 text-ink-muted">
                          ({group.rateSummary.outlierRows}{' '}
                          {fmt.pluralize(group.rateSummary.outlierRows, 'outlier')} trimmed)
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-2.5 lg:shrink-0 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                <div className="flex items-baseline gap-3 lg:flex-col lg:items-end lg:gap-0.5">
                  <div
                    title={fmt.formatQtyKg(group.totalKg)}
                    className="text-sm font-semibold text-ink tabular-nums"
                  >
                    {fmt.formatQtyKgCompact(group.totalKg)}
                  </div>
                  <div
                    title={exactPrimaryTitle}
                    className="text-xs font-medium text-ink-secondary tabular-nums"
                  >
                    {primaryValue}
                    <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                      ({secondaryValue})
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={(e) => onOpenExplorer(group, e)}
                    title="Open matching shipments in Explorer"
                    className="atlas-press"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    Explorer
                  </Button>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-brand-text">
                    {level === 'supplier' ? 'Inspect' : 'Drill'}
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function NetworkEntitiesList({
  mode,
  entities,
  loading,
  currencyMode,
  onSelectEntity,
}: {
  mode: 'companies' | 'states'
  entities: NetworkEntityRow[]
  loading: boolean
  currencyMode: CurrencyMode
  onSelectEntity: (entity: NetworkEntityRow) => void
}) {
  const fmt = useFormatters()

  if (loading && entities.length === 0) {
    return (
      <div className="space-y-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    )
  }

  if (entities.length === 0) {
    return (
      <EmptyState
        icon={mode === 'companies' ? <Building2 className="h-5 w-5" /> : <MapPin className="h-5 w-5" />}
        title={mode === 'companies' ? 'No matching companies' : 'No matching Indian states'}
        description="Adjust your search query or clear active filters to view entities."
      />
    )
  }

  return (
    <div className="space-y-2.5">
      {entities.map((entity) => {
        const primaryValue =
          currencyMode === 'USD'
            ? fmt.formatUsd(entity.totalUsd, true)
            : fmt.formatInr(entity.totalInr, true)
        const secondaryValue =
          currencyMode === 'USD'
            ? fmt.formatInr(entity.totalInr, true)
            : fmt.formatUsd(entity.totalUsd, true)
        const exactPrimaryTitle =
          currencyMode === 'USD' ? fmt.formatUsd(entity.totalUsd) : fmt.formatInr(entity.totalInr)

        return (
          <div
            key={entity.key}
            role="button"
            tabIndex={0}
            onClick={() => onSelectEntity(entity)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelectEntity(entity)
              }
            }}
            className="group cursor-pointer rounded-xl border border-border bg-surface p-3 atlas-transition hover:border-border-strong hover:bg-surface-subtle/35 sm:p-4"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-semibold text-ink atlas-transition group-hover:text-brand-text">
                    {entity.label}
                  </h3>
                  <Badge
                    variant="secondary"
                    className={
                      entity.role === 'indian'
                        ? 'bg-brand-soft text-brand-text'
                        : entity.role === 'state'
                          ? 'bg-success-soft text-success'
                          : ''
                    }
                  >
                    {entity.role === 'indian'
                      ? 'Indian Party'
                      : entity.role === 'foreign'
                        ? 'Foreign Party'
                        : 'Indian State'}
                  </Badge>
                  <Badge variant="outline" className="tabular-nums">
                    {fmt.formatInt(entity.rows)} {fmt.pluralize(entity.rows, 'shipment')}
                  </Badge>
                </div>

                {entity.aliases.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-ink-muted">Unified aliases:</span>
                    {entity.aliases.slice(0, 4).map((alias) => (
                      <Badge key={alias} variant="secondary" className="max-w-[260px] truncate">
                        {alias}
                      </Badge>
                    ))}
                    {entity.aliases.length > 4 && (
                      <span className="text-ink-muted">+{entity.aliases.length - 4} more</span>
                    )}
                  </div>
                )}

                {entity.topProducts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    {entity.topProducts.slice(0, 4).map((prod, idx) => (
                      <span
                        key={`${entity.key}-prod-${idx}`}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border/80 bg-surface-subtle px-2 py-0.5 text-[11px]"
                      >
                        <span className="max-w-[200px] truncate font-medium text-ink sm:max-w-[220px]">
                          {prod.product}
                        </span>
                        <span className="shrink-0 text-ink-muted tabular-nums">
                          {fmt.formatQtyKgCompact(prod.qtyKg)}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                  {entity.countries.length > 0 && (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span>Countries:</span>
                      {entity.countries.slice(0, 4).map((c) => (
                        <span key={c} className="inline-flex items-center gap-1 text-ink-secondary">
                          <CountryFlag country={c} className="h-3 w-4" />
                          {c}
                        </span>
                      ))}
                      {entity.countries.length > 4 && (
                        <span>+{entity.countries.length - 4}</span>
                      )}
                    </span>
                  )}
                  {entity.addresses.length > 0 && (
                    <span className="max-w-md truncate" title={entity.addresses[0]}>
                      Addr: {entity.addresses[0]}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-2.5 lg:shrink-0 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                <div className="flex items-baseline gap-3 lg:flex-col lg:items-end lg:gap-0.5">
                  <div
                    title={fmt.formatQtyKg(entity.totalKg)}
                    className="text-sm font-semibold text-ink tabular-nums"
                  >
                    {fmt.formatQtyKgCompact(entity.totalKg)}
                  </div>
                  <div
                    title={exactPrimaryTitle}
                    className="text-xs font-medium text-ink-secondary tabular-nums"
                  >
                    {primaryValue}
                    <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                      ({secondaryValue})
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-text">
                  {mode === 'states' ? 'Filter State' : 'Open Explorer'}
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function formatRateRange(
  group: DirectoryGroupRow,
  currencyMode: CurrencyMode,
  fmt: ReturnType<typeof useFormatters>,
): string | null {
  const rs = group.rateSummary
  if (!rs) return null
  if (currencyMode === 'USD') {
    if (rs.weightedAvgUsd == null) return null
    const avg = fmt.formatRateUsd(rs.weightedAvgUsd)
    if (rs.minUsd != null && rs.maxUsd != null && rs.minUsd !== rs.maxUsd) {
      return `${avg} (${fmt.formatRateUsd(rs.minUsd)} – ${fmt.formatRateUsd(rs.maxUsd)})`
    }
    return avg
  }
  if (rs.weightedAvgInr == null) return null
  const avg = fmt.formatRateInr(rs.weightedAvgInr)
  if (rs.minInr != null && rs.maxInr != null && rs.minInr !== rs.maxInr) {
    return `${avg} (${fmt.formatRateInr(rs.minInr)} – ${fmt.formatRateInr(rs.maxInr)})`
  }
  return avg
}
