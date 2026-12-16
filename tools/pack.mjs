import { spawn } from 'node:child_process'
import { createGzip } from 'node:zlib'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { buffer } from 'node:stream/consumers'

const root = fileURLToPath(new URL('../', import.meta.url))
const [python, manifest, secretPath] = process.argv.slice(2)
if (!secretPath || !manifest || !python)
  throw Error(
    'Usage: node tools/pack.mjs python /path/to/manifest.json /outside/project/manager-code.txt',
  )
const out = resolve(secretPath)
if ((out + sep).toLowerCase().startsWith(root.toLowerCase()))
  throw Error('Keep the access code outside this project.')
if (existsSync(out)) throw Error('Choose a new access code file. Existing codes are never overwritten.')
const child = spawn(python, [resolve(root, 'tools/read.py'), resolve(manifest)], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
})
const [gz, [exitCode]] = await Promise.all([
  buffer(child.stdout.pipe(createGzip({ level: 8 }))),
  once(child, 'close'),
])
if (exitCode !== 0 || gz.byteLength < 20) throw Error('Data packaging failed.')
const iv = randomBytes(12),
  key = randomBytes(32),
  magic = Buffer.from('ATLAS001')
const enc = createCipheriv('aes-256-gcm', key, iv)
enc.setAAD(magic)
const body = Buffer.concat([enc.update(gz), enc.final()])
const tag = enc.getAuthTag()
const check = createDecipheriv('aes-256-gcm', key, iv)
check.setAAD(magic)
check.setAuthTag(tag)
if (!Buffer.concat([check.update(body), check.final()]).equals(gz))
  throw Error('Encryption verification failed.')
mkdirSync(resolve(root, 'private'), { recursive: true })
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, key.toString('base64url') + '\n', { mode: 0o600, flag: 'wx' })
writeFileSync(resolve(root, 'private/snapshot.bin'), Buffer.concat([magic, iv, body, tag]))
console.log(
  'Verified an encrypted snapshot of',
  body.length,
  'bytes. The access code is in the separate local file.',
)
