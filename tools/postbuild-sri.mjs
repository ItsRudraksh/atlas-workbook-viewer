import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const DIST = path.resolve('dist')
const FORBIDDEN_EXTS = new Set(['.key', '.xlsx', '.xlsm', '.parquet', '.csv', '.tsv', '.env'])

function walk(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, list)
    else list.push(full)
  }
  return list
}

function sha384(filePath) {
  const hash = crypto.createHash('sha384').update(fs.readFileSync(filePath)).digest('base64')
  return `sha384-${hash}`
}

function main() {
  // 1. Secret & raw-data leakage check (F-08)
  const files = walk(DIST)
  for (const f of files) {
    const ext = path.extname(f).toLowerCase()
    const base = path.basename(f).toLowerCase()
    if (FORBIDDEN_EXTS.has(ext) || base.includes('access-code') || base.includes('access code')) {
      throw new Error(`Security block: forbidden file detected in dist/: ${f}`)
    }
  }

  // 2. Inject SHA-384 Subresource Integrity (SRI) into dist/index.html (F-08)
  const htmlPath = path.join(DIST, 'index.html')
  let html = fs.readFileSync(htmlPath, 'utf8')
  html = html.replace(
    /(<script[^>]+src="(\/assets\/[^"]+)"[^>]*)(>)/g,
    (match, prefix, src, end) => {
      if (prefix.includes('integrity=')) return match
      const filePath = path.join(DIST, src.replace(/^\//, ''))
      if (!fs.existsSync(filePath)) return match
      return `${prefix} integrity="${sha384(filePath)}" crossorigin="anonymous"${end}`
    }
  )
  html = html.replace(
    /(<link[^>]+href="(\/assets\/[^"]+\.css)"[^>]*)(>)/g,
    (match, prefix, href, end) => {
      if (prefix.includes('integrity=')) return match
      const filePath = path.join(DIST, href.replace(/^\//, ''))
      if (!fs.existsSync(filePath)) return match
      return `${prefix} integrity="${sha384(filePath)}" crossorigin="anonymous"${end}`
    }
  )
  fs.writeFileSync(htmlPath, html, 'utf8')
  console.log('Post-build SRI injection & dist/ security hygiene check passed.')
}

main()
