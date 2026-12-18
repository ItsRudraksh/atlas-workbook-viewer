import { useMemo } from 'react'
import { useAtlasStore } from '@/store'
import {
  formatDate,
  formatInr,
  formatInt,
  formatQty,
  formatQtyKg,
  formatQtyKgCompact,
  formatRateInr,
  formatRateUsd,
  formatUsd,
  getCountryIso2,
  pluralize,
} from '@/lib/format'

export function useFormatters() {
  const currencyMode = useAtlasStore((s) => s.currencyMode)

  return useMemo(
    () => ({
      currencyMode,
      formatInr,
      formatUsd,
      formatQtyKg,
      formatQtyKgCompact,
      formatQty,
      formatRateInr,
      formatRateUsd,
      formatInt,
      formatDate,
      getCountryIso2,
      pluralize,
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
