import * as React from 'react'
import { toast } from 'sonner'
import {
  ArrowRight,
  Briefcase,
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { usePortfolioQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type {
  CrossSellOpportunity,
  PortfolioCategory,
  PortfolioProduct,
  PortfolioProductMetrics,
} from '@/types/atlas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { EmptyState } from '@/components/ui/EmptyState'

const CATEGORIES: ('All' | PortfolioCategory)[] = [
  'All',
  'Oncology APIs',
  'Antifungal & Immunomodulatory APIs',
  'Hyoscine & Derivatives',
  'Phyto & Specialty APIs',
  'Intermediate Portfolio',
]

type CrossSellFilter = 'all' | 'sarv' | 'competitor_only'

export function PortfolioView() {
  const { data, loading, error, refresh } = usePortfolioQuery()
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const setView = useAtlasStore((s) => s.setView)
  const updateProductAliases = useAtlasStore((s) => s.updateProductAliases)
  const addPortfolioProduct = useAtlasStore((s) => s.addPortfolioProduct)
  const resetPortfolioCatalog = useAtlasStore((s) => s.resetPortfolioCatalog)

  const fmt = useFormatters()

  const [activeTab, setActiveTab] = React.useState<'catalog' | 'cross-sell'>('catalog')
  const [selectedCategory, setSelectedCategory] = React.useState<'All' | PortfolioCategory>('All')
  const [searchTerm, setSearchTerm] = React.useState('')
  const [activeOnly, setActiveOnly] = React.useState(false)

  // Cross-sell filters
  const [csCategory, setCsCategory] = React.useState<'All' | PortfolioCategory>('All')
  const [csMode, setCsMode] = React.useState<CrossSellFilter>('all')
  const [csSearch, setCsSearch] = React.useState('')

  // Alias Editor Dialog state
  const [editingProduct, setEditingProduct] = React.useState<PortfolioProduct | null>(null)
  const [aliasDraft, setAliasDraft] = React.useState<string[]>([])
  const [newAliasInput, setNewAliasInput] = React.useState('')
  const [savingAliases, setSavingAliases] = React.useState(false)

  // Add Product Dialog state
  const [addOpen, setAddOpen] = React.useState(false)
  const [newName, setNewName] = React.useState('')
  const [newCategory, setNewCategory] = React.useState<PortfolioCategory>('Phyto & Specialty APIs')
  const [newGrade, setNewGrade] = React.useState('IP / BP / EP / USP')
  const [newAliasesText, setNewAliasesText] = React.useState('')
  const [savingProduct, setSavingProduct] = React.useState(false)

  const products = data?.products ?? []
  const crossSell = data?.crossSell ?? []

  // Compute top-level KPI aggregates
  const kpis = React.useMemo(() => {
    let activeProducts = 0
    let marketQtyKg = 0
    let sarvQtyKg = 0
    let marketInr = 0
    let marketUsd = 0

    for (const p of products) {
      if (p.totalRows > 0) activeProducts++
      marketQtyKg += p.marketQtyKg
      sarvQtyKg += p.sarvQtyKg
      marketInr += Number(p.marketInr || 0)
      marketUsd += Number(p.marketUsd || 0)
    }

    const sarvSharePct = marketQtyKg > 0 ? (sarvQtyKg / marketQtyKg) * 100 : 0
    const highValueLeads = crossSell.filter((c) => c.missingProducts.length > 0).length

    return {
      activeProducts,
      totalProducts: products.length,
      marketQtyKg,
      sarvQtyKg,
      sarvSharePct,
      marketInr,
      marketUsd,
      highValueLeads,
    }
  }, [products, crossSell])

  // Filtered Catalog products
  const filteredProducts = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return products.filter((item) => {
      if (selectedCategory !== 'All' && item.product.category !== selectedCategory) return false
      if (activeOnly && item.totalRows === 0) return false
      if (q) {
        const hay = [
          item.product.name,
          item.product.category,
          item.product.grade,
          ...item.product.aliases,
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [products, selectedCategory, activeOnly, searchTerm])

  // Filtered Cross-sell opportunities
  const filteredCrossSell = React.useMemo(() => {
    const q = csSearch.trim().toLowerCase()
    return crossSell.filter((opp) => {
      if (csMode === 'sarv' && !opp.buysFromSarv) return false
      if (csMode === 'competitor_only' && opp.buysFromSarv) return false
      if (csCategory !== 'All') {
        const matchesBought = opp.boughtProducts.some((p) => p.category === csCategory)
        const matchesMissing = opp.missingProducts.some((p) => p.category === csCategory)
        if (!matchesBought && !matchesMissing) return false
      }
      if (q) {
        const hay = [
          opp.buyer,
          opp.country,
          ...opp.boughtProducts.map((p) => p.productName),
          ...opp.missingProducts.map((p) => p.productName),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [crossSell, csCategory, csMode, csSearch])

  const openAliasEditor = (product: PortfolioProduct) => {
    setEditingProduct(product)
    setAliasDraft([...product.aliases])
    setNewAliasInput('')
  }

  const handleAddAlias = () => {
    const trimmed = newAliasInput.trim()
    if (!trimmed) return
    if (!aliasDraft.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setAliasDraft((prev) => [...prev, trimmed])
    }
    setNewAliasInput('')
  }

  const handleSaveAliases = async () => {
    if (!editingProduct) return
    setSavingAliases(true)
    try {
      await updateProductAliases(editingProduct.id, aliasDraft)
      toast.success(`Updated aliases for ${editingProduct.name}`)
      setEditingProduct(null)
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save aliases')
    } finally {
      setSavingAliases(false)
    }
  }

  const handleAddCustomProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = newName.trim()
    if (!trimmedName) return
    const aliases = newAliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (aliases.length === 0) aliases.push(trimmedName)

    const product: PortfolioProduct = {
      id: `custom-${Date.now()}-${trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: trimmedName,
      category: newCategory,
      grade: newGrade.trim() || 'API',
      aliases,
    }

    setSavingProduct(true)
    try {
      await addPortfolioProduct(product)
      toast.success(`Added "${trimmedName}" to Portfolio Catalog`)
      setNewName('')
      setNewAliasesText('')
      setAddOpen(false)
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add product')
    } finally {
      setSavingProduct(false)
    }
  }

  const handleResetCatalog = async () => {
    try {
      await resetPortfolioCatalog()
      toast.success('Reset Portfolio Catalog to Sarv Biolabs 33-product defaults')
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset catalog')
    }
  }

  const handleDrillProduct = (item: PortfolioProductMetrics) => {
    const primaryAlias = item.product.aliases[0] || item.product.name
    setQuery({
      q: primaryAlias,
      countryFilter: null,
      buyerFilter: null,
      supplierFilter: null,
    })
    setView('directory')
  }

  const handleInspectBuyer = (opp: CrossSellOpportunity) => {
    setQuery({
      buyerFilter: opp.buyer,
      countryFilter: opp.country || null,
      supplierFilter: null,
    })
    setView('explorer')
  }

  if (error) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
        Portfolio query failed: {error}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header + KPI Summary Cards */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-ink">
            Sarv Biolabs Portfolio Hub
          </h1>
          <p className="text-xs text-ink-muted">
            33-product API &amp; intermediate catalog intelligence, market share, and 1-click
            cross-sell leads.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Product
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleResetCatalog()}
            title="Reset custom products and aliases to Sarv Biolabs defaults"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Catalog
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Active Portfolio Products"
          value={`${kpis.activeProducts} / ${kpis.totalProducts || 33}`}
          sub="Matched in current scope"
          loading={loading && !data}
        />
        <KpiCard
          label="Total Market Qty"
          value={fmt.formatQtyKgCompact(kpis.marketQtyKg)}
          exactTitle={fmt.formatQtyKg(kpis.marketQtyKg)}
          sub="Portfolio molecules combined"
          highlight
          loading={loading && !data}
        />
        <KpiCard
          label="Sarv Biolabs Qty & Share"
          value={fmt.formatQtyKgCompact(kpis.sarvQtyKg)}
          exactTitle={fmt.formatQtyKg(kpis.sarvQtyKg)}
          sub={`${kpis.sarvSharePct.toFixed(1)}% market share`}
          loading={loading && !data}
        />
        <KpiCard
          label={`Market Value (${currencyMode})`}
          value={
            currencyMode === 'USD'
              ? fmt.formatUsd(kpis.marketUsd, true)
              : fmt.formatInr(kpis.marketInr, true)
          }
          sub={
            currencyMode === 'USD'
              ? fmt.formatInr(kpis.marketInr, true)
              : fmt.formatUsd(kpis.marketUsd, true)
          }
          loading={loading && !data}
        />
        <KpiCard
          label="High-Value Cross-Sell Leads"
          value={fmt.formatInt(kpis.highValueLeads)}
          sub="Buyers with portfolio gaps"
          loading={loading && !data}
        />
      </div>

      {/* Main Tabs: Catalog & Cross-Sell Matrix */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'catalog' | 'cross-sell')}
        className="flex flex-col gap-4"
      >
        <TabsList className="w-full justify-start sm:w-fit">
          <TabsTrigger value="catalog" className="gap-1.5 text-xs">
            <Briefcase className="h-3.5 w-3.5" />
            Portfolio Catalog ({kpis.totalProducts || 33} Products)
          </TabsTrigger>
          <TabsTrigger value="cross-sell" className="gap-1.5 text-xs">
            <Target className="h-3.5 w-3.5" />
            1-Click Cross-Sell Matrix ({fmt.formatInt(crossSell.length)})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PORTFOLIO CATALOG */}
        <TabsContent value="catalog" className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
            <div className="flex flex-col gap-3">
              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat
                  return (
                    <Button
                      key={cat}
                      variant={active ? 'default' : 'outline'}
                      size="xs"
                      onClick={() => setSelectedCategory(cat)}
                      className="text-[11px]"
                    >
                      {cat}
                    </Button>
                  )
                })}
              </div>

              {/* Search + Active Only Toggle */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-md">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <Input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter by product name, grade, or alias..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <Switch
                    size="sm"
                    checked={activeOnly}
                    onCheckedChange={setActiveOnly}
                    aria-label="Active in Dataset Only"
                  />
                  <span>Active in Dataset Only</span>
                </label>
              </div>
            </div>
          </div>

          {loading && !data ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-52 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-5 w-5" />}
              title="No matching portfolio products"
              description="Try clearing the search query, switching category, or disabling Active in Dataset Only."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((item) => {
                const share = item.sarvSharePct ?? 0
                const isActive = item.totalRows > 0
                return (
                  <Card
                    key={item.product.id}
                    className={cn(
                      'flex flex-col justify-between gap-3 py-4 atlas-transition',
                      !isActive && 'opacity-75',
                    )}
                  >
                    <CardHeader className="gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-sm font-semibold leading-snug text-ink">
                          {item.product.name}
                        </CardTitle>
                        <div className="flex shrink-0 flex-wrap items-center gap-1">
                          {item.product.isPipeline && (
                            <Badge variant="secondary" className="bg-warning-soft text-warning">
                              <Sparkles className="h-3 w-3" />
                              Pipeline
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            {item.product.grade}
                          </Badge>
                        </div>
                      </div>
                      <CardDescription className="text-[11px]">
                        {item.product.category}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-3 text-xs">
                      {/* Market Qty & Sarv Share */}
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-surface-subtle/50 p-2.5">
                        <div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                            Market Qty
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                            {fmt.formatQtyKg(item.marketQtyKg)}
                          </div>
                          <div className="text-[10px] text-ink-muted tabular-nums">
                            {currencyMode === 'USD'
                              ? fmt.formatUsd(item.marketUsd, true)
                              : fmt.formatInr(item.marketInr, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                            Sarv Biolabs
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-brand-text tabular-nums">
                            {fmt.formatQtyKg(item.sarvQtyKg)}
                          </div>
                          <div className="text-[10px] text-ink-muted tabular-nums">
                            {item.sarvSharePct != null ? `${share.toFixed(1)}% share` : '0.0% share'}
                          </div>
                        </div>
                      </div>

                      {/* Share Progress Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-ink-muted">Sarv Market Share</span>
                          <span className="font-medium text-ink tabular-nums">
                            {share.toFixed(1)}%
                          </span>
                        </div>
                        <Progress value={Math.min(100, Math.max(0, share))} />
                      </div>

                      {/* Outlier-Protected Avg Rate */}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-ink-muted">Avg Rate (outlier-safe)</span>
                        <span className="text-right font-medium text-ink tabular-nums">
                          {item.avgRateInr != null ? fmt.formatRateInr(item.avgRateInr) : '—'}
                          {item.avgRateUsd != null && (
                            <span className="ml-1 text-ink-muted">
                              ({fmt.formatRateUsd(item.avgRateUsd)})
                            </span>
                          )}
                        </span>
                      </div>

                      {/* Buyers / Competitors / Countries */}
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-muted tabular-nums">
                        <span>
                          {fmt.formatInt(item.distinctBuyers)} buyers ·{' '}
                          {fmt.formatInt(item.distinctExporters)} exporters
                        </span>
                        <span>{fmt.formatInt(item.distinctCountries)} countries</span>
                      </div>

                      {item.topCountries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {item.topCountries.slice(0, 4).map((c) => (
                            <Badge
                              key={c.name}
                              variant="secondary"
                              className="gap-1 px-1.5 text-[10px]"
                            >
                              <CountryFlag country={c.name} className="h-2.5 w-3.5" />
                              <span className="max-w-[90px] truncate">{c.name}</span>
                            </Badge>
                          ))}
                        </div>
                      )}

                      {/* Actions */}
                      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => openAliasEditor(item.product)}
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Aliases ({item.product.aliases.length})
                        </Button>
                        <Button
                          variant="default"
                          size="xs"
                          onClick={() => handleDrillProduct(item)}
                        >
                          Drill into Directory
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: 1-CLICK CROSS-SELL MATRIX */}
        <TabsContent value="cross-sell" className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <Button
                      key={cat}
                      variant={csCategory === cat ? 'default' : 'outline'}
                      size="xs"
                      onClick={() => setCsCategory(cat)}
                      className="text-[11px]"
                    >
                      {cat}
                    </Button>
                  ))}
                </div>

                <div className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5">
                  {(
                    [
                      { id: 'all', label: 'All Leads' },
                      { id: 'sarv', label: 'Already Buying from Sarv' },
                      { id: 'competitor_only', label: 'Competitor-Only Buyers' },
                    ] as { id: CrossSellFilter; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCsMode(opt.id)}
                      className={cn(
                        'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium atlas-transition',
                        csMode === opt.id
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <Input
                  type="search"
                  value={csSearch}
                  onChange={(e) => setCsSearch(e.target.value)}
                  placeholder="Search buyer name, country, or product..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>
          </div>

          <Card className="overflow-hidden py-0">
            {loading && !data ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : filteredCrossSell.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Target className="h-5 w-5" />}
                  title="No cross-sell leads match current filters"
                  description="Try switching between Sarv buyers and competitor-only buyers or clearing your search."
                />
              </div>
            ) : (
              <Table className="min-w-[920px] text-xs">
                <TableHeader className="bg-surface-subtle/80">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Buyer
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Country
                    </TableHead>
                    <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Volume &amp; Value
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Products Already Buying
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Missing Sarv Portfolio Products
                    </TableHead>
                    <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCrossSell.slice(0, 100).map((opp) => (
                    <TableRow key={`${opp.buyer}-${opp.country}`}>
                      <TableCell className="max-w-[220px] whitespace-normal px-3.5 font-medium text-ink">
                        <div className="truncate font-semibold" title={opp.buyer}>
                          {opp.buyer}
                        </div>
                        {opp.buysFromSarv && (
                          <Badge
                            variant="secondary"
                            className="mt-1 bg-success-soft text-[10px] text-success"
                          >
                            Existing Sarv Customer
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="px-3.5">
                        <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                          <CountryFlag country={opp.country} />
                          <span className="max-w-[120px] truncate">{opp.country || '—'}</span>
                        </span>
                      </TableCell>
                      <TableCell className="px-3.5 text-right tabular-nums">
                        <div className="font-semibold text-ink">
                          {fmt.formatQtyKg(opp.totalQtyKg)}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {currencyMode === 'USD'
                            ? fmt.formatUsd(opp.totalUsd, true)
                            : fmt.formatInr(opp.totalInr, true)}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[240px] whitespace-normal px-3.5">
                        <div className="flex flex-wrap gap-1">
                          {opp.boughtProducts.slice(0, 4).map((bp) => (
                            <Badge
                              key={bp.productId}
                              variant="secondary"
                              className={cn(
                                'text-[10px]',
                                bp.fromSarv
                                  ? 'bg-success-soft text-success'
                                  : 'bg-muted text-ink-secondary',
                              )}
                              title={`${bp.productName} (${fmt.formatQtyKg(bp.qtyKg)}) • ${bp.fromSarv ? 'Bought from Sarv' : 'Competitor supplied'}`}
                            >
                              {bp.productName}
                            </Badge>
                          ))}
                          {opp.boughtProducts.length > 4 && (
                            <span className="text-[10px] text-ink-muted">
                              +{opp.boughtProducts.length - 4}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[260px] whitespace-normal px-3.5">
                        <div className="flex flex-wrap gap-1">
                          {opp.missingProducts.slice(0, 4).map((mp) => (
                            <button
                              key={mp.productId}
                              type="button"
                              onClick={() => {
                                setQuery({
                                  q: mp.productName,
                                  countryFilter: opp.country || null,
                                  buyerFilter: null,
                                  supplierFilter: null,
                                })
                                setView('directory')
                              }}
                              title={`Inspect ${mp.productName} demand in ${opp.country}`}
                              className="cursor-pointer"
                            >
                              <Badge
                                variant="secondary"
                                className="border border-warning/30 bg-warning-soft text-[10px] text-warning hover:bg-warning/20"
                              >
                                + {mp.productName}
                              </Badge>
                            </button>
                          ))}
                          {opp.missingProducts.length > 4 && (
                            <span className="text-[10px] text-ink-muted">
                              +{opp.missingProducts.length - 4} more
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3.5 text-right">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleInspectBuyer(opp)}
                        >
                          <ExternalLink className="h-3 w-3" />
                          View Shipments
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Aliases Dialog */}
      <Dialog
        open={Boolean(editingProduct)}
        onOpenChange={(open) => {
          if (!open) setEditingProduct(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Search Aliases</DialogTitle>
            <DialogDescription>
              {editingProduct
                ? `Configure matching aliases for ${editingProduct.name}. Saved locally encrypted.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="flex items-center gap-2">
              <Input
                value={newAliasInput}
                onChange={(e) => setNewAliasInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddAlias()
                  }
                }}
                placeholder="Add alias (e.g. molecule spelling or CAS)..."
                className="h-8 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={handleAddAlias}>
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-surface-subtle/40 p-3">
              {aliasDraft.length === 0 ? (
                <span className="text-xs text-ink-muted">No aliases configured.</span>
              ) : (
                aliasDraft.map((alias) => (
                  <Badge key={alias} variant="secondary" className="gap-1 pr-1 text-xs">
                    <span>{alias}</span>
                    <button
                      type="button"
                      onClick={() => setAliasDraft((prev) => prev.filter((a) => a !== alias))}
                      aria-label={`Remove alias ${alias}`}
                      className="cursor-pointer rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setEditingProduct(null)}>
              Cancel
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={savingAliases || aliasDraft.length === 0}
              onClick={() => void handleSaveAliases()}
            >
              {savingAliases ? 'Saving...' : 'Save Aliases'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Custom Product Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Portfolio Product</DialogTitle>
            <DialogDescription>
              Track a custom API or intermediate alongside the Sarv Biolabs 33-product catalog.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddCustomProduct} className="space-y-3 py-1">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-secondary">Product Name</label>
              <Input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Paclitaxel Semi-Synthetic"
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-secondary">Category</label>
                <Select
                  value={newCategory}
                  onValueChange={(v) => {
                    if (v) setNewCategory(v as PortfolioCategory)
                  }}
                >
                  <SelectTrigger size="sm" className="w-full text-xs">
                    <SelectValue>{newCategory}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.filter((c): c is PortfolioCategory => c !== 'All').map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-secondary">Grade</label>
                <Input
                  value={newGrade}
                  onChange={(e) => setNewGrade(e.target.value)}
                  placeholder="IP / BP / EP / USP"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-secondary">
                Search Aliases (comma-separated)
              </label>
              <Input
                value={newAliasesText}
                onChange={(e) => setNewAliasesText(e.target.value)}
                placeholder="e.g. paclitaxel, taxol, 33069-62-4"
                className="h-8 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="default"
                size="sm"
                disabled={savingProduct || !newName.trim()}
              >
                {savingProduct ? 'Adding...' : 'Add Product'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function KpiCard({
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
    <Card
      className={cn(
        'min-w-0 gap-1 px-3.5 py-3',
        highlight && 'border-brand/35 bg-brand-soft/30 ring-brand/25',
      )}
    >
      <div className="truncate text-[11px] font-medium text-ink-muted">{label}</div>
      {loading ? (
        <Skeleton className="mt-1 h-6 w-24" />
      ) : (
        <div
          title={exactTitle ?? value}
          className="text-base font-semibold tracking-tight text-ink tabular-nums sm:text-lg"
        >
          {value}
        </div>
      )}
      {sub && !loading && (
        <div className="truncate text-[11px] text-ink-muted tabular-nums">{sub}</div>
      )}
    </Card>
  )
}
