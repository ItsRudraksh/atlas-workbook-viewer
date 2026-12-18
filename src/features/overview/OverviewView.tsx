import * as React from 'react'
import type { EChartsCoreOption } from 'echarts'
import { BarChart3 } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useOverviewQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { EChartsCanvas, getChartPalette, useResolvedDark } from '@/components/charts/EChartsCanvas'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'

export function OverviewView() {
  const { data, loading, error } = useOverviewQuery()
  const currencyMode = useAtlasStore((s) => s.currencyMode)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const setView = useAtlasStore((s) => s.setView)
  const isDark = useResolvedDark()
  const fmt = useFormatters()
  const palette = React.useMemo(() => getChartPalette(isDark), [isDark])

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
        type: 'value',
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
          data: items.map((i) => (currencyMode === 'INR' ? i.totalInr : i.totalUsd)),
        },
      ],
    }
  }, [data, currencyMode, palette])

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
        type: 'value',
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
          data: items.map((i) => Number(i.totalKg.toFixed(2))),
        },
      ],
    }
  }, [data, palette])

  const materialOption = React.useMemo<EChartsCoreOption | null>(() => {
    if (!data || data.byMaterialClass.length === 0) return null
    const colors = [palette.primary, palette.secondary, palette.tertiary, palette.quaternary, palette.slate]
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
      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Total Quantity (kg)"
          value={fmt.formatQtyKg(stats.totalKg)}
          detail={`API ${fmt.formatQtyKg(stats.apiKg)} · Interm. ${fmt.formatQtyKg(stats.intermediateKg)}`}
        />
        <SummaryCard
          label={`Total Value (${currencyMode})`}
          value={currencyMode === 'INR' ? fmt.formatInr(stats.totalInr) : fmt.formatUsd(stats.totalUsd)}
          detail={currencyMode === 'INR' ? fmt.formatUsd(stats.totalUsd) : fmt.formatInr(stats.totalInr)}
        />
        <SummaryCard
          label="Shipments & Bills"
          value={fmt.formatInt(stats.totalRows)}
          detail={`${fmt.formatInt(stats.distinctBills)} distinct shipping/entry bills`}
        />
        <SummaryCard
          label="Trade Network"
          value={`${fmt.formatInt(stats.distinctCountries)} countries`}
          detail={`${fmt.formatInt(stats.distinctIndianParties)} Indian · ${fmt.formatInt(stats.distinctForeignParties)} Foreign`}
        />
      </div>

      {/* 4 Responsive ECharts 6 Panels */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Period Trend — Quantity vs. Value</CardTitle>
            <CardDescription>
              Dual-axis comparison of normalized kg volume (bars) and {currencyMode} value (line)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EChartsCanvas option={timelineOption} height={290} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Partner Countries</CardTitle>
            <CardDescription>Click any country bar to filter Directory &amp; Explorer</CardDescription>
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
            <CardTitle>Top Indian Exporters / Importers</CardTitle>
            <CardDescription>Ranked by normalized kg volume — click any party to filter</CardDescription>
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
            <CardDescription>Weight share by material classification and leading products</CardDescription>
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
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface-subtle/50 px-2.5 py-1.5 text-left text-xs atlas-transition hover:border-border-strong hover:bg-surface-subtle cursor-pointer"
                >
                  <span className="truncate font-medium text-ink" title={prod.product}>
                    {prod.product}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-secondary tabular-nums">
                    {fmt.formatQtyKg(prod.qtyKg)}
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

function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-ink-muted">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold tracking-tight text-ink tabular-nums sm:text-xl">
        {value}
      </div>
      <div className="mt-1 truncate text-[11px] text-ink-secondary tabular-nums">{detail}</div>
    </Card>
  )
}
