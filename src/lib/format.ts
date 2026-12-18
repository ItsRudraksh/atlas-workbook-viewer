import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import countries from 'i18n-iso-countries'
import enLocale from 'i18n-iso-countries/langs/en.json'

countries.registerLocale(enLocale as unknown as countries.LocaleData)

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

function toFiniteNumber(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null
  const num = typeof val === 'number' ? val : Number(val)
  return Number.isFinite(num) ? num : null
}

const INR_FULL_FMT = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
})

const INR_DEC_FMT = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const USD_FULL_FMT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

const USD_DEC_FMT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const INT_FMT = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
})

const PLURAL_RULES = new Intl.PluralRules('en-IN')

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const

/**
 * Locale-aware pluralization using Intl.PluralRules('en-IN').
 */
export function pluralize(count: number, singular: string, plural?: string): string {
  return PLURAL_RULES.select(count) === 'one' ? singular : (plural ?? `${singular}s`)
}

/**
 * Formats an INR value using the Indian numbering system.
 * compact=true -> ₹12.45 Cr, ₹4.20 L, ₹45.2K
 * compact=false -> ₹9,61,15,485
 */
export function formatInr(val: number | string | null | undefined, compact = false): string {
  const num = toFiniteNumber(val)
  if (num === null) return '—'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)

  if (compact) {
    if (abs >= 1e7) {
      return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`
    }
    if (abs >= 1e5) {
      return `${sign}₹${(abs / 1e5).toFixed(2)} L`
    }
    if (abs >= 1e3) {
      return `${sign}₹${(abs / 1e3).toFixed(1)}K`
    }
    return `${sign}₹${INR_FULL_FMT.format(Math.round(abs))}`
  }

  return `${sign}₹${INR_FULL_FMT.format(Math.round(abs))}`
}

/**
 * Formats a USD value.
 * compact=true -> $1.51M, $124.5K
 * compact=false -> $96,115
 */
export function formatUsd(val: number | string | null | undefined, compact = false): string {
  const num = toFiniteNumber(val)
  if (num === null) return '—'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)

  if (compact) {
    if (abs >= 1e9) {
      return `${sign}$${(abs / 1e9).toFixed(2)}B`
    }
    if (abs >= 1e6) {
      return `${sign}$${(abs / 1e6).toFixed(2)}M`
    }
    if (abs >= 1e3) {
      return `${sign}$${(abs / 1e3).toFixed(1)}K`
    }
    return `${sign}$${USD_FULL_FMT.format(Math.round(abs))}`
  }

  return `${sign}$${USD_FULL_FMT.format(Math.round(abs))}`
}

/**
 * Formats a normalized kilogram quantity.
 * >= 10,000 kg -> 12,450 kg
 * < 1 kg (non-zero) -> up to 4 decimals
 * otherwise -> 2 decimals (e.g. 152.00 kg, 204.32 kg)
 */
export function formatQtyKg(kg: number | null | undefined): string {
  const num = toFiniteNumber(kg)
  if (num === null) return '—'
  const abs = Math.abs(num)
  if (abs >= 10_000) {
    return `${INT_FMT.format(Math.round(num))} kg`
  }
  if (abs > 0 && abs < 1) {
    const formatted = Number(num.toFixed(4)).toString()
    return `${formatted} kg`
  }
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)} kg`
}

/**
 * Compact Indian-scale kilogram formatter for KPI cards to avoid numeric truncation.
 * >= 1e7 -> 39.16 Cr kg
 * >= 1e5 -> 4.73 L kg
 * >= 1e4 -> 45,230 kg
 * otherwise -> formatQtyKg(kg)
 */
export function formatQtyKgCompact(kg: number | null | undefined): string {
  const num = toFiniteNumber(kg)
  if (num === null) return '—'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  if (abs >= 1e7) {
    return `${sign}${(abs / 1e7).toFixed(2)} Cr kg`
  }
  if (abs >= 1e5) {
    return `${sign}${(abs / 1e5).toFixed(2)} L kg`
  }
  if (abs >= 1e4) {
    return `${sign}${INT_FMT.format(Math.round(abs))} kg`
  }
  return formatQtyKg(num)
}

/**
 * Formats a raw quantity with its unit (e.g. 152 KGS).
 */
export function formatQty(qty: number | null | undefined, unit: string): string {
  const num = toFiniteNumber(qty)
  if (num === null) return '—'
  const cleanUnit = (unit || '').trim().toUpperCase()
  const isWhole = Math.abs(num - Math.round(num)) < 1e-6
  const formatted = isWhole
    ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(num))
    : Math.abs(num) < 1
      ? Number(num.toFixed(4)).toString()
      : new Intl.NumberFormat('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(num)
  return cleanUnit ? `${formatted} ${cleanUnit}` : formatted
}

export function formatRateInr(val: number | null | undefined): string {
  const num = toFiniteNumber(val)
  if (num === null) return '—'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  const formatted = abs >= 100 ? INR_FULL_FMT.format(Math.round(abs)) : INR_DEC_FMT.format(abs)
  return `${sign}₹${formatted}/kg`
}

export function formatRateUsd(val: number | null | undefined): string {
  const num = toFiniteNumber(val)
  if (num === null) return '—'
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  const formatted = abs >= 1000 ? USD_FULL_FMT.format(Math.round(abs)) : USD_DEC_FMT.format(abs)
  return `${sign}$${formatted}/kg`
}

export function formatInt(n: number | null | undefined): string {
  const num = toFiniteNumber(n)
  if (num === null) return '—'
  return INT_FMT.format(Math.round(num))
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const trimmed = iso.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return trimmed
  const year = Number(match[1])
  const monthIdx = Number(match[2]) - 1
  const day = Number(match[3])
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return trimmed
  return `${String(day).padStart(2, '0')} ${MONTHS_SHORT[monthIdx]} ${year}`
}

const COUNTRY_TRADE_ALIASES: Record<string, string> = Object.assign(Object.create(null), {
  USA: 'US',
  'U S A': 'US',
  'U.S.A': 'US',
  'U.S.A.': 'US',
  'UNITED STATES': 'US',
  'UNITED STATES OF AMERICA': 'US',
  UK: 'GB',
  'U K': 'GB',
  'U.K': 'GB',
  'U.K.': 'GB',
  'UNITED KINGDOM': 'GB',
  'GREAT BRITAIN': 'GB',
  ENGLAND: 'GB',
  UAE: 'AE',
  'U A E': 'AE',
  'U.A.E': 'AE',
  'U.A.E.': 'AE',
  'UNITED ARAB EMIRATES': 'AE',
  TURKEY: 'TR',
  TURKIYE: 'TR',
  'TÜRKIYE': 'TR',
  'TURKIYE REPUBLIC': 'TR',
  'KOREA REPUBLIC OF': 'KR',
  'KOREA, REPUBLIC OF': 'KR',
  'REPUBLIC OF KOREA': 'KR',
  'SOUTH KOREA': 'KR',
  'KOREA RP': 'KR',
  KOREA: 'KR',
  'KOREA NORTH': 'KP',
  'NORTH KOREA': 'KP',
  RUSSIA: 'RU',
  'RUSSIAN FEDERATION': 'RU',
  VIETNAM: 'VN',
  'VIET NAM': 'VN',
  'VIETNAM SOC REP': 'VN',
  IRAN: 'IR',
  'IRAN ISLAMIC REPUBLIC OF': 'IR',
  'IRAN, ISLAMIC REPUBLIC OF': 'IR',
  TAIWAN: 'TW',
  'TAIWAN PROVINCE OF CHINA': 'TW',
  'TAIWAN, PROVINCE OF CHINA': 'TW',
  'HONG KONG': 'HK',
  'HONGKONG': 'HK',
  'CZECH REPUBLIC': 'CZ',
  CZECHIA: 'CZ',
  CHINA: 'CN',
  'CHINA P RP': 'CN',
  'CHINA PEOPLES REPUBLIC': 'CN',
  'PEOPLES REPUBLIC OF CHINA': 'CN',
  GERMANY: 'DE',
  SWITZERLAND: 'CH',
  ITALY: 'IT',
  SPAIN: 'ES',
  FRANCE: 'FR',
  NETHERLANDS: 'NL',
  'THE NETHERLANDS': 'NL',
  HOLLAND: 'NL',
  BRAZIL: 'BR',
  MEXICO: 'MX',
  JAPAN: 'JP',
  SINGAPORE: 'SG',
  BANGLADESH: 'BD',
  'BANGLADESH PR': 'BD',
  PAKISTAN: 'PK',
  'PAKISTAN IR': 'PK',
  EGYPT: 'EG',
  'EGYPT A RP': 'EG',
  'SAUDI ARABIA': 'SA',
  ISRAEL: 'IL',
  SYRIA: 'SY',
  'SYRIAN ARAB REPUBLIC': 'SY',
  VENEZUELA: 'VE',
  BOLIVIA: 'BO',
  TANZANIA: 'TZ',
  'TANZANIA REP': 'TZ',
  MOLDOVA: 'MD',
  LAOS: 'LA',
  MACAU: 'MO',
  MACAO: 'MO',
  PALESTINE: 'PS',
  'IVORY COAST': 'CI',
  'COTE D IVOIRE': 'CI',
  INDIA: 'IN',
})

const ISO_CACHE: Record<string, string | null> = Object.create(null)

/**
 * Resolves a trade-workbook country name to an ISO 3166-1 alpha-2 code (e.g. 'TR', 'US', 'CN').
 */
export function getCountryIso2(countryName: string | null | undefined): string | null {
  if (!countryName) return null
  const normalized = countryName
    .trim()
    .toUpperCase()
    .replace(/[.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!normalized) return null

  if (normalized in ISO_CACHE) {
    return ISO_CACHE[normalized]
  }

  let result: string | null = null
  if (normalized in COUNTRY_TRADE_ALIASES) {
    result = COUNTRY_TRADE_ALIASES[normalized]
  } else if (normalized.length === 2 && countries.isValid(normalized)) {
    result = normalized
  } else {
    const code = countries.getAlpha2Code(normalized, 'en')
    if (code) {
      result = code
    } else {
      const rawCode = countries.getAlpha2Code(countryName.trim(), 'en')
      result = rawCode ?? null
    }
  }

  ISO_CACHE[normalized] = result
  return result
}
