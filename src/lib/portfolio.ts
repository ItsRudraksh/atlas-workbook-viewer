import type { PortfolioCategory, PortfolioProduct } from '@/types/atlas'

export const PORTFOLIO_CATEGORIES: PortfolioCategory[] = [
  'Oncology APIs',
  'Antifungal & Immunomodulatory APIs',
  'Hyoscine & Derivatives',
  'Phyto & Specialty APIs',
  'Intermediate Portfolio',
]

export const SARV_PORTFOLIO_CATALOG: PortfolioProduct[] = [
  // Oncology APIs (9)
  {
    id: 'paclitaxel',
    name: 'Paclitaxel',
    category: 'Oncology APIs',
    grade: 'IP/USP/EP/BP',
    aliases: ['PACLITAXEL', 'TAXOL'],
  },
  {
    id: 'dasatinib',
    name: 'Dasatinib',
    category: 'Oncology APIs',
    grade: 'IP',
    aliases: ['DASATINIB'],
  },
  {
    id: 'etoposide',
    name: 'Etoposide',
    category: 'Oncology APIs',
    grade: 'IP/EP/USP',
    aliases: ['ETOPOSIDE'],
  },
  {
    id: 'lenalidomide',
    name: 'Lenalidomide',
    category: 'Oncology APIs',
    grade: 'IH/IP',
    aliases: ['LENALIDOMIDE'],
  },
  {
    id: 'docetaxel',
    name: 'Docetaxel',
    category: 'Oncology APIs',
    grade: 'Trihydrate & Anhydrous IP/EP/USP',
    aliases: ['DOCETAXEL'],
  },
  {
    id: 'pomalidomide',
    name: 'Pomalidomide',
    category: 'Oncology APIs',
    grade: 'IH',
    aliases: ['POMALIDOMIDE'],
  },
  {
    id: 'ibrutinib',
    name: 'Ibrutinib',
    category: 'Oncology APIs',
    grade: 'IH',
    aliases: ['IBRUTINIB'],
  },
  {
    id: 'thiotepa',
    name: 'Thiotepa',
    category: 'Oncology APIs',
    grade: 'USP/IP',
    aliases: ['THIOTEPA'],
  },
  {
    id: 'gemcitabine',
    name: 'Gemcitabine',
    category: 'Oncology APIs',
    grade: 'HCl IP/USP/EP',
    aliases: ['GEMCITABINE'],
  },

  // Antifungal & Immunomodulatory APIs (5)
  {
    id: 'fingolimod-hcl',
    name: 'Fingolimod Hydrochloride',
    category: 'Antifungal & Immunomodulatory APIs',
    grade: 'EP',
    aliases: ['FINGOLIMOD'],
  },
  {
    id: 'micafungin-sodium',
    name: 'Micafungin Sodium',
    category: 'Antifungal & Immunomodulatory APIs',
    grade: 'USP',
    aliases: ['MICAFUNGIN'],
  },
  {
    id: 'anidulafungin',
    name: 'Anidulafungin',
    category: 'Antifungal & Immunomodulatory APIs',
    grade: 'API',
    aliases: ['ANIDULAFUNGIN'],
  },
  {
    id: 'caspofungin-acetate',
    name: 'Caspofungin Acetate',
    category: 'Antifungal & Immunomodulatory APIs',
    grade: 'API',
    aliases: ['CASPOFUNGIN'],
  },
  {
    id: 'rezafungin',
    name: 'Rezafungin',
    category: 'Antifungal & Immunomodulatory APIs',
    grade: 'Pipeline',
    aliases: ['REZAFUNGIN'],
    isPipeline: true,
  },

  // Hyoscine & Derivatives (6)
  {
    id: 'hyoscine-butyl-bromide',
    name: 'Hyoscine Butyl Bromide',
    category: 'Hyoscine & Derivatives',
    grade: 'EP/BP/IP',
    aliases: [
      'HYOSCINE BUTYL BROMIDE',
      'HYOSCINE BUTYLBROMIDE',
      'SCOPOLAMINE BUTYLBROMIDE',
      'BUTYLSCOPOLAMINE',
    ],
  },
  {
    id: 'hyoscine-hydrobromide',
    name: 'Hyoscine Hydrobromide',
    category: 'Hyoscine & Derivatives',
    grade: 'IP/BP/EP',
    aliases: ['HYOSCINE HYDROBROMIDE', 'HYOSCINE HBR'],
  },
  {
    id: 'scopolamine-hydrobromide',
    name: 'Scopolamine Hydrobromide',
    category: 'Hyoscine & Derivatives',
    grade: 'USP',
    aliases: ['SCOPOLAMINE HYDROBROMIDE', 'SCOPOLAMINE HBR', 'SCOPOLAMINE'],
  },
  {
    id: 'hyoscyamine-sulphate',
    name: 'Hyoscyamine Sulphate',
    category: 'Hyoscine & Derivatives',
    grade: 'API',
    aliases: ['HYOSCYAMINE', 'HYOSCAMINE'],
  },
  {
    id: 'atropine',
    name: 'Atropine',
    category: 'Hyoscine & Derivatives',
    grade: 'USP/EP/BP',
    aliases: ['ATROPINE'],
  },
  {
    id: 'scopine-hcl',
    name: 'Scopine HCl',
    category: 'Hyoscine & Derivatives',
    grade: 'Intermediate/API',
    aliases: ['SCOPINE HCL', 'SCOPINE HYDROCHLORIDE', 'SCOPINE'],
  },

  // Phyto & Specialty APIs (9)
  {
    id: 'thiocolchicoside',
    name: 'Thiocolchicoside',
    category: 'Phyto & Specialty APIs',
    grade: 'IP/FP',
    aliases: ['THIOCOLCHICOSIDE', 'THIO COLCHICOSIDE'],
  },
  {
    id: 'thiocolchicoside-ethanol',
    name: 'Thiocolchicoside Crystallized from Ethanol',
    category: 'Phyto & Specialty APIs',
    grade: 'EP/BP',
    aliases: ['THIOCOLCHICOSIDE CRYSTALLIZED', 'THIOCOLCHICOSIDE ETHANOL'],
  },
  {
    id: 'tcs-hydrate',
    name: 'TCS Hydrate',
    category: 'Phyto & Specialty APIs',
    grade: 'EP/BP',
    aliases: ['TCS HYDRATE', 'THIOCOLCHICOSIDE HYDRATE'],
  },
  {
    id: 'colchicine',
    name: 'Colchicine',
    category: 'Phyto & Specialty APIs',
    grade: 'USP/EP/BP/IP',
    aliases: ['COLCHICINE'],
  },
  {
    id: 'reserpine',
    name: 'Reserpine',
    category: 'Phyto & Specialty APIs',
    grade: 'USP',
    aliases: ['RESERPINE'],
  },
  {
    id: 'raubasine',
    name: 'Raubasine',
    category: 'Phyto & Specialty APIs',
    grade: 'API',
    aliases: ['RAUBASINE', 'AJMALICINE'],
  },
  {
    id: 'curcumin',
    name: 'Curcumin',
    category: 'Phyto & Specialty APIs',
    grade: 'API/Extract',
    aliases: ['CURCUMIN'],
  },
  {
    id: 'tetrahydrocurcumin',
    name: 'Tetrahydrocurcumin',
    category: 'Phyto & Specialty APIs',
    grade: 'API',
    aliases: ['TETRAHYDROCURCUMIN', 'TETRA HYDRO CURCUMIN'],
  },
  {
    id: 'yohimbine-hcl',
    name: 'Yohimbine HCl',
    category: 'Phyto & Specialty APIs',
    grade: 'USP/EP/BP',
    aliases: ['YOHIMBINE'],
  },

  // Intermediate Portfolio (5)
  {
    id: '10-dab-iii',
    name: '10 DAB III (Taxol Derivative)',
    category: 'Intermediate Portfolio',
    grade: 'Intermediate',
    aliases: ['10 DAB', '10-DAB', 'DEACETYLBACCATIN'],
  },
  {
    id: '7-troc-paclitaxel',
    name: '7-TROC Paclitaxel',
    category: 'Intermediate Portfolio',
    grade: 'Paclitaxel Int.',
    aliases: ['7-TROC', '7 TROC'],
  },
  {
    id: '7-10-di-troc-docetaxel',
    name: '7,10 di TROC Docetaxel',
    category: 'Intermediate Portfolio',
    grade: 'Docetaxel Int.',
    aliases: ['7,10 DI TROC', '7,10-DI-TROC', 'DI TROC'],
  },
  {
    id: 'podophyllotoxin',
    name: '4-Demethyl Epipodophyllotoxin & Podophyllotoxin',
    category: 'Intermediate Portfolio',
    grade: 'Etoposide Int.',
    aliases: ['PODOPHYLLOTOXIN', 'DEMETHYL EPI PODOPHYLLOTOXIN', 'EPIPODOPHYLLOTOXIN'],
  },
  {
    id: '4-hydroxy-benzyl-alcohol',
    name: '4-Hydroxy Benzyl Alcohol',
    category: 'Intermediate Portfolio',
    grade: 'Bisoprolol Int.',
    aliases: ['4 HYDROXY BENZYL ALCOHOL', '4-HYDROXY BENZYL ALCOHOL', '4-HYDROXYBENZYL ALCOHOL'],
  },
]

