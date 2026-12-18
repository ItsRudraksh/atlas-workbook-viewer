import { webcrypto } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { decodeAccessCode, decryptSnapshot, deriveKeys, zeroizeBytes } from '@/lib/security'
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
  '../../artifacts/file_generation/ttl=63d/output/Atlas-V1-access-code.txt',
)

describe('Atlas V1 Encrypted Snapshot Integration', () => {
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

  it('decrypts public/snapshot.bin with 5 sheets and 97,356 total rows', () => {
    expect(sheets.length).toBe(5)
    expect(totalRows).toBe(97_356)
  })

  it('verifies Sarv Biolabs Feb 2026 Turkey export = 6 rows / 152.0 kg Thiocolchicoside / ₹96,115,485', () => {
    const febSheet = sheets.find((s) => /feb/i.test(s.fileName) && s.direction === 'EXPORT')
    expect(febSheet).toBeDefined()

    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [febSheet!.id],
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

  it('verifies Micafungin 2024 Import = 70 rows / 204.32 kg total / ~191.97 kg API with outlier protection', () => {
    const mica2024 = sheets.find((s) => /2024/i.test(s.fileName) && s.direction === 'IMPORT')
    expect(mica2024).toBeDefined()

    const query = {
      ...DEFAULT_QUERY_STATE,
      activeSheetIds: [mica2024!.id],
    }

    const dir = engine.queryDirectory(query, 'country')
    expect(dir.stats.totalRows).toBe(70)
    expect(dir.stats.totalKg).toBeCloseTo(204.32, 1)
    expect(dir.stats.apiKg).toBeCloseTo(191.97, 0)

    // Verify China group has outlier-protected rate summary
    const china = dir.groups.find((g) => g.label === 'CHINA')
    expect(china).toBeDefined()
    expect(china!.topProducts.length).toBeGreaterThan(0)
    expect(china!.rateSummary).not.toBeNull()
    expect(china!.rateSummary!.outlierRows).toBeGreaterThanOrEqual(1)
  })
})
