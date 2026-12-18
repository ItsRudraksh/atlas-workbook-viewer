import * as React from 'react'
import * as Flags from 'country-flag-icons/react/3x2'
import { cn, getCountryIso2 } from '@/lib/format'

type FlagSvgComponent = React.ComponentType<React.SVGAttributes<SVGElement>>
const FLAG_REGISTRY = Flags as unknown as Record<string, FlagSvgComponent | undefined>

export interface CountryFlagProps {
  country: string
  className?: string
}

export function CountryFlag({ country, className }: CountryFlagProps) {
  const iso2 = getCountryIso2(country)
  const FlagComp = iso2 ? FLAG_REGISTRY[iso2.toUpperCase()] : undefined

  if (FlagComp) {
    return (
      <FlagComp
        aria-hidden="true"
        className={cn(
          'inline-block h-3.5 w-5 shrink-0 rounded-[2px] border border-border/70 object-cover',
          className,
        )}
      />
    )
  }

  const fallbackCode = (iso2 || country.slice(0, 2) || '??').toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex h-3.5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-border bg-surface-subtle text-[8px] font-semibold tracking-tight text-ink-muted',
        className,
      )}
    >
      {fallbackCode}
    </span>
  )
}
