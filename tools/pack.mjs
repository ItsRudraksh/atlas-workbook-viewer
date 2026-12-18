import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'

const MAGIC = Buffer.from('ATLAS002', 'ascii')
const AAD_SNAPSHOT = Buffer.from('Atlas/snapshot/v2', 'utf8')

function deriveSnapshotKey(masterKey) {
  return Buffer.from(
    crypto.hkdfSync('sha256', masterKey, Buffer.alloc(32), AAD_SNAPSHOT, 32)
  )
}

function main() {
  const args = process.argv.slice(2)
  if (args.length < 3) {
    console.error('Usage: node tools/pack.mjs <output.bin> <key_output.txt> <file1.xlsx> [file2.xlsx ...]')
    process.exit(1)
  }

  const [outBin, keyFile, ...workbooks] = args
  const pyCmd = process.platform === 'win32' ? 'python' : 'python3'
  const scriptPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'pack_workbooks.py')

  const proc = spawnSync(pyCmd, [scriptPath, ...workbooks], {
    maxBuffer: 512 * 1024 * 1024,
    encoding: 'buffer',
  })

  if (proc.status !== 0) {
    console.error('Workbook reader failed:', proc.stderr?.toString('utf8'))
    process.exit(proc.status || 1)
  }

  const rawJson = proc.stdout
  const gz = zlib.gzipSync(rawJson, { level: 8 })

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

  const parsed = JSON.parse(rawJson.toString('utf8'))
  const totalRows = parsed.sheets.reduce((acc, s) => acc + s.meta.rows, 0)
  console.log(
    `Packed ${parsed.sheets.length} sheet(s), ${totalRows.toLocaleString()} rows -> ${outBin} (${(payload.length / (1024 * 1024)).toFixed(2)} MB encrypted)`
  )
}

main()
