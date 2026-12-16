// Only the encrypted package crosses the network. Neither the code nor query terms are sent.
let worker,
  nextId = 0,
  key,
  idle,
  snapshot
const requests = new Map()
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const VIEW_AAD = encoder.encode('Atlas/saved-views/v1')
function onFailure() {
  for (const { reject } of requests.values())
    reject(Error('The analytics worker stopped. Reload to unlock again.'))
  requests.clear()
  worker?.terminate()
  worker = null
}
export function api(path, data, signal) {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
  if (!worker) return Promise.reject(Error('This workspace is locked. Reload to unlock it again.'))
  return new Promise((resolve, reject) => {
    const id = ++nextId
    const cancel = () => {
      requests.delete(id)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', cancel, { once: true })
    requests.set(id, { resolve, reject, done: () => signal?.removeEventListener('abort', cancel) })
    worker.postMessage({ id, path, data }, path === 'init' ? [data] : [])
  })
}
export function lock() {
  onFailure()
  key = null
  document.getElementById('root').replaceChildren()
  location.reload()
}
function restartTimer() {
  if (!key) return
  clearTimeout(idle)
  idle = setTimeout(lock, 30 * 60 * 1000)
}
function fromBase64(s) {
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
}
function toBase64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
export async function saveLocal(views) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: VIEW_AAD },
    key,
    encoder.encode(JSON.stringify(views)),
  )
  localStorage.setItem('atlas.saved.' + snapshot, toBase64(iv) + '.' + toBase64(new Uint8Array(cipher)))
}
export async function readLocal() {
  const raw = localStorage.getItem('atlas.saved.' + snapshot)
  if (!raw) return []
  const [iv, cipher] = raw.split('.').map(fromBase64)
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: VIEW_AAD },
    key,
    cipher,
  )
  return JSON.parse(decoder.decode(bytes))
}
export async function unlock(input, progress) {
  if (!crypto?.subtle || !window.DecompressionStream)
    throw Error('Open the HTTPS link in a current version of Chrome, Firefox, Safari or Edge.')
  const code = input.replace(/\s/g, '')
  if (!/^[A-Za-z0-9_-]{43}$/.test(code))
    throw Error('Paste the complete 43-character access code from the person who shared this link.')
  const raw = fromBase64(code)
  if (toBase64(raw).replaceAll('+', '-').replaceAll('/', '_').slice(0, -1) !== code)
    throw Error('This access code is invalid. Check the last character and try again.')
  const trial = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, [
    'decrypt',
    'encrypt',
  ])
  raw.fill(0)
  progress('Opening encrypted file…')
  let bytes
  try {
    const r = await fetch('/snapshot.bin', {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!r.ok) throw Error('HTTP ' + r.status)
    bytes = new Uint8Array(await r.arrayBuffer())
  } catch (e) {
    throw Error('Could not download the encrypted file. Check the connection and retry. ' + e.message)
  }
  if (decoder.decode(bytes.subarray(0, 8)) !== 'ATLAS001')
    throw Error('The published file is incomplete. Ask the owner to republish it.')
  let data
  try {
    data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(8, 20), additionalData: bytes.slice(0, 8) },
      trial,
      bytes.subarray(20),
    )
  } catch {
    throw Error('This code could not unlock the file. Check the code or request the latest one.')
  }
  progress('Preparing the workspace…')
  worker = new Worker('/static/worker.js', { type: 'module' })
  worker.onerror = onFailure
  worker.onmessageerror = onFailure
  worker.onmessage = ({ data: { id, error, value } }) => {
    const req = requests.get(id)
    if (!req) return
    requests.delete(id)
    req.done()
    if (error) req.reject(Error(error))
    else req.resolve(value)
  }
  try {
    await api('init', data)
  } catch (e) {
    onFailure()
    throw e
  }
  key = trial
  snapshot = toBase64(bytes.slice(8, 20))
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
    window.addEventListener(event, restartTimer, { passive: true })
  window.addEventListener(
    'pagehide',
    () => {
      document.getElementById('root').replaceChildren()
      onFailure()
      key = null
    },
    { once: true },
  )
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  restartTimer()
}
