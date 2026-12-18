/**
 * Atlas Platform V2 — Optional Netlify Edge Function Gate for `/snapshot.bin`
 *
 * PURPOSE:
 * Adds a server-side defense-in-depth gate in front of `/snapshot.bin` so
 * unauthenticated HTTP clients cannot download the encrypted snapshot blob
 * without first passing a session challenge.
 *
 * SETUP:
 * 1. Compute SHA-256 hex of your deployment passphrase or access code:
 *      node -e "const c=require('crypto'); console.log(c.createHash('sha256').update(process.argv[1]).digest('hex'))" "YOUR_SECRET"
 * 2. Set the following environment variables in Netlify Site Settings:
 *      ATLAS_ACCESS_HASH   = <64-char hex SHA-256 hash of your gate secret>
 *      ATLAS_COOKIE_SECRET = <optional 32+ char random HMAC signing secret; defaults to ATLAS_ACCESS_HASH>
 * 3. Configure netlify.toml:
 *      [[edge_functions]]
 *        path = "/snapshot.bin"
 *        function = "atlas-gate"
 *      [[edge_functions]]
 *        path = "/api/atlas-auth"
 *        function = "atlas-gate"
 * 4. POST `{ "token": "<secret>" }` to `/api/atlas-auth` to mint the signed
 *    `HttpOnly; Secure; SameSite=Strict` cookie before fetching `/snapshot.bin`.
 */

// Minimal Deno/Netlify Edge runtime declarations so local Vite TypeScript builds stay clean
declare const Deno: {
  env: {
    get(key: string): string | undefined
  }
}

interface NetlifyEdgeContext {
  next: () => Promise<Response>
  cookies: {
    get: (name: string) => string | undefined
  }
}

const COOKIE_NAME = 'atlas_gate_session'
const SESSION_TTL_SEC = 60 * 60 * 8 // 8 hours
const ENCODER = new TextEncoder()

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', ENCODER.encode(input))
  return toHex(digest)
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, ENCODER.encode(payload))
  return toHex(sig)
}

async function verifySessionCookie(cookieValue: string, secret: string): Promise<boolean> {
  const parts = cookieValue.split('.')
  if (parts.length !== 2) return false
  const [expStr, providedSig] = parts
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false
  }
  const expectedSig = await signPayload(expStr, secret)
  return constantTimeEqual(providedSig, expectedSig)
}

export default async function handler(request: Request, context: NetlifyEdgeContext): Promise<Response> {
  const expectedHash = Deno.env.get('ATLAS_ACCESS_HASH')?.trim().toLowerCase()
  const hmacSecret = Deno.env.get('ATLAS_COOKIE_SECRET')?.trim() || expectedHash

  // If gate env var is not configured, pass through transparently (optional template behavior)
  if (!expectedHash || !hmacSecret) {
    return context.next()
  }

  const url = new URL(request.url)

  // 1. Auth endpoint: verify token hash and mint HttpOnly; Secure; SameSite=Strict cookie
  if (url.pathname === '/api/atlas-auth' && request.method === 'POST') {
    try {
      const body = (await request.json()) as { token?: string }
      const token = typeof body?.token === 'string' ? body.token.trim() : ''
      if (!token) {
        return new Response(JSON.stringify({ ok: false, error: 'Missing token' }), {
          status: 400,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        })
      }

      const tokenHash = await sha256Hex(token)
      if (!constantTimeEqual(tokenHash, expectedHash)) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid credentials' }), {
          status: 403,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        })
      }

      const exp = String(Math.floor(Date.now() / 1000) + SESSION_TTL_SEC)
      const sig = await signPayload(exp, hmacSecret)
      const cookieVal = `${exp}.${sig}`

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'set-cookie': `${COOKIE_NAME}=${cookieVal}; Path=/; Max-Age=${SESSION_TTL_SEC}; HttpOnly; Secure; SameSite=Strict`,
        },
      })
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid request payload' }), {
        status: 400,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      })
    }
  }

  // 2. Gate `/snapshot.bin`: require valid HMAC-signed session cookie
  if (url.pathname === '/snapshot.bin') {
    const cookieVal = context.cookies.get(COOKIE_NAME)
    if (!cookieVal || !(await verifySessionCookie(cookieVal, hmacSecret))) {
      return new Response('Unauthorized: valid Atlas session cookie required', {
        status: 401,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        },
      })
    }
  }

  return context.next()
}

export const config = {
  path: ['/snapshot.bin', '/api/atlas-auth'],
}
