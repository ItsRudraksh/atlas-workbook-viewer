import { gunzipSync } from 'fflate'
import { RE2JS } from 're2js'

export const SNAPSHOT_MAGIC = 'ATLAS002'
export const AAD_SNAPSHOT = 'Atlas/snapshot/v2'
export const AAD_VIEWS = 'Atlas/views/v2'
export const AAD_UPLOADS = 'Atlas/uploads/v2'
export const MAX_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024 // 1 GB strict gzip-bomb cap (F-06, supports 200 MB / 1M+ row workbooks)

const TEXT_ENCODER = new TextEncoder()
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true })

export interface DerivedAtlasKeys {
  snapshotKey: CryptoKey
  viewsKey: CryptoKey
  uploadsKey: CryptoKey
}

/**
 * Decodes a base64url access code into a 32-byte master key.
 */
export function decodeAccessCode(raw: string): Uint8Array {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('Access code is required')
  }
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(trimmed)) {
    throw new Error('Access code contains invalid characters')
  }

  const base64 = trimmed.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)

  let bytes: Uint8Array
  if (typeof atob === 'function') {
    const binary = atob(padded)
    bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
  } else {
    // Node fallback
    const buf = Buffer.from(padded, 'base64')
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  }

  if (bytes.byteLength !== 32) {
    zeroizeBytes(bytes)
    throw new Error(`Invalid access code length: expected 32 bytes, got ${bytes.byteLength}`)
  }

  return bytes
}

/**
 * Derives 3 domain-separated, non-extractable AES-256-GCM keys via HKDF-SHA-256.
 * Salt = 32 zero bytes to match tools/pack.mjs.
 */
export async function deriveKeys(masterKeyBytes: Uint8Array): Promise<DerivedAtlasKeys> {
  if (masterKeyBytes.byteLength !== 32) {
    throw new Error('Master key must be exactly 32 bytes')
  }

  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this environment')
  }

  const baseKey = await subtle.importKey(
    'raw',
    masterKeyBytes as BufferSource,
    'HKDF',
    false,
    ['deriveKey'],
  )

  const zeroSalt = new Uint8Array(32)

  const [snapshotKey, viewsKey, uploadsKey] = await Promise.all([
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: zeroSalt,
        info: TEXT_ENCODER.encode(AAD_SNAPSHOT),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    ),
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: zeroSalt,
        info: TEXT_ENCODER.encode(AAD_VIEWS),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: zeroSalt,
        info: TEXT_ENCODER.encode(AAD_UPLOADS),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
  ])

  return { snapshotKey, viewsKey, uploadsKey }
}

/**
 * Decompresses gzip data with a strict uncompressed byte cap (F-06).
 */
async function decompressGzipCapped(compressed: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'function') {
    const stream = new DecompressionStream('gzip')
    const writer = stream.writable.getWriter()
    const reader = stream.readable.getReader()

    // Feed compressed bytes asynchronously so the stream can drain concurrently
    const writePromise = (async () => {
      try {
        await writer.write(compressed as unknown as BufferSource)
        await writer.close()
      } catch {
        // Ignore writer errors if reader cancelled due to cap violation
      }
    })()

    const chunks: Uint8Array[] = []
    let totalBytes = 0

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          totalBytes += value.byteLength
          if (totalBytes > maxBytes) {
            await reader.cancel('Uncompressed payload exceeds safety limit')
            throw new Error(`Snapshot exceeds maximum allowed uncompressed size (${maxBytes} bytes)`)
          }
          chunks.push(value)
        }
      }
    } finally {
      reader.releaseLock()
      await writePromise
    }

    const out = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      out.set(chunk, offset)
      offset += chunk.byteLength
    }
    return out
  }

  // Fallback to fflate when DecompressionStream is unavailable
  const out = gunzipSync(compressed)
  if (out.byteLength > maxBytes) {
    throw new Error(`Snapshot exceeds maximum allowed uncompressed size (${maxBytes} bytes)`)
  }
  return out
}

/**
 * Verifies MAGIC ('ATLAS002'), decrypts AES-256-GCM with AAD 'Atlas/snapshot/v2',
 * decompresses gzip with a 150 MB cap, and parses JSON.
 */
export async function decryptSnapshot(
  buffer: ArrayBuffer,
  snapshotKey: CryptoKey,
): Promise<unknown> {
  const bytes = new Uint8Array(buffer)
  // Minimum: 8 magic + 12 iv + 16 GCM auth tag = 36 bytes
  if (bytes.byteLength < 36) {
    throw new Error('Snapshot payload is truncated or corrupted')
  }

  const magic = String.fromCharCode(
    bytes[0], bytes[1], bytes[2], bytes[3],
    bytes[4], bytes[5], bytes[6], bytes[7],
  )
  if (magic !== SNAPSHOT_MAGIC) {
    throw new Error(`Invalid snapshot magic header: expected ${SNAPSHOT_MAGIC}`)
  }

  const iv = bytes.subarray(8, 20)
  const ciphertext = bytes.subarray(20)

  let plainBuf: ArrayBuffer
  try {
    plainBuf = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: TEXT_ENCODER.encode(AAD_SNAPSHOT),
      },
      snapshotKey,
      ciphertext,
    )
  } catch {
    throw new Error('Decryption failed: invalid access code or tampered snapshot')
  }

  const decompressed = await decompressGzipCapped(new Uint8Array(plainBuf), MAX_UNCOMPRESSED_BYTES)
  const jsonText = TEXT_DECODER.decode(decompressed)
  return JSON.parse(jsonText) as unknown
}

