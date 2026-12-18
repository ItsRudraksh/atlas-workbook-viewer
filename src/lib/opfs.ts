import { AAD_UPLOADS, AAD_VIEWS, decryptLocalData, encryptLocalData } from '@/lib/security'
import type {
  AuditTrailEntry,
  CanonicalTradeRow,
  DatasetSheetMeta,
  PortfolioProduct,
  SavedView,
} from '@/types/atlas'

const IDB_NAME = 'atlas_encrypted_store_v1'
const IDB_STORE = 'blobs'
const OPFS_DIR = 'atlas_v1_encrypted'

const VIEWS_KEY = 'saved_views.enc'
const PORTFOLIO_KEY = 'portfolio_catalog.enc'
const AUDIT_KEY = 'audit_trail.enc'
const UPLOAD_PREFIX = 'upload_'
const UPLOAD_MANIFEST_SUFFIX = '.manifest'
const UPLOAD_CHUNK_ROWS = 4096

interface StoredUploadRecord {
  meta: DatasetSheetMeta
  rows: CanonicalTradeRow[]
}

interface StoredUploadManifest {
  meta: DatasetSheetMeta
  rowCount: number
}

function hasOpfs(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function'
  )
}

async function getOpfsSubdir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(OPFS_DIR, { create: true })
}

async function opfsWrite(name: string, data: Uint8Array): Promise<void> {
  const dir = await getOpfsSubdir()
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  try {
    await writable.write(data as unknown as BufferSource)
    await writable.close()
  } catch (err) {
    await writable.abort().catch(() => undefined)
    throw err
  }
}

async function opfsRead(name: string): Promise<Uint8Array | null> {
  try {
    const dir = await getOpfsSubdir()
    const handle = await dir.getFileHandle(name)
    const file = await handle.getFile()
    if (file.size === 0) return null
    const buf = await file.arrayBuffer()
    return new Uint8Array(buf)
  } catch {
    return null
  }
}

async function opfsDelete(name: string): Promise<void> {
  try {
    const dir = await getOpfsSubdir()
    await dir.removeEntry(name)
  } catch {
    // Ignore missing entry
  }
}

async function opfsListKeys(): Promise<string[]> {
  try {
    const dir = await getOpfsSubdir()
    const keys: string[] = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const [name] of (dir as any).entries()) {
      keys.push(String(name))
    }
    return keys
  } catch {
    return []
  }
}

// IndexedDB fallback for environments without OPFS
function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Neither OPFS nor IndexedDB is available'))
      return
    }
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

async function idbWrite(key: string, data: Uint8Array): Promise<void> {
  const db = await openIdb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).put(data, key)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error)
    }
  })
}

async function idbRead(key: string): Promise<Uint8Array | null> {
  const db = await openIdb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).get(key)
    req.onsuccess = () => {
      db.close()
      const val = req.result
      resolve(val instanceof Uint8Array ? val : null)
    }
    req.onerror = () => {
      db.close()
      reject(req.error)
    }
  })
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).delete(key)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error)
    }
  })
}

async function idbListKeys(): Promise<string[]> {
  const db = await openIdb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).getAllKeys()
    req.onsuccess = () => {
      db.close()
      resolve((req.result as IDBValidKey[]).map(String))
    }
    req.onerror = () => {
      db.close()
      reject(req.error)
    }
  })
}

async function writeBlob(key: string, data: Uint8Array): Promise<void> {
  if (hasOpfs()) {
    try {
      await opfsWrite(key, data)
      return
    } catch {
      // Fallback to IndexedDB
    }
  }
  await idbWrite(key, data)
}

async function readBlob(key: string): Promise<Uint8Array | null> {
  if (hasOpfs()) {
    try {
      const res = await opfsRead(key)
      if (res) return res
    } catch {
      // Fallback to IndexedDB
    }
  }
  try {
    return await idbRead(key)
  } catch {
    return null
  }
}

async function deleteBlob(key: string): Promise<void> {
  if (hasOpfs()) {
    await opfsDelete(key)
  }
  try {
    await idbDelete(key)
  } catch {
    // Ignore
  }
}

async function listBlobKeys(): Promise<string[]> {
  const [opfsKeys, idbKeys] = await Promise.all([
    hasOpfs() ? opfsListKeys() : [],
    idbListKeys().catch(() => []),
  ])
  return [...new Set([...opfsKeys, ...idbKeys])]
}

