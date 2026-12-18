import { useMemo } from 'react'
import { useAtlasStore } from '@/store'
import {
  formatDate,
  formatInr,
  formatInt,
  formatQty,
  formatQtyKg,
  formatRateInr,
  formatRateUsd,
  formatUsd,
  getCountryIso2,
} from '@/lib/format'

export function useFormatters() {
  const currencyMode = useAtlasStore((s) => s.currencyMode)

  return useMemo(
    () => ({
      currencyMode,
      formatInr,
      formatUsd,
      formatQtyKg,
      formatQty,
      formatRateInr,
      formatRateUsd,
      formatInt,
      formatDate,
      getCountryIso2,
      formatPrimaryValue(
        inr: number | string | null | undefined,
        usd: number | string | null | undefined,
        compact = true,
      ): string {
        if (currencyMode === 'USD') return formatUsd(usd, compact)
        return formatInr(inr, compact)
      },
    }),
    [currencyMode],
  )
}
