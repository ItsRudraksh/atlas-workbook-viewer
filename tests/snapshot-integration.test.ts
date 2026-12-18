import { webcrypto } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { decodeAccessCode, decryptSnapshot, deriveKeys, zeroizeBytes } from '@/lib/security'
import { DEFAULT_BENCHMARK_COMPETITORS, SARV_PORTFOLIO_CATALOG } from '@/lib/portfolio'
import { AtlasQueryEngine } from '@/workers/query.worker'
import { DEFAULT_QUERY_STATE } from '@/store/slices/querySlice'
import type { DatasetSheetMeta } from '@/types/atlas'

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SNAPSHOT_PATH = path.resolve(__dirname, '../public/snapshot.bin')
const CODE_PATH = path.resolve(
  __dirname,
  '../../artifacts/file_generation/ttl=63d/output/Atlas-V3-access-code.txt',
)

const hasSnapshotFiles = fs.existsSync(SNAPSHOT_PATH) && fs.existsSync(CODE_PATH)

describe.skipIf(!hasSnapshotFiles)('Atlas V2 Encrypted Snapshot Integration (Feb 2026 Export)', () => {
  const engine = new AtlasQueryEngine()
  let sheets: DatasetSheetMeta[] = []
  let totalRows = 0

  beforeAll(async () => {
    const rawCode = fs.readFileSync(CODE_PATH, 'utf8').trim()
    const binBuf = fs.readFileSync(SNAPSHOT_PATH)
    const ab = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength)

    const masterBytes = decodeAccessCode(rawCode)
    try {
      const { snapshotKey } = await deriveKeys(masterBytes)
      const parsed = (await decryptSnapshot(ab, snapshotKey)) as {
        version: number
        sheets: { meta: DatasetSheetMeta; rows: unknown[][] }[]
      }
      const loaded = engine.loadSnapshotObject(parsed)
      sheets = loaded.sheets
      totalRows = loaded.totalRows
    } finally {
      zeroizeBytes(masterBytes)
    }
  }, 30_000)

  it('decrypts public/snapshot.bin with 1 sheet (Feb 2026 Export) and 48,392 total rows', () => {
    expect(sheets.length).toBe(1)
    expect(sheets[0].direction).toBe('EXPORT')
    expect(totalRows).toBe(48_392)
  })

  it('verifies Sarv Biolabs Feb 2026 Turkey export = 6 rows / 152.00 kg Thiocolchicoside / ₹96,115,485', () => {
    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [sheets[0].id],
      q: 'Sarv Biolabs',
      searchMode: 'smart' as const,
      countryFilter: 'TURKEY',
    }

    const dir = engine.queryDirectory(query, 'supplier')
    expect(dir.stats.totalRows).toBe(6)
    expect(dir.stats.totalKg).toBeCloseTo(152.0, 2)
    expect(Number(dir.stats.totalInr)).toBeCloseTo(96_115_485, 0)

    const sarvGroup = dir.groups.find((g) => g.label === 'SARV BIOLABS PRIVATE LIMITED')
    expect(sarvGroup).toBeDefined()
    expect(sarvGroup!.rows).toBe(6)
    expect(sarvGroup!.totalKg).toBeCloseTo(152.0, 2)
    expect(sarvGroup!.topProducts.length).toBeGreaterThan(0)
    expect(sarvGroup!.topProducts[0].product.toUpperCase()).toContain('THIOCOLCHICOSIDE')
  })

  it('runs queryPortfolio on Feb 2026 and detects Thiocolchicoside, Colchicine, Hyoscine, Paclitaxel & Cross-Sell', () => {
    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [sheets[0].id],
    }

    const result = engine.queryPortfolio(query, SARV_PORTFOLIO_CATALOG)
    expect(result.products.length).toBe(SARV_PORTFOLIO_CATALOG.length)
    expect(result.categoryTotals.length).toBe(5)

    // Thiocolchicoside family (plain + crystallized + hydrate)
    const tcsProducts = result.products.filter((p) =>
      ['thiocolchicoside', 'thiocolchicoside-ethanol', 'tcs-hydrate'].includes(p.product.id),
    )
    const tcsTotalKg = tcsProducts.reduce((sum, p) => sum + p.marketQtyKg, 0)
    const tcsSarvKg = tcsProducts.reduce((sum, p) => sum + p.sarvQtyKg, 0)
    expect(tcsTotalKg).toBeGreaterThan(400)
    expect(tcsTotalKg).toBeGreaterThan(440)
    expect(tcsTotalKg).toBeLessThan(460)
    expect(tcsSarvKg).toBeGreaterThanOrEqual(152.0)

    // Colchicine, Hyoscine (Butyl Bromide or Hydrobromide), Paclitaxel
    const colchicine = result.products.find((p) => p.product.id === 'colchicine')
    expect(colchicine?.totalRows).toBeGreaterThan(0)

    const hyoscineRows = result.products
      .filter((p) => p.product.category === 'Hyoscine & Derivatives')
      .reduce((sum, p) => sum + p.totalRows, 0)
    expect(hyoscineRows).toBeGreaterThan(0)

    const paclitaxel = result.products.find((p) => p.product.id === 'paclitaxel')
    expect(paclitaxel?.totalRows).toBeGreaterThan(0)

    // Cross-Sell opportunities
    expect(result.crossSell.length).toBeGreaterThan(0)
    expect(result.crossSell.length).toBeLessThanOrEqual(60)
    expect(result.crossSell[0].opportunityScore).toBeGreaterThan(0)
    expect(result.crossSell[0].missingProducts.length).toBeGreaterThan(0)
  })

  it('runs queryCompetitors benchmarking Sarv Biolabs vs India Glycols & Sumar Biotech with valid Sankey & countryGaps', () => {
    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [sheets[0].id],
    }

    const result = engine.queryCompetitors(query, DEFAULT_BENCHMARK_COMPETITORS)
    expect(result.competitors.length).toBeGreaterThanOrEqual(3)

    const sarv = result.competitors.find((c) => c.isSarv)
    expect(sarv).toBeDefined()
    expect(sarv!.canonicalName).toBe('SARV BIOLABS PRIVATE LIMITED')
    expect(sarv!.rows).toBeGreaterThan(0)

    const indiaGlycols = result.competitors.find((c) =>
      c.canonicalName.includes('INDIA GLYCOLS'),
    )
    expect(indiaGlycols).toBeDefined()
    expect(indiaGlycols!.rows).toBeGreaterThan(0)

    const sumar = result.competitors.find((c) => c.canonicalName.includes('SUMAR BIOTECH'))
    expect(sumar).toBeDefined()
    expect(sumar!.rows).toBeGreaterThan(0)

    // Valid Sankey flowNodes & flowLinks (disjoint depth 0 and depth 1, zero cycles)
    expect(result.flowNodes.length).toBeGreaterThan(0)
    expect(result.flowLinks.length).toBeGreaterThan(0)
    expect(result.flowLinks.length).toBeLessThanOrEqual(25)

    const nodeNames = new Set(result.flowNodes.map((n) => n.name))
    expect(nodeNames.size).toBe(result.flowNodes.length) // strictly distinct node names
    for (const link of result.flowLinks) {
      expect(nodeNames.has(link.source)).toBe(true)
      expect(nodeNames.has(link.target)).toBe(true)
      expect(link.source).not.toBe(link.target)
      expect(link.value).toBeGreaterThan(0)
    }

    // Country gaps where competitors shipped > 0 kg and Sarv shipped 0 kg
    expect(result.countryGaps.length).toBeGreaterThan(0)
    for (const gap of result.countryGaps) {
      expect(gap.sarvQtyKg).toBe(0)
      expect(gap.competitorQtyKg).toBeGreaterThan(0)
      expect(gap.topCompetitor.length).toBeGreaterThan(0)
    }
  })

  it('supports overview time grain bucketing including Indian Financial Year (fy)', () => {
    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [sheets[0].id],
    }

    const overviewFy = engine.queryOverview(query, 'fy')
    expect(overviewFy.timeline.length).toBeGreaterThan(0)
    expect(overviewFy.timeline.some((b) => b.period === 'FY25-26')).toBe(true)
  })
})