function safeFileKey(sheetId: string): string {
  return `${UPLOAD_PREFIX}${sheetId.replace(/[^a-zA-Z0-9_-]/g, '_')}.enc`
}

function uploadRecordKey(key: string): string | null {
  if (!key.startsWith(UPLOAD_PREFIX)) return null
  if (key.endsWith('.enc')) return key
  const separator = key.indexOf('.enc.')
  if (separator < 0 || !key.endsWith(UPLOAD_MANIFEST_SUFFIX)) return null
  return key.slice(0, separator + 4)
}

async function deleteUploadRecord(key: string, keys: string[]): Promise<void> {
  await deleteBlob(key)
  if (key.endsWith(UPLOAD_MANIFEST_SUFFIX)) {
    const chunkPrefix = `${key}.`
    for (const chunkKey of keys) {
      if (chunkKey.startsWith(chunkPrefix)) await deleteBlob(chunkKey)
    }
  }
}

/**
 * Encrypts and persists saved views using viewsKey (AES-256-GCM + AAD).
 */
export async function saveEncryptedViews(viewsKey: CryptoKey, views: SavedView[]): Promise<void> {
  const payload = await encryptLocalData(viewsKey, AAD_VIEWS, views)
  await writeBlob(VIEWS_KEY, payload)
}

/**
 * Loads and decrypts saved views. Returns [] if absent or unreadable.
 */
export async function loadEncryptedViews(viewsKey: CryptoKey): Promise<SavedView[]> {
  const blob = await readBlob(VIEWS_KEY)
  if (!blob) return []
  try {
    const parsed = await decryptLocalData(viewsKey, AAD_VIEWS, blob)
    return Array.isArray(parsed) ? (parsed as SavedView[]) : []
  } catch {
    return []
  }
}

/**
 * Encrypts and persists an uploaded workbook sheet using uploadsKey (AES-256-GCM + AAD).
 */
export async function saveEncryptedUploadSheet(
  uploadsKey: CryptoKey,
  meta: DatasetSheetMeta,
  rows: CanonicalTradeRow[],
): Promise<void> {
  const recordKey = safeFileKey(meta.id)
  const previousKeys = await listBlobKeys()
  const manifestKey = `${recordKey}.${Date.now()}-${globalThis.crypto.randomUUID()}${UPLOAD_MANIFEST_SUFFIX}`
  const writtenKeys: string[] = []
  try {
    for (let offset = 0; offset < rows.length; offset += UPLOAD_CHUNK_ROWS) {
      const chunkKey = `${manifestKey}.${offset / UPLOAD_CHUNK_ROWS}`
      const chunk = rows.slice(offset, offset + UPLOAD_CHUNK_ROWS)
      const payload = await encryptLocalData(uploadsKey, `${AAD_UPLOADS}:${chunkKey}`, chunk)
      writtenKeys.push(chunkKey)
      await writeBlob(chunkKey, payload)
    }

    const manifest: StoredUploadManifest = { meta, rowCount: rows.length }
    const payload = await encryptLocalData(uploadsKey, `${AAD_UPLOADS}:${manifestKey}`, manifest)
    // Publish the manifest only after every chunk has been stored.
    writtenKeys.push(manifestKey)
    await writeBlob(manifestKey, payload)
  } catch (err) {
    for (const key of writtenKeys) await deleteBlob(key)
    throw err
  }

  for (const key of previousKeys) {
    if (uploadRecordKey(key) === recordKey) await deleteUploadRecord(key, previousKeys)
  }
}

async function readUploadRecord(uploadsKey: CryptoKey, key: string): Promise<StoredUploadRecord | null> {
  const blob = await readBlob(key)
  if (!blob) return null
  if (!key.endsWith(UPLOAD_MANIFEST_SUFFIX)) {
    const record = (await decryptLocalData(uploadsKey, AAD_UPLOADS, blob)) as StoredUploadRecord
    return record?.meta && Array.isArray(record.rows) ? record : null
  }

  const manifest = (await decryptLocalData(uploadsKey, `${AAD_UPLOADS}:${key}`, blob)) as StoredUploadManifest
  if (!manifest?.meta || !Number.isSafeInteger(manifest.rowCount) || manifest.rowCount < 0) return null
  const rows: CanonicalTradeRow[] = []
  for (let offset = 0; offset < manifest.rowCount; offset += UPLOAD_CHUNK_ROWS) {
    const chunkKey = `${key}.${offset / UPLOAD_CHUNK_ROWS}`
    const chunkBlob = await readBlob(chunkKey)
    if (!chunkBlob) return null
    const chunk = await decryptLocalData(uploadsKey, `${AAD_UPLOADS}:${chunkKey}`, chunkBlob)
    if (!Array.isArray(chunk) || chunk.length !== Math.min(manifest.rowCount - offset, UPLOAD_CHUNK_ROWS)) return null
    for (const row of chunk) rows.push(row as CanonicalTradeRow)
  }
  return { meta: manifest.meta, rows }
}

