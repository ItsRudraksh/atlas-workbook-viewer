import { useEffect, useRef, type RefObject } from 'react'
import * as echarts from 'echarts'
import type { EChartsCoreOption, EChartsType } from 'echarts'

/**
 * Manages an ECharts instance bound to a container ref with automatic
 * theme switching and ResizeObserver responsiveness.
 */
export function useECharts(
  containerRef: RefObject<HTMLDivElement | null>,
  option: EChartsCoreOption | null,
  isDark = false,
): RefObject<EChartsType | null> {
  const chartRef = useRef<EChartsType | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const instance = echarts.init(el, isDark ? 'dark' : undefined, {
      renderer: 'canvas',
    })
    chartRef.current = instance

    const ro = new ResizeObserver(() => {
      if (!instance.isDisposed()) {
        instance.resize()
      }
    })
    ro.observe(el)

    return () => {
      ro.disconnect()
      if (!instance.isDisposed()) {
        instance.dispose()
      }
      chartRef.current = null
    }
  }, [containerRef, isDark])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance || instance.isDisposed() || !option) return
    instance.setOption(
      {
        backgroundColor: 'transparent',
        ...option,
      },
      { notMerge: true, lazyUpdate: true },
    )
  }, [option, isDark])

  return chartRef
}
