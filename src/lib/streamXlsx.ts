import { Unzip, UnzipInflate } from 'fflate'

export interface StreamSheetInfo {
  name: string
  targetPath: string
  dimensionRowCount: number | null
}

const XML_ENTITY_RE = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g

function decodeXmlEntities(str: string): string {
  if (!str.includes('&')) return str
  return str.replace(XML_ENTITY_RE, (match, code: string) => {
    if (code === 'amp') return '&'
    if (code === 'lt') return '<'
    if (code === 'gt') return '>'
    if (code === 'quot') return '"'
    if (code === 'apos') return "'"
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const n = Number.parseInt(code.slice(2), 16)
      return Number.isFinite(n) ? String.fromCodePoint(n) : match
    }
    if (code.startsWith('#')) {
      const n = Number.parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : match
    }
    return match
  })
}

function colRefToIndex(ref: string): number {
  let col = 0
  for (let i = 0; i < ref.length; i++) {
    const ch = ref.charCodeAt(i)
    if (ch >= 65 && ch <= 90) {
      col = col * 26 + (ch - 64)
    } else if (ch >= 97 && ch <= 122) {
      col = col * 26 + (ch - 96)
    } else {
      break
    }
  }
  return col > 0 ? col - 1 : -1
}

function parseAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
  const m = re.exec(tag)
  return m ? (m[1] ?? m[2] ?? '') : null
}

function normalizeZipPath(target: string): string {
  let clean = target.replace(/\\/g, '/').replace(/^\/+/, '')
  if (clean.startsWith('xl/')) return clean
  if (clean.startsWith('../')) clean = clean.slice(3)
  return clean.startsWith('xl/') ? clean : `xl/${clean}`
}

function parseDimensionRows(ref: string): number | null {
  const parts = ref.split(':')
  const endRef = parts[1] ?? parts[0]
  if (!endRef) return null
  const m = /(\d+)$/.exec(endRef)
  return m ? Number.parseInt(m[1], 10) : null
}

function parseWorkbookSheets(workbookXml: string, relsXml: string): StreamSheetInfo[] {
  const relMap = new Map<string, string>()
  const relRe = /<Relationship\b[^>]*>/g
  let rm: RegExpExecArray | null
  while ((rm = relRe.exec(relsXml)) !== null) {
    const id = parseAttr(rm[0], 'Id')
    const target = parseAttr(rm[0], 'Target')
    if (id && target) {
      relMap.set(id, normalizeZipPath(target))
    }
  }

  const sheets: StreamSheetInfo[] = []
  const sheetRe = /<sheet\b[^>]*>/g
  let sm: RegExpExecArray | null
  while ((sm = sheetRe.exec(workbookXml)) !== null) {
    const name = decodeXmlEntities(parseAttr(sm[0], 'name') ?? '')
    const rId = parseAttr(sm[0], 'r:id') ?? parseAttr(sm[0], 'id')
    if (!name || !rId) continue
    const targetPath = relMap.get(rId)
    if (!targetPath) continue
    sheets.push({ name, targetPath, dimensionRowCount: null })
  }
  return sheets
}

function extractTextFromXmlFragment(xml: string): string {
  if (!xml.includes('<')) return decodeXmlEntities(xml)
  const parts: string[] = []
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g
  let m: RegExpExecArray | null
  while ((m = tRe.exec(xml)) !== null) {
    parts.push(decodeXmlEntities(m[1]))
  }
  return parts.join('')
}