/**
 * Loads and decrypts all locally persisted uploaded workbook sheets.
 */
export async function loadEncryptedUploadSheets(
  uploadsKey: CryptoKey,
): Promise<StoredUploadRecord[]> {
  const keys = await listBlobKeys()
  const uploadKeys = new Map<string, string[]>()
  const results: StoredUploadRecord[] = []

  for (const key of keys) {
    const recordKey = uploadRecordKey(key)
    if (!recordKey) continue
    const versions = uploadKeys.get(recordKey) ?? []
    versions.push(key)
    uploadKeys.set(recordKey, versions)
  }

  for (const versions of uploadKeys.values()) {
    for (const key of versions.sort().reverse()) {
      try {
        const record = await readUploadRecord(uploadsKey, key)
        if (!record) continue
        results.push(record)
        break
      } catch {
        // Skip corrupted or mismatched-key local blobs.
      }
    }
  }

  return results
}

/**
 * Deletes a locally persisted encrypted upload sheet.
 */
export async function deleteEncryptedUploadSheet(sheetId: string): Promise<void> {
  const recordKey = safeFileKey(sheetId)
  const keys = await listBlobKeys()
  for (const key of keys) {
    if (uploadRecordKey(key) === recordKey) await deleteUploadRecord(key, keys)
  }
}

/**
 * Encrypts and persists custom portfolio catalog using viewsKey (AES-256-GCM + AAD).
 */
export async function saveEncryptedPortfolioCatalog(
  viewsKey: CryptoKey,
  catalog: PortfolioProduct[],
): Promise<void> {
  const payload = await encryptLocalData(viewsKey, AAD_VIEWS, catalog)
  await writeBlob(PORTFOLIO_KEY, payload)
}

/**
 * Loads and decrypts custom portfolio catalog. Returns null if absent or unreadable.
 */
export async function loadEncryptedPortfolioCatalog(
  viewsKey: CryptoKey,
): Promise<PortfolioProduct[] | null> {
  const blob = await readBlob(PORTFOLIO_KEY)
  if (!blob) return null
  try {
    const parsed = await decryptLocalData(viewsKey, AAD_VIEWS, blob)
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as PortfolioProduct[]) : null
  } catch {
    return null
  }
}

/**
 * Deletes the persisted custom portfolio catalog so defaults apply.
 */
export async function deleteEncryptedPortfolioCatalog(): Promise<void> {
  await deleteBlob(PORTFOLIO_KEY)
}

/**
 * Encrypts and persists the click-through audit trail using viewsKey (AES-256-GCM + AAD).
 */
export async function saveEncryptedAuditTrail(
  viewsKey: CryptoKey,
  entries: AuditTrailEntry[],
): Promise<void> {
  const payload = await encryptLocalData(viewsKey, AAD_VIEWS, entries)
  await writeBlob(AUDIT_KEY, payload)
}

/**
 * Loads and decrypts the persisted audit trail. Returns [] if absent or unreadable.
 */
export async function loadEncryptedAuditTrail(
  viewsKey: CryptoKey,
): Promise<AuditTrailEntry[]> {
  const blob = await readBlob(AUDIT_KEY)
  if (!blob) return []
  try {
    const parsed = await decryptLocalData(viewsKey, AAD_VIEWS, blob)
    return Array.isArray(parsed) ? (parsed as AuditTrailEntry[]) : []
  } catch {
    return []
  }
}

/**
 * Deletes the persisted encrypted audit trail.
 */
export async function deleteEncryptedAuditTrail(): Promise<void> {
  await deleteBlob(AUDIT_KEY)
}
