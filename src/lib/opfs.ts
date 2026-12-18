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

interface StoredUploadRecord {
  meta: DatasetSheetMeta
  rows: CanonicalTradeRow[]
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
  } finally {
    await writable.close()
  }
}

async function opfsRead(name: string): Promise<Uint8Array | null> {
  try {
    const dir = await getOpfsSubdir()
    const handle = await dir.getFileHandle(name)
    const file = await handle.getFile()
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
  if (hasOpfs()) {
    try {
      return await opfsListKeys()
    } catch {
      // Fallback
    }
  }
  try {
    return await idbListKeys()
  } catch {
    return []
  }
}

function safeFileKey(sheetId: string): string {
  return `${UPLOAD_PREFIX}${sheetId.replace(/[^a-zA-Z0-9_-]/g, '_')}.enc`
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
  const record: StoredUploadRecord = { meta, rows }
  const payload = await encryptLocalData(uploadsKey, AAD_UPLOADS, record)
  await writeBlob(safeFileKey(meta.id), payload)
}

/**
 * Loads and decrypts all locally persisted uploaded workbook sheets.
 */
export async function loadEncryptedUploadSheets(
  uploadsKey: CryptoKey,
): Promise<StoredUploadRecord[]> {
  const keys = await listBlobKeys()
  const uploadKeys = keys.filter((k) => k.startsWith(UPLOAD_PREFIX) && k.endsWith('.enc'))
  const results: StoredUploadRecord[] = []

  for (const key of uploadKeys) {
    const blob = await readBlob(key)
    if (!blob) continue
    try {
      const parsed = (await decryptLocalData(uploadsKey, AAD_UPLOADS, blob)) as StoredUploadRecord
      if (parsed && parsed.meta && Array.isArray(parsed.rows)) {
        results.push(parsed)
      }
    } catch {
      // Skip corrupted or mismatched-key local blobs
    }
  }

  return results
}

/**
 * Deletes a locally persisted encrypted upload sheet.
 */
export async function deleteEncryptedUploadSheet(sheetId: string): Promise<void> {
  await deleteBlob(safeFileKey(sheetId))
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