function parseRowXml(rowInnerXml: string, sharedStrings: string[]): unknown[] {
  const row: unknown[] = []
  let pos = 0
  let nextImplicitCol = 0

  while (pos < rowInnerXml.length) {
    const cStart = rowInnerXml.indexOf('<c', pos)
    if (cStart === -1) break
    const afterC = rowInnerXml.charCodeAt(cStart + 2)
    // Ensure tag is <c ...> or <c> and not <col...>
    if (afterC !== 32 && afterC !== 62 && afterC !== 47) {
      pos = cStart + 2
      continue
    }

    const openEnd = rowInnerXml.indexOf('>', cStart)
    if (openEnd === -1) break
    const selfClosing = rowInnerXml.charCodeAt(openEnd - 1) === 47 // '/'
    const openTag = rowInnerXml.slice(cStart, openEnd + 1)

    const refAttr = parseAttr(openTag, 'r')
    const colIdx = refAttr ? colRefToIndex(refAttr) : nextImplicitCol
    nextImplicitCol = colIdx + 1

    if (selfClosing) {
      pos = openEnd + 1
      continue
    }

    const cEnd = rowInnerXml.indexOf('</c>', openEnd + 1)
    if (cEnd === -1) break
    const cellBody = rowInnerXml.slice(openEnd + 1, cEnd)
    pos = cEnd + 4

    const cellType = parseAttr(openTag, 't') ?? ''
    let val: unknown = null

    if (cellType === 'inlineStr') {
      val = extractTextFromXmlFragment(cellBody)
    } else {
      const vStart = cellBody.indexOf('<v')
      if (vStart !== -1) {
        const vOpenEnd = cellBody.indexOf('>', vStart)
        const vEnd = cellBody.indexOf('</v>', vOpenEnd + 1)
        if (vOpenEnd !== -1 && vEnd !== -1) {
          const rawV = cellBody.slice(vOpenEnd + 1, vEnd)
          if (cellType === 's') {
            const idx = Number.parseInt(rawV, 10)
            val = Number.isFinite(idx) ? (sharedStrings[idx] ?? '') : ''
          } else if (cellType === 'str' || cellType === 'e') {
            val = decodeXmlEntities(rawV)
          } else if (cellType === 'b') {
            val = rawV === '1'
          } else {
            const num = Number(rawV)
            val = Number.isFinite(num) ? num : decodeXmlEntities(rawV)
          }
        }
      }
    }

    if (colIdx >= 0) {
      while (row.length < colIdx) row.push(null)
      row[colIdx] = val
    }
  }

  return row
}

/**
 * Streams a single ZIP entry through fflate.Unzip in chunks to avoid materializing
 * multi-hundred-MB XML files as a single V8 string (which crashes above 512 MB).
 */
function streamZipEntries(
  bytes: Uint8Array,
  wantedPaths: Set<string>,
  onChunk: (path: string, chunk: Uint8Array, final: boolean) => void,
): void {
  const unzipper = new Unzip((file) => {
    const norm = file.name.replace(/\\/g, '/')
    if (!wantedPaths.has(norm)) return
    file.ondata = (err, data, final) => {
      if (err) throw err
      onChunk(norm, data, final)
    }
    file.start()
  })
  unzipper.register(UnzipInflate)

  // Feed in 2 MB slices so fflate inflates incrementally
  const CHUNK_SIZE = 2 * 1024 * 1024
  for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
    const end = Math.min(offset + CHUNK_SIZE, bytes.byteLength)
    const slice = bytes.subarray(offset, end)
    unzipper.push(slice, end >= bytes.byteLength)
  }
}

function loadSmallEntries(bytes: Uint8Array, paths: string[]): Map<string, string> {
  const wanted = new Set(paths)
  const decoders = new Map<string, TextDecoder>()
  const chunks = new Map<string, string[]>()

  streamZipEntries(bytes, wanted, (entryPath, data, final) => {
    let dec = decoders.get(entryPath)
    if (!dec) {
      dec = new TextDecoder('utf-8')
      decoders.set(entryPath, dec)
      chunks.set(entryPath, [])
    }
    if (data.byteLength > 0) {
      chunks.get(entryPath)!.push(dec.decode(data, { stream: !final }))
    } else if (final) {
      chunks.get(entryPath)!.push(dec.decode())
    }
  })

  const out = new Map<string, string>()
  for (const [k, parts] of chunks.entries()) {
    out.set(k, parts.join(''))
  }
  return out
}

