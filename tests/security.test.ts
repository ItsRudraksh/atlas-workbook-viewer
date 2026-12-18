import { webcrypto } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { gzipSync } from 'fflate'
import {
  AAD_SNAPSHOT,
  AAD_UPLOADS,
  AAD_VIEWS,
  SNAPSHOT_MAGIC,
  decodeAccessCode,
  decryptLocalData,
  decryptSnapshot,
  deriveKeys,
  encryptLocalData,
  safeRegexTest,
  sanitizeSpreadsheetCell,
  toNullProtoMap,
  zeroizeBytes,
} from '@/lib/security'
import { extractIndianState } from '@/lib/schema'

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

function randomMasterCode(): string {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  return Buffer.from(bytes).toString('base64url')
}

async function buildFakeSnapshot(masterBytes: Uint8Array, obj: unknown): Promise<ArrayBuffer> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    masterBytes as BufferSource,
    'HKDF',
    false,
    ['deriveKey'],
  )
  const encKey = await globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode(AAD_SNAPSHOT),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const gz = gzipSync(new TextEncoder().encode(JSON.stringify(obj)))
  const iv = new Uint8Array(12)
  globalThis.crypto.getRandomValues(iv)
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(AAD_SNAPSHOT) },
      encKey,
      gz,
    ),
  )
  const magic = new TextEncoder().encode(SNAPSHOT_MAGIC)
  const out = new Uint8Array(magic.byteLength + iv.byteLength + ct.byteLength)
  out.set(magic, 0)
  out.set(iv, 8)
  out.set(ct, 20)
  return out.buffer
}

describe('Atlas V1 Security Layer (F-01 – F-08)', () => {
  it('decodes valid 32-byte base64url access codes and rejects invalid inputs', () => {
    const code = randomMasterCode()
    const bytes = decodeAccessCode(`  ${code} \n `)
    expect(bytes.byteLength).toBe(32)

    expect(() => decodeAccessCode('')).toThrow()
    expect(() => decodeAccessCode('short')).toThrow()
    expect(() => decodeAccessCode('not valid base64url!!!')).toThrow()

    zeroizeBytes(bytes)
    expect(bytes.every((b) => b === 0)).toBe(true)
  })

  it('enforces HKDF domain separation and non-extractable keys (F-01/F-02)', async () => {
    const master = decodeAccessCode(randomMasterCode())
    const { snapshotKey, viewsKey, uploadsKey } = await deriveKeys(master)

    expect(snapshotKey.extractable).toBe(false)
    expect(snapshotKey.usages).toEqual(['decrypt'])
    expect(viewsKey.extractable).toBe(false)
    expect(uploadsKey.extractable).toBe(false)

    // Encrypt with viewsKey, verify uploadsKey cannot decrypt it
    const encrypted = await encryptLocalData(viewsKey, AAD_VIEWS, { hello: 'world' })
    const decrypted = await decryptLocalData(viewsKey, AAD_VIEWS, encrypted)
    expect(decrypted).toEqual({ hello: 'world' })

    // Wrong key must fail
    await expect(decryptLocalData(uploadsKey, AAD_VIEWS, encrypted)).rejects.toThrow()
    // Wrong AAD must fail
    await expect(decryptLocalData(viewsKey, AAD_UPLOADS, encrypted)).rejects.toThrow()
    // Tampered ciphertext/tag must fail
    const tampered = new Uint8Array(encrypted)
    tampered[tampered.length - 1] ^= 0xff
    await expect(decryptLocalData(viewsKey, AAD_VIEWS, tampered)).rejects.toThrow()
  })

  it('decrypts valid ATLAS002 snapshots and rejects tampered header/tag', async () => {
    const master = decodeAccessCode(randomMasterCode())
    const { snapshotKey } = await deriveKeys(master)
    const buf = await buildFakeSnapshot(master, { version: 2, sheets: [] })

    const parsed = await decryptSnapshot(buf, snapshotKey)
    expect(parsed).toEqual({ version: 2, sheets: [] })

    // Tampered magic header
    const badMagic = new Uint8Array(buf.slice(0))
    badMagic[0] = 65 + 1 // 'B'TLAS002
    await expect(decryptSnapshot(badMagic.buffer, snapshotKey)).rejects.toThrow(/magic/i)

    // Tampered auth tag
    const badTag = new Uint8Array(buf.slice(0))
    badTag[badTag.length - 1] ^= 0x01
    await expect(decryptSnapshot(badTag.buffer, snapshotKey)).rejects.toThrow()
  })

  it('neutralizes CSV/Excel formula injection including ASCII and full-width Unicode (F-04)', () => {
    expect(sanitizeSpreadsheetCell('=CMD|\' /C calc\'!A0')).toMatch(/^'=/)
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1")
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3")
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(sanitizeSpreadsheetCell('|cmd')).toBe("'|cmd")
    expect(sanitizeSpreadsheetCell('   =HYPERLINK("http://evil")')).toBe('"\'   =HYPERLINK(""http://evil"")"')
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1")
    // Full-width Unicode triggers
    expect(sanitizeSpreadsheetCell('＝1+1')).toBe("'＝1+1")
    expect(sanitizeSpreadsheetCell('＋1+1')).toBe("'＋1+1")
    expect(sanitizeSpreadsheetCell('－1+1')).toBe("'－1+1")
    expect(sanitizeSpreadsheetCell('＠SUM(A1)')).toBe("'＠SUM(A1)")
    expect(sanitizeSpreadsheetCell('｜cmd')).toBe("'｜cmd")
    // Normal text & RFC 4180 quoting
    expect(sanitizeSpreadsheetCell('THIOCOLCHICOSIDE')).toBe('THIOCOLCHICOSIDE')
    expect(sanitizeSpreadsheetCell('ACME, "PHARMA"')).toBe('"ACME, ""PHARMA"""')
  })

  it('executes regex and Indian state extraction in linear time without ReDoS (F-03)', () => {
    const evilInput = 'a'.repeat(50_000) + '!'
    const t0 = performance.now()
    const matched = safeRegexTest('(a+)+$', evilInput)
    const dt = performance.now() - t0
    expect(matched).toBe(false)
    expect(dt).toBeLessThan(200)

    expect(safeRegexTest('thiocolchicoside|colchicine', 'THIOCOLCHICOSIDE EP/USP')).toBe(true)

    // Adversarial address input for extractIndianState
    const hugeAddr = 'PLOT 1 '.repeat(10_000) + 'HYDERABAD 500032'
    const t1 = performance.now()
    extractIndianState(hugeAddr)
    expect(performance.now() - t1).toBeLessThan(50)
  })

  it('prevents prototype pollution via null-prototype maps (F-07)', () => {
    const map = toNullProtoMap<number>()
    expect(Object.getPrototypeOf(map)).toBeNull()
    expect('__proto__' in map).toBe(false)
    expect('constructor' in map).toBe(false)
    expect('toString' in map).toBe(false)
    map['__proto__'] = 42
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(map['__proto__']).toBe(42)
  })
})
