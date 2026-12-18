import * as React from 'react'
import type { EChartsCoreOption } from 'echarts'
import { BarChart3, TrendingDown, TrendingUp } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { getFeatureFlags } from '@/lib/featureTier'
import { useOverviewQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import type { TimeGrain } from '@/types/atlas'
import { EChartsCanvas, getChartPalette, useResolvedDark } from '@/components/charts/EChartsCanvas'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/EmptyState'

const TIME_GRAINS: { value: TimeGrain; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
  { value: 'fy', label: 'Indian FY' },
]

export function OverviewView() {
  const overviewGrain = useAtlasStore((s) => s.overviewGrain)
  const setOverviewGrain = useAtlasStore((s) => s.setOverviewGrain)
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const setView = useAtlasStore((s) => s.setView)

  const { data, loading, error } = useOverviewQuery(overviewGrain)
  const isDark = useResolvedDark()
  const fmt = useFormatters()
  const palette = React.useMemo(() => getChartPalette(isDark), [isDark])

  const [countriesLogScale, setCountriesLogScale] = React.useState(false)
  const [partiesLogScale, setPartiesLogScale] = React.useState(false)

  // Period-over-Period deltas from the latest 2 timeline buckets
  const periodDeltas = React.useMemo(() => {
    if (!data || data.timeline.length < 2) return null
    const latest = data.timeline[data.timeline.length - 1]
    const prev = data.timeline[data.timeline.length - 2]

    let deltaKg = latest.deltaPctKg ?? null
    if (deltaKg === null && prev.totalKg > 0) {
      deltaKg = ((latest.totalKg - prev.totalKg) / prev.totalKg) * 100
    }

    let deltaInr = latest.deltaPctInr ?? null
    if (deltaInr === null) {
      const latestInr = Number(latest.totalInr || 0)
      const prevInr = Number(prev.totalInr || 0)
      if (prevInr > 0) {
        deltaInr = ((latestInr - prevInr) / prevInr) * 100
      }
    }

    return {
      latestLabel: latest.label || latest.period,
      prevLabel: prev.label || prev.period,
      deltaKg,
      deltaInr,
    }
  }, [data])

  const timelineOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.timeline.length === 0) return null
    const labels = data.timeline.map((b) => b.label || b.period)
    const kgSeries = data.timeline.map((b) => Number(b.totalKg.toFixed(2)))
    const valSeries = data.timeline.map((b) =>
      Number((currencyMode === 'INR' ? b.totalInr : b.totalUsd) || 0),
    )

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: palette.muted, fontSize: 11 },
      },
      grid: { left: 56, right: 56, top: 34, bottom: 28, containLabel: true },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: palette.grid } },
        axisLabel: { color: palette.muted, fontSize: 11 },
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
          name: currencyMode,
          nameTextStyle: { color: palette.muted, fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: palette.muted, fontSize: 11 },
        },
      ],
      series: [
        {
          name: 'Quantity (kg)',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: palette.primary, borderRadius: [4, 4, 0, 0] },
          data: kgSeries,
        },
        {
          name: `Value (${currencyMode})`,
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 6,
          lineStyle: { width: 2, color: palette.secondary },
          itemStyle: { color: palette.secondary },
          data: valSeries,
        },
      ],
    }
  }, [data, currencyMode, palette])

  const countriesOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.topCountries.length === 0) return null
    const items = [...data.topCountries].slice(0, 10).reverse()
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
      },
      grid: { left: 8, right: 20, top: 10, bottom: 16, containLabel: true },
      xAxis: {
        type: countriesLogScale ? 'log' : 'value',
        splitLine: { lineStyle: { color: palette.grid } },
        axisLabel: { color: palette.muted, fontSize: 11 },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.name),
        axisLine: { lineStyle: { color: palette.grid } },
        axisLabel: { color: palette.text, fontSize: 11, width: 120, overflow: 'truncate' },
      },
      series: [
        {
          name: currencyMode === 'INR' ? 'INR Value' : 'USD Value',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: palette.primary, borderRadius: [0, 4, 4, 0] },
          data: items.map((i) => {
            const raw = currencyMode === 'INR' ? i.totalInr : i.totalUsd
            return countriesLogScale ? (raw > 0 ? raw : null) : raw
          }),
        },
      ],
    }
  }, [data, currencyMode, palette, countriesLogScale])

  const partiesOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.topIndianParties.length === 0) return null
    const items = [...data.topIndianParties].slice(0, 10).reverse()
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
      },
      grid: { left: 8, right: 20, top: 10, bottom: 16, containLabel: true },
      xAxis: {
        type: partiesLogScale ? 'log' : 'value',
        splitLine: { lineStyle: { color: palette.grid } },
        axisLabel: { color: palette.muted, fontSize: 11 },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.name),
        axisLine: { lineStyle: { color: palette.grid } },
        axisLabel: { color: palette.text, fontSize: 11, width: 150, overflow: 'truncate' },
      },
      series: [
        {
          name: 'Quantity (kg)',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: palette.secondary, borderRadius: [0, 4, 4, 0] },
          data: items.map((i) => {
            const val = Number(i.totalKg.toFixed(2))
            return partiesLogScale ? (val > 0 ? val : null) : val
          }),
        },
      ],
    }
  }, [data, palette, partiesLogScale])

  const materialOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.byMaterialClass.length === 0) return null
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
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.text, fontSize: 12 },
      },
      legend: {
        bottom: 0,
        textStyle: { color: palette.muted, fontSize: 11 },
      },
      series: [
        {
          name: 'Material Class (kg)',
          type: 'pie',
          radius: ['46%', '72%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 4, borderColor: palette.tooltipBg, borderWidth: 2 },
          label: { show: false },
          data: data.byMaterialClass.map((m, idx) => ({
            name: m.name,
            value: Number(m.totalKg.toFixed(2)),
            itemStyle: { color: colors[idx % colors.length] },
          })),
        },
      ],
    }
  }, [data, palette])

  if (error) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
        Overview query error: {error}
      </div>
    )
  }

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-80 w-full rounded-xl" />
        ))}
      </div>
    )
  }

  if (!data || data.stats.totalRows === 0) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" />}
        title="No data to visualize"
        description="Adjust your active filters or enable sheets in the Library to render overview charts."
      />
    )
  }

  const stats = data.stats

  return (
    <div className="flex flex-col gap-4">
      {/* Executive KPI Cards — Compact formatting with exact full values in tooltip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Total Quantity (kg)"
          value={fmt.formatQtyKgCompact(stats.totalKg)}
          exactTitle={fmt.formatQtyKg(stats.totalKg)}
          detail={`API ${fmt.formatQtyKgCompact(stats.apiKg)} · Interm. ${fmt.formatQtyKgCompact(stats.intermediateKg)}`}
        />
        <SummaryCard
          label={`Total Value (${currencyMode})`}
          value={
            currencyMode === 'INR'
              ? fmt.formatInr(stats.totalInr, true)
              : fmt.formatUsd(stats.totalUsd, true)
          }
          exactTitle={
            currencyMode === 'INR' ? fmt.formatInr(stats.totalInr) : fmt.formatUsd(stats.totalUsd)
          }
          detail={
            currencyMode === 'INR'
              ? fmt.formatUsd(stats.totalUsd, true)
              : fmt.formatInr(stats.totalInr, true)
          }
        />
        <SummaryCard
          label="Shipments & Bills"
          value={fmt.formatInt(stats.totalRows)}
          detail={`${fmt.formatInt(stats.distinctBills)} distinct ${fmt.pluralize(stats.distinctBills, 'shipping/entry bill')}`}
        />
        <SummaryCard
          label="Trade Network"
          value={`${fmt.formatInt(stats.distinctCountries)} ${fmt.pluralize(stats.distinctCountries, 'country', 'countries')}`}
          detail={`${fmt.formatInt(stats.distinctIndianParties)} Indian · ${fmt.formatInt(stats.distinctForeignParties)} Foreign`}
        />
      </div>

      {/* 4 Responsive ECharts 6 Panels */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="gap-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Period Trend — Quantity vs. Value</CardTitle>
                <CardDescription>
                  Dual-axis comparison of normalized kg volume (bars) and {currencyMode} value (line)
                </CardDescription>
              </div>
              {periodDeltas && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {periodDeltas.deltaKg !== null && (
                    <DeltaBadge label="Qty" pct={periodDeltas.deltaKg} />
                  )}
                  {periodDeltas.deltaInr !== null && (
                    <DeltaBadge label="INR" pct={periodDeltas.deltaInr} />
                  )}
                </div>
              )}
            </div>
            {flags.overviewAdvanced && (
              <div className="overflow-x-auto pt-1">
                <Tabs
                  value={overviewGrain}
                  onValueChange={(v) => setOverviewGrain(v as TimeGrain)}
                >
                  <TabsList>
                    {TIME_GRAINS.map((g) => (
                      <TabsTrigger key={g.value} value={g.value} className="px-2.5 text-xs">
                        {g.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
            )}
          </CardHeader>
          <CardContent>
            <EChartsCanvas option={timelineOption} height={290} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Top Partner Countries</CardTitle>
                <CardDescription>
                  Click any country bar to filter Directory &amp; Explorer
                </CardDescription>
              </div>
              {flags.overviewAdvanced && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
                  <span>Log scale</span>
                  <Switch
                    size="sm"
                    checked={countriesLogScale}
                    onCheckedChange={setCountriesLogScale}
                    aria-label="Toggle logarithmic scale for Top Partner Countries"
                  />
                </label>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <EChartsCanvas
              option={countriesOption}
              height={290}
              onChartClick={(params) => {
                if (params.name) {
                  setQuery({ countryFilter: params.name, buyerFilter: null, supplierFilter: null })
                  setView('directory')
                }
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Top Indian Exporters / Importers</CardTitle>
                <CardDescription>
                  Ranked by normalized kg volume — click any party to filter
                </CardDescription>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
                <span>Log scale</span>
                <Switch
                  size="sm"
                  checked={partiesLogScale}
                  onCheckedChange={setPartiesLogScale}
                  aria-label="Toggle logarithmic scale for Top Indian Exporters"
                />
              </label>
            </div>
          </CardHeader>
          <CardContent>
            <EChartsCanvas
              option={partiesOption}
              height={290}
              onChartClick={(params) => {
                if (params.name) {
                  setQuery({ supplierFilter: params.name })
                  setView('explorer')
                }
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Material Class &amp; Top Products</CardTitle>
            <CardDescription>
              Weight share by material classification and leading products
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <EChartsCanvas option={materialOption} height={260} />
            <div className="flex flex-col justify-center space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Leading Products
              </div>
              {data.topProducts.slice(0, 6).map((prod, idx) => (
                <button
                  key={`${prod.product}-${idx}`}
                  type="button"
                  onClick={() => {
                    setQuery({ q: prod.product })
                    setView('directory')
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface-subtle/50 px-2.5 py-1.5 text-left text-xs atlas-transition atlas-press hover:border-border-strong hover:bg-surface-subtle"
                >
                  <span className="truncate font-medium text-ink" title={prod.product}>
                    {prod.product}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[11px] text-ink-secondary tabular-nums"
                    title={fmt.formatQtyKg(prod.qtyKg)}
                  >
                    {fmt.formatQtyKgCompact(prod.qtyKg)}
                  </span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function DeltaBadge({ label, pct }: { label: string; pct: number }) {
  const positive = pct >= 0
  const formatted = `${positive ? '+' : ''}${pct.toFixed(1)}%`
  return (
    <Badge
      variant="secondary"
      className={
        positive
          ? 'bg-success-soft text-success tabular-nums'
          : 'bg-danger-soft text-danger tabular-nums'
      }
      title={`Period-over-Period ${label} change`}
    >
      {positive ? (
        <TrendingUp className="h-3 w-3 shrink-0" />
      ) : (
        <TrendingDown className="h-3 w-3 shrink-0" />
      )}
      {label} {formatted}
    </Badge>
  )
}

function SummaryCard({
  label,
  value,
  exactTitle,
  detail,
}: {
  label: string
  value: string
  exactTitle?: string
  detail: string
}) {
  return (
    <Card className="min-w-0 p-4">
      <div className="truncate text-xs font-medium text-ink-muted">{label}</div>
      <div
        title={exactTitle ?? value}
        className="mt-1 text-base font-semibold tracking-tight text-ink tabular-nums sm:text-lg"
      >
        {value}
      </div>
      <div className="mt-1 truncate text-[11px] text-ink-secondary tabular-nums">{detail}</div>
    </Card>
  )
}