export const DEFAULT_BENCHMARK_COMPETITORS: string[] = [
  'SARV BIOLABS PRIVATE LIMITED',
  'INDIA GLYCOLS LIMITED (ENATURE)',
  'SUMAR BIOTECH LLP',
  'HETERO GROUP',
  'MSN GROUP',
  'OMNIGEN',
]

interface CompiledAlias {
  alias: string
  product: PortfolioProduct
  isIntermediate: boolean
}

const compiledCatalogCache = new WeakMap<PortfolioProduct[], CompiledAlias[]>()

function getCompiledAliases(catalog: PortfolioProduct[]): CompiledAlias[] {
  const cached = compiledCatalogCache.get(catalog)
  if (cached) return cached

  const list: CompiledAlias[] = []
  for (let i = 0; i < catalog.length; i++) {
    const product = catalog[i]
    const isIntermediate = product.category === 'Intermediate Portfolio'
    for (let j = 0; j < product.aliases.length; j++) {
      const normalized = product.aliases[j].trim().toUpperCase().replace(/\s+/g, ' ')
      if (!normalized) continue
      list.push({ alias: normalized, product, isIntermediate })
    }
  }

  // Sort most specific first:
  // 1. Intermediate markers (e.g., 7-TROC, 10 DAB, DI TROC) before parent APIs
  // 2. Longer aliases before shorter substrings (e.g., THIOCOLCHICOSIDE CRYSTALLIZED before THIOCOLCHICOSIDE, TETRAHYDROCURCUMIN before CURCUMIN)
  list.sort((a, b) => {
    if (a.isIntermediate !== b.isIntermediate) {
      return a.isIntermediate ? -1 : 1
    }
    return b.alias.length - a.alias.length
  })

  compiledCatalogCache.set(catalog, list)
  return list
}

