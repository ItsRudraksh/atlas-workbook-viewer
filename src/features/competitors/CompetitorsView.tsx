import * as React from 'react'
import type { EChartsCoreOption } from 'echarts'
import { ArrowRight, Check, Globe2, Swords } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useCompetitorsQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import { EChartsCanvas, getChartPalette, useResolvedDark } from '@/components/charts/EChartsCanvas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { EmptyState } from '@/components/ui/EmptyState'

const DEFAULT_COMPETITOR_PRESETS = [
  'SARV BIOLABS PRIVATE LIMITED',
  'INDIA GLYCOLS LIMITED (ENATURE)',
  'SUMAR BIOTECH LLP',
  'HETERO GROUP',
  'MSN GROUP',
  'OMNIGEN',
]

const MOLECULE_QUICK_FILTERS = [
  { label: 'All Products', q: '' },
  { label: 'Thiocolchicoside', q: 'Thiocolchicoside' },
  { label: 'Colchicine', q: 'Colchicine' },
  { label: 'Hyoscine', q: 'Hyoscine' },
  { label: 'Paclitaxel', q: 'Paclitaxel' },
  { label: 'Micafungin', q: 'Micafungin' },
]

export function CompetitorsView() {
  const { data, loading, error } = useCompetitorsQuery()
  const selectedCompetitors = useAtlasStore((s) => s.selectedCompetitors)
  const setSelectedCompetitors = useAtlasStore((s) => s.setSelectedCompetitors)
  const query = useAtlasStore((s) => s.query)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const setView = useAtlasStore((s) => s.setView)
  const currencyMode = useAtlasStore((s) => s.currencyMode)

  const isDark = useResolvedDark()
  const palette = React.useMemo(() => getChartPalette(isDark), [isDark])
  const fmt = useFormatters()

  const toggleCompetitor = (name: string) => {
    const exists = selectedCompetitors.includes(name)
    if (exists) {
      if (selectedCompetitors.length <= 1) return // Keep at least 1 selected
      setSelectedCompetitors(selectedCompetitors.filter((c) => c !== name))
    } else {
      setSelectedCompetitors([...selectedCompetitors, name])
    }
  }

  // Trade Flow Sankey Chart: Exporter -> Partner Country weighted by kg
  const sankeyOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.flowLinks.length === 0 || data.flowNodes.length === 0) return null

    const colors = [
      palette.primary,
      palette.secondary,
      palette.tertiary,
      palette.quaternary,
      palette.slate,
    ]

    return {
      tooltip: {
        trigger: 'item',
        triggerOn: 'mousemove',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as {
            dataType?: string
            name?: string
            value?: number
            data?: { source?: string; target?: string; value?: number; totalInr?: number }
          }
          if (p.dataType === 'edge' && p.data) {
            return `<strong>${p.data.source}</strong> → <strong>${p.data.target}</strong><br/>Qty: ${fmt.formatQtyKg(p.data.value)}<br/>INR: ${fmt.formatInr(p.data.totalInr, true)}`
          }
          return `<strong>${p.name ?? ''}</strong><br/>Qty: ${fmt.formatQtyKg(p.value)}`
        },
      },
      series: [
        {
          type: 'sankey',
          left: 12,
          right: 110,
          top: 12,
          bottom: 12,
          nodeWidth: 14,
          nodeGap: 10,
          emphasis: { focus: 'adjacency' },
          lineStyle: { color: 'gradient', curveness: 0.45, opacity: 0.45 },
          label: {
            color: palette.text,
            fontSize: 11,
            overflow: 'truncate',
            width: 120,
          },
          data: data.flowNodes.map((node, idx) => ({
            name: node.name,
            depth: node.depth,
            itemStyle: {
              color:
                node.name.toUpperCase().includes('SARV')
                  ? palette.primary
                  : colors[(idx + 1) % colors.length],
            },
          })),
          links: data.flowLinks
            .filter((l) => l.value > 0)
            .map((l) => ({
              source: l.source,
              target: l.target,
              value: Number(l.value.toFixed(2)),
              totalInr: l.totalInr,
            })),
        },
      ],
    }
  }, [data, palette, fmt])

  // Head-to-Head Quantity & Avg Rate Bar Chart
  const barOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.competitors.length === 0) return null
    const items = data.competitors
    const names = items.map((c) => c.canonicalName)
    const qtyData = items.map((c) => ({
      value: Number(c.totalQtyKg.toFixed(2)),
      itemStyle: {
        color: c.isSarv ? palette.primary : palette.secondary,
        borderRadius: [4, 4, 0, 0],
      },
    }))
    const rateData = items.map((c) => {
      const rate = currencyMode === 'USD' ? c.avgRateUsd : c.avgRateInr
      return rate != null ? Number(rate.toFixed(2)) : 0
    })

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: palette.muted, fontSize: 11 },
      },
      grid: { left: 52, right: 56, top: 34, bottom: 44, containLabel: true },
      xAxis: {
        type: 'category',
        data: names,
        axisLine: { lineStyle: { color: palette.grid } },
        axisLabel: {
          color: palette.text,
          fontSize: 10,
          interval: 0,
          width: 90,
          overflow: 'truncate',
        },
      },
      yAxis: [
        {
          type: 'value',
          name: 'Qty (kg)',
          nameTextStyle: { color: palette.muted, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.grid } },
          axisLabel: { color: palette.muted, fontSize: 11 },
        },
        {
          type: 'value',
          name: `Avg ${currencyMode}/kg`,
          nameTextStyle: { color: palette.muted, fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: palette.muted, fontSize: 11 },
        },
      ],
      series: [
        {
          name: 'Quantity (kg)',
          type: 'bar',
          barMaxWidth: 32,
          data: qtyData,
        },
        {
          name: `Avg Rate (${currencyMode}/kg)`,
          type: 'line',
          yAxisIndex: 1,
          symbolSize: 8,
          lineStyle: { width: 2, color: palette.tertiary },
          itemStyle: { color: palette.tertiary },
          data: rateData,
        },
      ],
    }
  }, [data, currencyMode, palette])

  const handleInspectCountryGap = (country: string) => {
    setQuery({
      countryFilter: country,
      buyerFilter: null,
      supplierFilter: null,
    })
    setView('directory')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div>
        <h1 className="text-base font-semibold tracking-tight text-ink">
          Head-to-Head Competitor Benchmarking
        </h1>
        <p className="text-xs text-ink-muted">
          Compare Sarv Biolabs against key Indian API exporters by volume (kg), outlier-safe unit
          pricing, destination flows, and country white-space.
        </p>
      </div>

      {/* Competitor Selector Bar + Molecule Quick-Filter Pills */}
      <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4">
        <div className="flex flex-col gap-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Selected Exporters
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {DEFAULT_COMPETITOR_PRESETS.map((name) => {
                const active = selectedCompetitors.includes(name)
                const isSarv = name.includes('SARV')
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleCompetitor(name)}
                    className="cursor-pointer"
                  >
                    <Badge
                      variant={active ? 'default' : 'outline'}
                      className={cn(
                        'h-6 gap-1 px-2.5 text-[11px] atlas-transition',
                        active && isSarv && 'bg-brand text-brand-foreground',
                        !active && 'text-ink-secondary hover:bg-muted',
                      )}
                    >
                      {active && <Check className="h-3 w-3" />}
                      <span>{name}</span>
                    </Badge>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
            <span className="mr-1 text-[11px] font-medium text-ink-muted">Molecule focus:</span>
            {MOLECULE_QUICK_FILTERS.map((mol) => {
              const active =
                mol.q === ''
                  ? !query.q.trim()
                  : query.q.trim().toLowerCase() === mol.q.toLowerCase()
              return (
                <Button
                  key={mol.label}
                  variant={active ? 'default' : 'outline'}
                  size="xs"
                  onClick={() => setQuery({ q: mol.q })}
                  className="text-[11px]"
                >
                  {mol.label}
                </Button>
              )
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          Competitor benchmark error: {error}
        </div>
      )}

      {/* Head-to-Head Comparison Table */}
      <Card className="overflow-hidden py-0">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-sm">Exporter Head-to-Head Comparison</CardTitle>
          <CardDescription className="text-xs">
            Quantity-first (kg) ranking with outlier-protected weighted average pricing
          </CardDescription>
        </CardHeader>

        {loading && !data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !data || data.competitors.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Swords className="h-5 w-5" />}
              title="No matching competitor shipments"
              description="Try selecting All Products or toggling additional exporters above."
            />
          </div>
        ) : (
          <Table className="min-w-[980px] text-xs">
            <TableHeader className="bg-surface-subtle/80">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Exporter
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Qty (kg)
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Shipments
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Bills
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Total INR
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Total USD
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Avg Rate (INR / USD)
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Countries / Buyers
                </TableHead>
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Top Products
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.competitors.map((comp) => (
                <TableRow
                  key={comp.id}
                  className={cn(
                    comp.isSarv && 'bg-brand-soft/30 hover:bg-brand-soft/45',
                  )}
                >
                  <TableCell className="max-w-[230px] whitespace-normal px-3.5 font-semibold text-ink">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{comp.canonicalName}</span>
                      {comp.isSarv && (
                        <Badge
                          variant="secondary"
                          className="bg-brand-soft text-[10px] font-semibold text-brand-text"
                        >
                          Sarv
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-3.5 text-right font-semibold tabular-nums text-ink">
                    {fmt.formatQtyKg(comp.totalQtyKg)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(comp.rows)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(comp.distinctBills)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right font-medium tabular-nums text-ink">
                    {fmt.formatInr(comp.totalInr, true)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatUsd(comp.totalUsd, true)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums">
                    <div className="font-medium text-ink">
                      {comp.avgRateInr != null ? fmt.formatRateInr(comp.avgRateInr) : '—'}
                    </div>
                    <div className="text-[10px] text-ink-muted">
                      {comp.avgRateUsd != null ? fmt.formatRateUsd(comp.avgRateUsd) : '—'}
                      {comp.minRateUsd != null && comp.maxRateUsd != null && (
                        <span>
                          {' '}
                          ({fmt.formatRateUsd(comp.minRateUsd)}–{fmt.formatRateUsd(comp.maxRateUsd)})
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(comp.countries.length)} / {fmt.formatInt(comp.buyers.length)}
                  </TableCell>
                  <TableCell className="max-w-[240px] whitespace-normal px-3.5">
                    <div className="flex flex-wrap gap-1">
                      {comp.topProducts.slice(0, 3).map((tp, idx) => (
                        <Badge
                          key={`${comp.id}-tp-${idx}`}
                          variant="outline"
                          className="max-w-[150px] truncate text-[10px]"
                          title={`${tp.product} (${fmt.formatQtyKg(tp.qtyKg)})`}
                        >
                          {tp.product}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* 2 Responsive ECharts 6 Visualizations */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Trade Flow Sankey — Exporter → Destination</CardTitle>
            <CardDescription className="text-xs">
              Export volume flows (weighted by normalized kg) comparing Sarv Biolabs vs competitors
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sankeyOption ? (
              <EChartsCanvas option={sankeyOption} height={320} />
            ) : (
              <div className="flex h-[320px] items-center justify-center text-xs text-ink-muted">
                No destination flow links available for the selected filters.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Quantity &amp; Avg Rate Head-to-Head</CardTitle>
            <CardDescription className="text-xs">
              Side-by-side normalized kg volume (bars) and outlier-protected avg {currencyMode}/kg
              (line)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {barOption ? (
              <EChartsCanvas option={barOption} height={320} />
            ) : (
              <div className="flex h-[320px] items-center justify-center text-xs text-ink-muted">
                No competitor data available to chart.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Country White-Space / Gap Analysis Card */}
      <Card className="overflow-hidden py-0">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Globe2 className="h-4 w-4 shrink-0 text-brand-text" />
            Country White-Space / Gap Analysis
          </CardTitle>
          <CardDescription className="text-xs">
            Markets where competitors actively export while Sarv Biolabs currently has 0 shipments
          </CardDescription>
        </CardHeader>

        {loading && !data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !data || data.countryGaps.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Globe2 className="h-5 w-5" />}
              title="No unserved country gaps detected"
              description="Sarv Biolabs already ships to all active destinations in this scope, or no competitor shipments match."
            />
          </div>
        ) : (
          <Table className="min-w-[680px] text-xs">
            <TableHeader className="bg-surface-subtle/80">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Country
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Competitor Volume (kg)
                </TableHead>
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Leading Competitor
                </TableHead>
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Top Product
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.countryGaps.map((gap) => (
                <TableRow key={gap.country}>
                  <TableCell className="px-3.5 font-medium text-ink">
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag country={gap.country} />
                      <span>{gap.country}</span>
                    </span>
                  </TableCell>
                  <TableCell className="px-3.5 text-right font-semibold tabular-nums text-ink">
                    {fmt.formatQtyKg(gap.competitorQtyKg)}
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate px-3.5 text-ink-secondary">
                    {gap.topCompetitor || '—'}
                  </TableCell>
                  <TableCell className="max-w-[240px] truncate px-3.5 text-ink-secondary">
                    {gap.topProduct || '—'}
                  </TableCell>
                  <TableCell className="px-3.5 text-right">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => handleInspectCountryGap(gap.country)}
                    >
                      Inspect Country
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}
