import * as React from 'react'
import type { EChartsCoreOption } from 'echarts'
import { useECharts } from '@/hooks/useECharts'
import { useAtlasStore } from '@/store'
import { cn } from '@/lib/format'

export interface EChartsCanvasProps {
  option: EChartsCoreOption | null
  className?: string
  height?: number | string
  onChartClick?: (params: { name?: string; seriesName?: string; dataIndex?: number }) => void
}

function resolveIsDark(pref: 'system' | 'light' | 'dark'): boolean {
  if (pref === 'dark') return true
  if (pref === 'light') return false
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function useResolvedDark(): boolean {
  const theme = useAtlasStore((s) => s.theme)
  const [systemDark, setSystemDark] = React.useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  )

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return theme === 'dark' || (theme === 'system' && systemDark)
}

export function getChartPalette(isDark: boolean) {
  return {
    text: isDark ? '#cbd5e1' : '#334155',
    muted: isDark ? '#94a3b8' : '#64748b',
    grid: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    tooltipBg: isDark ? '#1e2430' : '#ffffff',
    tooltipBorder: isDark ? '#334155' : '#e2e8f0',
    primary: isDark ? '#60a5fa' : '#2563eb',
    secondary: isDark ? '#34d399' : '#059669',
    tertiary: isDark ? '#fbbf24' : '#d97706',
    quaternary: isDark ? '#a78bfa' : '#7c3aed',
    slate: isDark ? '#94a3b8' : '#475569',
  }
}

export function EChartsCanvas({
  option,
  className,
  height = 280,
  onChartClick,
}: EChartsCanvasProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const theme = useAtlasStore((s) => s.theme)
  const isDark = resolveIsDark(theme)

  const chartRef = useECharts(containerRef, option, isDark)

  React.useEffect(() => {
    const chart = (chartRef as React.MutableRefObject<{
      on?: (ev: string, fn: (p: { name?: string; seriesName?: string; dataIndex?: number }) => void) => void
      off?: (ev: string, fn?: (p: { name?: string; seriesName?: string; dataIndex?: number }) => void) => void
    } | null> | null)?.current
    if (!chart || !onChartClick || typeof chart.on !== 'function') return
    const handler = (params: { name?: string; seriesName?: string; dataIndex?: number }) => {
      onChartClick(params)
    }
    chart.on('click', handler)
    return () => {
      if (typeof chart.off === 'function') {
        chart.off('click', handler)
      }
    }
  }, [chartRef, onChartClick, option, isDark])

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={cn('w-full min-w-0', className)}
    />
  )
}
