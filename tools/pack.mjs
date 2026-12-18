import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { spawn } from 'node:child_process'

const MAGIC = Buffer.from('ATLAS002', 'ascii')
const AAD_SNAPSHOT = Buffer.from('Atlas/snapshot/v2', 'utf8')

function deriveSnapshotKey(masterKey) {
  return Buffer.from(
    crypto.hkdfSync('sha256', masterKey, Buffer.alloc(32), AAD_SNAPSHOT, 32)
  )
}

async function main() {
  const args = process.argv.slice(2)
  if (args.length < 3) {
    console.error('Usage: node tools/pack.mjs <output.bin> <key_output.txt> <file1.xlsx> [file2.xlsx ...]')
    process.exit(1)
  }

  const [outBin, keyFile, ...workbooks] = args
  const pyCmd = process.platform === 'win32' ? 'python' : 'python3'
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  const scriptPath = path.resolve(__dirname, 'pack_workbooks.py')

  // Stream Python stdout directly through gzip so 1M+ row workbooks never hit spawnSync maxBuffer
  const proc = spawn(pyCmd, [scriptPath, ...workbooks], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } })
  const stderrChunks = []
  proc.stderr.on('data', (chunk) => stderrChunks.push(chunk))

  const gzChunks = []
  let rawByteCount = 0
  const gzip = zlib.createGzip({ level: 6 })
  proc.stdout.on('data', (chunk) => {
    rawByteCount += chunk.length
  })
  proc.stdout.pipe(gzip)
  gzip.on('data', (chunk) => gzChunks.push(chunk))

  const [exitCode] = await Promise.all([
    new Promise((resolve) => proc.on('close', resolve)),
    new Promise((resolve, reject) => {
      gzip.on('end', resolve)
      gzip.on('error', reject)
    }),
  ])

  if (exitCode !== 0) {
    console.error('Workbook reader failed:', Buffer.concat(stderrChunks).toString('utf8'))
    process.exit(exitCode || 1)
  }

  const gz = Buffer.concat(gzChunks)
  const masterKey = crypto.randomBytes(32)
  const snapshotKey = deriveSnapshotKey(masterKey)
  const iv = crypto.randomBytes(12)

  const cipher = crypto.createCipheriv('aes-256-gcm', snapshotKey, iv)
  cipher.setAAD(AAD_SNAPSHOT)
  const ciphertext = Buffer.concat([cipher.update(gz), cipher.final()])
  const authTag = cipher.getAuthTag()

  // Self-verify decryption before writing
  const decipher = crypto.createDecipheriv('aes-256-gcm', snapshotKey, iv)
  decipher.setAAD(AAD_SNAPSHOT)
  decipher.setAuthTag(authTag)
  const verified = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  if (!verified.equals(gz)) {
    throw new Error('AES-256-GCM self-verification failed')
  }

  const payload = Buffer.concat([MAGIC, iv, ciphertext, authTag])
  fs.mkdirSync(path.dirname(path.resolve(outBin)), { recursive: true })
  fs.writeFileSync(outBin, payload)

  fs.mkdirSync(path.dirname(path.resolve(keyFile)), { recursive: true })
  const code = masterKey.toString('base64url')
  fs.writeFileSync(keyFile, code + '\n', { mode: 0o600 })

  console.log(
    `Packed ${(rawByteCount / (1024 * 1024)).toFixed(2)} MB canonical JSON -> ${outBin} (${(payload.length / (1024 * 1024)).toFixed(2)} MB encrypted)`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