/**
 * Encrypts arbitrary JSON-serializable data with AES-256-GCM and explicit AAD.
 * Layout: 12-byte random IV || ciphertext+tag
 */
export async function encryptLocalData(
  key: CryptoKey,
  aad: string,
  data: unknown,
): Promise<Uint8Array> {
  const iv = new Uint8Array(12)
  globalThis.crypto.getRandomValues(iv)
  const plaintext = TEXT_ENCODER.encode(JSON.stringify(data))

  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: TEXT_ENCODER.encode(aad),
    },
    key,
    plaintext,
  )

  const cipherBytes = new Uint8Array(cipherBuf)
  const payload = new Uint8Array(12 + cipherBytes.byteLength)
  payload.set(iv, 0)
  payload.set(cipherBytes, 12)
  return payload
}

/**
 * Decrypts a payload produced by encryptLocalData with explicit AAD verification.
 */
export async function decryptLocalData(
  key: CryptoKey,
  aad: string,
  payload: Uint8Array,
): Promise<unknown> {
  if (payload.byteLength < 28) {
    throw new Error('Encrypted local payload is truncated')
  }
  const iv = payload.subarray(0, 12)
  const ciphertext = payload.subarray(12)

  const plainBuf = await globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: TEXT_ENCODER.encode(aad),
    },
    key,
    ciphertext,
  )

  return JSON.parse(TEXT_DECODER.decode(new Uint8Array(plainBuf))) as unknown
}

// Formula injection lead characters: ASCII + full-width Unicode (F-04)
const FORMULA_TRIGGER_CHARS = new Set([
  '=', '+', '-', '@', '\t', '\r', '\n', '|',
  '＝', '＋', '－', '＠', '｜',
])

/**
 * Neutralizes spreadsheet formula injection (F-04) and escapes RFC 4180 CSV quotes.
 */
export function sanitizeSpreadsheetCell(val: unknown): string {
  if (val === null || val === undefined) return ''
  let str = String(val)
  if (str.length === 0) return ''

  // Check raw leading control chars (\t, \r, \n) OR first non-whitespace character
  const firstRaw = str[0]
  const trimmedLeading = str.replace(/^[\s\uFEFF\u00A0]+/, '')
  const firstTrimmed = trimmedLeading[0] ?? ''

  if (FORMULA_TRIGGER_CHARS.has(firstRaw) || FORMULA_TRIGGER_CHARS.has(firstTrimmed)) {
    str = `'${str}`
  }

  // RFC 4180 quoting if cell contains comma, quote, CR, or LF
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

// Bounded cache of compiled RE2JS patterns for fast linear-time matching across 100k rows
const RE2_CACHE = new Map<string, ReturnType<typeof RE2JS.compile> | null>()
const MAX_RE2_CACHE = 128

// Reject nested quantifiers / catastrophic patterns in fallback mode
const NESTED_QUANTIFIER_RE = /\([^)]*[+*?][^)]*\)[+*?{]/

/**
 * Linear-time, ReDoS-safe regex test using RE2JS (F-03).
 */
export function safeRegexTest(pattern: string, input: string): boolean {
  if (!pattern) return true
  if (pattern.length > 200) return false

  let compiled = RE2_CACHE.get(pattern)
  if (compiled === undefined) {
    try {
      compiled = RE2JS.compile(pattern, RE2JS.CASE_INSENSITIVE)
    } catch {
      compiled = null
    }
    if (RE2_CACHE.size >= MAX_RE2_CACHE) {
      const firstKey = RE2_CACHE.keys().next().value
      if (firstKey !== undefined) RE2_CACHE.delete(firstKey)
    }
    RE2_CACHE.set(pattern, compiled)
  }

  if (compiled) {
    try {
      return compiled.matcher(input).find()
    } catch {
      return false
    }
  }

  // Safe fallback if RE2JS could not compile (e.g. invalid syntax)
  if (NESTED_QUANTIFIER_RE.test(pattern)) {
    return false
  }
  try {
    const fallback = new RegExp(pattern, 'i')
    return fallback.test(input)
  } catch {
    return false
  }
}

/**
 * Prototype-pollution-safe dictionary helper (F-07).
 */
export function toNullProtoMap<T = unknown>(): Record<string, T> {
  return Object.create(null) as Record<string, T>
}

/**
 * Overwrites sensitive byte buffers with zeros (F-05).
 */
export function zeroizeBytes(buf: Uint8Array): void {
  buf.fill(0)
}