/**
 * Matches a raw product description against the portfolio catalog,
 * checking the most specific aliases first.
 */
export function matchPortfolioProduct(
  desc: string,
  catalog: PortfolioProduct[] = SARV_PORTFOLIO_CATALOG,
): PortfolioProduct | null {
  if (!desc || !catalog || catalog.length === 0) return null
  const normalized = desc.trim().toUpperCase().replace(/\s+/g, ' ')
  if (!normalized) return null

  const compiled = getCompiledAliases(catalog)
  for (let i = 0; i < compiled.length; i++) {
    if (normalized.includes(compiled[i].alias)) {
      return compiled[i].product
    }
  }
  return null
}

/**
 * Checks whether a canonical Indian party name refers to Sarv Biolabs.
 */
export function isSarvParty(canonicalName: string): boolean {
  if (!canonicalName) return false
  const upper = canonicalName.trim().toUpperCase()
  return upper.includes('SARV BIOLABS') || upper === 'SARV'
}

/**
 * Rolls up major corporate groups (Hetero, MSN, Omnigen) so subsidiary shipments
 * benchmark cleanly as a single competitor entity.
 */
export function getCompetitorGroup(canonicalName: string): string {
  if (!canonicalName) return canonicalName
  const upper = canonicalName.trim().toUpperCase()
  if (upper.includes('SARV BIOLABS')) {
    return 'SARV BIOLABS PRIVATE LIMITED'
  }
  if (/\bHETERO\b/.test(upper)) {
    return 'HETERO GROUP'
  }
  if (/\bMSN\b/.test(upper)) {
    return 'MSN GROUP'
  }
  if (/\bOMNIGEN\b/.test(upper) || upper.startsWith('OMNIGEN')) {
    return 'OMNIGEN'
  }
  return canonicalName
}