function loadSharedStringsStreaming(bytes: Uint8Array): string[] {
  const sharedStrings: string[] = []
  const decoder = new TextDecoder('utf-8')
  let carry = ''

  streamZipEntries(bytes, new Set(['xl/sharedStrings.xml']), (_path, data, final) => {
    const text =
      data.byteLength > 0
        ? decoder.decode(data, { stream: !final })
        : final
          ? decoder.decode()
          : ''
    if (!text && !final) return

    let buf = carry + text
    let pos = 0
    while (true) {
      const siStart = buf.indexOf('<si', pos)
      if (siStart === -1) {
        // Keep trailing fragment in case '<si' was split across chunk boundary
        carry = buf.slice(Math.max(pos, buf.length - 16))
        break
      }
      const siOpenEnd = buf.indexOf('>', siStart)
      if (siOpenEnd === -1) {
        carry = buf.slice(siStart)
        break
      }
      if (buf.charCodeAt(siOpenEnd - 1) === 47) {
        sharedStrings.push('')
        pos = siOpenEnd + 1
        continue
      }
      const siEnd = buf.indexOf('</si>', siOpenEnd + 1)
      if (siEnd === -1) {
        carry = buf.slice(siStart)
        break
      }
      sharedStrings.push(extractTextFromXmlFragment(buf.slice(siOpenEnd + 1, siEnd)))
      pos = siEnd + 5
    }
    if (final) carry = ''
  })

  return sharedStrings
}

export interface StreamWorkbookHandle {
  sheets: StreamSheetInfo[]
  sharedStrings: string[]
  streamSheetRows: (
    sheetPath: string,
    opts: {
      maxRows?: number
      onDimension?: (rowCount: number) => void
      onRow: (rowIndex: number, cells: unknown[]) => void
    },
  ) => void
}

/**
 * Opens an .xlsx ArrayBuffer using streaming ZIP inflate so even 126 MB+ / 1,048,576-row
 * workbooks (whose sheet1.xml exceeds V8's 512 MB max string length) parse cleanly in a browser worker.
 */
export function openStreamingXlsx(buffer: ArrayBuffer): StreamWorkbookHandle {
  const bytes = new Uint8Array(buffer)
  const meta = loadSmallEntries(bytes, ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels'])
  const wbXml = meta.get('xl/workbook.xml') ?? ''
  const relsXml = meta.get('xl/_rels/workbook.xml.rels') ?? ''
  if (!wbXml) {
    throw new Error('Invalid .xlsx archive: missing xl/workbook.xml')
  }

  const sheets = parseWorkbookSheets(wbXml, relsXml)
  const sharedStrings = loadSharedStringsStreaming(bytes)

  const streamSheetRows: StreamWorkbookHandle['streamSheetRows'] = (sheetPath, opts) => {
    const decoder = new TextDecoder('utf-8')
    let carry = ''
    let rowCount = 0
    let stopped = false
    let dimChecked = false

    streamZipEntries(bytes, new Set([sheetPath]), (_path, data, final) => {
      if (stopped) return
      const text =
        data.byteLength > 0
          ? decoder.decode(data, { stream: !final })
          : final
            ? decoder.decode()
            : ''
      if (!text && !final) return

      const buf = carry + text

      if (!dimChecked) {
        const dimMatch = /<dimension\b[^>]*\bref="([^"]+)"/.exec(buf)
        if (dimMatch) {
          dimChecked = true
          const totalRows = parseDimensionRows(dimMatch[1])
          if (totalRows !== null) {
            opts.onDimension?.(totalRows)
          }
        } else if (buf.includes('<sheetData')) {
          dimChecked = true
        }
      }

      let pos = 0
      while (true) {
        if (opts.maxRows !== undefined && rowCount >= opts.maxRows) {
          stopped = true
          carry = ''
          return
        }
        const rStart = buf.indexOf('<row', pos)
        if (rStart === -1) {
          carry = buf.slice(Math.max(pos, buf.length - 16))
          break
        }
        const afterRow = buf.charCodeAt(rStart + 4)
        if (afterRow !== 32 && afterRow !== 62 && afterRow !== 47) {
          pos = rStart + 4
          continue
        }
        const openEnd = buf.indexOf('>', rStart)
        if (openEnd === -1) {
          carry = buf.slice(rStart)
          break
        }
        if (buf.charCodeAt(openEnd - 1) === 47) {
          opts.onRow(rowCount++, [])
          pos = openEnd + 1
          continue
        }
        const rEnd = buf.indexOf('</row>', openEnd + 1)
        if (rEnd === -1) {
          carry = buf.slice(rStart)
          break
        }
        const cells = parseRowXml(buf.slice(openEnd + 1, rEnd), sharedStrings)
        opts.onRow(rowCount++, cells)
        pos = rEnd + 6
      }

      if (final) carry = ''
    })
  }

  return { sheets, sharedStrings, streamSheetRows }
}
