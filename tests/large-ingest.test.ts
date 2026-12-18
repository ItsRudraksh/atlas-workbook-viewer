import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES, previewWorkbook, parseWorkbook } from '@/workers/ingest.worker'
import { MAX_UNCOMPRESSED_BYTES } from '@/lib/security'
import { openStreamingXlsx } from '@/lib/streamXlsx'

const SHEETS_DIR = process.env.ATLAS_TEST_SHEETS_DIR || path.resolve(process.cwd(), 'sheets')

describe('200 MB Upload Limit & Streaming OOXML Ingest', () => {
  it('enforces a 200 MB file upload limit and 1 GB uncompressed gzip cap', () => {
    expect(MAX_FILE_BYTES).toBe(200 * 1024 * 1024)
    expect(MAX_UNCOMPRESSED_BYTES).toBe(1024 * 1024 * 1024)
  })

  it('rejects files above 200 MB with a clear error message', async () => {
    const fakeLarge = new ArrayBuffer(8)
    Object.defineProperty(fakeLarge, 'byteLength', { value: 201 * 1024 * 1024 })
    await expect(previewWorkbook('too-big.xlsx', fakeLarge)).rejects.toThrow(/200 MB/i)
  })

  const file2024 = path.join(SHEETS_DIR, '2024-2025.xlsx')
  it.skipIf(!fs.existsSync(file2024))(
    'streams and classifies 126 MB 2024-2025.xlsx without V8 string crash, auto-selecting only Sheet1 & Sheet6',
    async () => {
      const nodeBuf = fs.readFileSync(file2024)
      const ab = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength)
      const res = await previewWorkbook('2024-2025.xlsx', ab)

      const recommended = res.previews.filter((p) => p.recommended).map((p) => p.sheetName)
      const skipped = res.previews.filter((p) => !p.recommended).map((p) => p.sheetName)

      expect(recommended).toEqual(['Sheet1', 'Sheet6'])
      expect(skipped.length).toBe(13)

      const s1 = res.previews.find((p) => p.sheetName === 'Sheet1')!
      const s6 = res.previews.find((p) => p.sheetName === 'Sheet6')!
      expect(s1.rowCount).toBe(1048575)
      expect(s1.detectedChapter).toBe('29')
      expect(s6.rowCount).toBe(50580)
      expect(s6.detectedChapter).toBe('29')

      const handle = openStreamingXlsx(ab)
      const s1Info = handle.sheets.find((s) => s.name === 'Sheet1')!
      const sampleRows: unknown[][] = []
      handle.streamSheetRows(s1Info.targetPath, {
        maxRows: 5,
        onRow: (_i, cells) => sampleRows.push(cells),
      })
      expect(sampleRows.length).toBe(5)
      expect(sampleRows[0][1]).toBe('Party')
      expect(sampleRows[1][1]).toBe('SONAULI')

      const parsed6 = await parseWorkbook('2024-2025.xlsx', ab, ['Sheet6'])
      expect(parsed6.sheets.length).toBe(1)
      expect(parsed6.sheets[0].rows.length).toBe(50580)
      expect(parsed6.sheets[0].meta.dateMin).toBe('2025-12-01')
      expect(parsed6.sheets[0].meta.dateMax).toBe('2025-12-31')
    },
    60000,
  )

  const fileJan = path.join(SHEETS_DIR, 'Monthly_ch_29_Exp_Jan_26.xlsx')
  it.skipIf(!fs.existsSync(fileJan))(
    'auto-selects only Raw data in Monthly_ch_29_Exp_Jan_26.xlsx',
    async () => {
      const nodeBuf = fs.readFileSync(fileJan)
      const ab = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength)
      const res = await previewWorkbook('Monthly_ch_29_Exp_Jan_26.xlsx', ab)
      expect(res.previews.filter((p) => p.recommended).map((p) => p.sheetName)).toEqual(['Raw data'])
    },
    30000,
  )

  const fileFeb = path.join(SHEETS_DIR, 'Month_ch_29_Exp_Feb_26.xlsx')
  it.skipIf(!fs.existsSync(fileFeb))(
    'auto-selects only Sheet1 in Month_ch_29_Exp_Feb_26.xlsx',
    async () => {
      const nodeBuf = fs.readFileSync(fileFeb)
      const ab = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength)
      const res = await previewWorkbook('Month_ch_29_Exp_Feb_26.xlsx', ab)
      expect(res.previews.filter((p) => p.recommended).map((p) => p.sheetName)).toEqual(['Sheet1'])
    },
    30000,
  )
})
